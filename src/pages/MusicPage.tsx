import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AUDIO_RE,
  baseName,
  BUILTIN_TRACKS,
  byName,
  COUPLE_DISPLAY,
  coverFor,
  fmtTime,
  GALLERY_PHOTOS,
  getPadUrls,
  GROUP_COLORS,
  HERO_COVER,
  LRC_RE,
  type LrcLine,
  lrcStorageKey,
  PAD_KEYS,
  PAD_TABS,
  type PadMode,
  parseLrc,
  parseName,
  REF_PARTY_DIR,
  REF_PARTY_FALLBACK_FILES,
  REPO_PARTY_API,
  toLrc,
  type TrackGroupKey,
  type TrackItem,
  WEDDING_DATE_DISPLAY,
  WEDDING_LINES,
} from '../lib/musicConfig'
import {
  clearCloudOverridesAndDeleted,
  type CloudPadMeta,
  type CloudPadRow,
  type CloudTrackRow,
  deleteCloudAudioFile,
  deleteCloudPad,
  deleteCloudTrack,
  fetchCloudMusicState,
  saveCloudDeletedIds,
  saveCloudPadMeta,
  saveCloudTrackOrder,
  uploadAudioToCloud,
  upsertCloudPad,
  upsertCloudPadsBulk,
  upsertCloudTrack,
} from '../lib/musicCloud'
import {
  dbDo,
  loadDeletedTrackIds,
  loadLocalPadMeta,
  loadTrackOrder,
  type LocalPadMeta,
  lsStore,
  playSynthSfx,
  saveDeletedTrackIds,
  saveLocalPadMeta,
  saveTrackOrder,
  type StoredCustomTrack,
  type StoredPadAudio,
  type StoredTempTrack,
  type StoredTrackOverride,
  type SynthPlayback,
} from '../lib/musicStorage'
import { createSupabaseClient, MUSIC_SUPABASE_SQL_SCHEMA } from '../lib/supabase'
import './MusicPage.css'

interface DirHandleLike {
  name: string
  values: () => AsyncIterableIterator<FileSystemHandle>
  queryPermission: (desc: { mode: 'read' }) => Promise<PermissionState>
  requestPermission: (desc: { mode: 'read' }) => Promise<PermissionState>
}

interface AudioPipeline {
  ctx: AudioContext
  gain: GainNode
  duckGain: GainNode
  analyser: AnalyserNode
  freq: Uint8Array<ArrayBuffer>
}

interface ActivePadPlayer {
  mode: PadMode
  stopping?: boolean
  audio?: HTMLAudioElement
  synth?: SynthPlayback
  rampTimer?: number
}

interface SyncState {
  k: number
  last: number
  history: number[]
}

const LEAD_SEC = 0.3
const REACTION_SEC = 0.15

const IS_MOBILE =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

const CAN_PICK_DIR = typeof window !== 'undefined' && 'showDirectoryPicker' in window

const GROUP_INFO: Record<TrackGroupKey, { name: string; empty?: string }> = {
  main: { name: '💍 Bài hát cưới' },
  web: { name: '🎉 Nhạc tiệc', empty: 'Chưa có bài.' },
  local: { name: '💻 Thư mục trên máy', empty: '' },
  temp: { name: '⏳ Nhạc thêm tạm', empty: '' },
}

const globalScope = globalThis as unknown as {
  __mpAudioPipelineMap?: WeakMap<HTMLAudioElement, AudioPipeline>
}
const audioPipelineMap =
  globalScope.__mpAudioPipelineMap ||
  (globalScope.__mpAudioPipelineMap = new WeakMap<HTMLAudioElement, AudioPipeline>())

function scheduleParamRamp(param: AudioParam, now: number, target: number, seconds: number) {
  const current = param.value
  const withHold = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam }
  if (typeof withHold.cancelAndHoldAtTime === 'function') {
    try {
      withHold.cancelAndHoldAtTime(now)
    } catch {
      param.cancelScheduledValues(now)
      param.setValueAtTime(current, now)
    }
  } else {
    param.cancelScheduledValues(now)
    param.setValueAtTime(current, now)
  }
  param.linearRampToValueAtTime(target, now + Math.max(0.02, seconds))
}

async function walkDirectory(
  dir: DirHandleLike,
  prefix: string,
  out: { path: string; handle: FileSystemFileHandle }[],
  depth: number
): Promise<{ path: string; handle: FileSystemFileHandle }[]> {
  for await (const entry of dir.values()) {
    const p = prefix + entry.name
    if (entry.kind === 'file' && (AUDIO_RE.test(entry.name) || LRC_RE.test(entry.name))) {
      out.push({ path: p, handle: entry as FileSystemFileHandle })
    } else if (entry.kind === 'directory' && depth < 2 && !entry.name.startsWith('.')) {
      await walkDirectory(entry as unknown as DirHandleLike, `${p}/`, out, depth + 1)
    }
  }
  return out
}

export default function MusicPage() {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const glowRef = useRef<HTMLDivElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lyBoxRef = useRef<HTMLDivElement | null>(null)
  const lyTrackRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const padFileInputRef = useRef<HTMLInputElement | null>(null)
  const assignPadTargetRef = useRef<string | null>(null)

  // Background crossfade layers
  const [bgLayers, setBgLayers] = useState<[string, string]>(['', ''])
  const [bgFront, setBgFront] = useState<0 | 1>(0)

  // Persistent track CRUD source states
  const [baseWebTracks, setBaseWebTracks] = useState<TrackItem[]>([])
  const [localTracks, setLocalTracks] = useState<TrackItem[]>([])
  const [customTrackRecs, setCustomTrackRecs] = useState<StoredCustomTrack[]>([])
  const [customBlobUrls, setCustomBlobUrls] = useState<Record<string, string>>({})
  const [overrideMap, setOverrideMap] = useState<Record<string, StoredTrackOverride>>({})
  const [overrideBlobUrls, setOverrideBlobUrls] = useState<Record<string, string>>({})
  const [deletedIds, setDeletedIds] = useState<string[]>(() => loadDeletedTrackIds())
  const [trackOrder, setTrackOrder] = useState<string[]>(() => loadTrackOrder())
  const [sortMode, setSortMode] = useState(false)
  const [draggingTrackId, setDraggingTrackId] = useState<string | null>(null)
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null)
  const draggingGroupRef = useRef<TrackGroupKey | null>(null)

  const customBlobUrlsRef = useRef(customBlobUrls)
  customBlobUrlsRef.current = customBlobUrls
  const overrideBlobUrlsRef = useRef(overrideBlobUrls)
  overrideBlobUrlsRef.current = overrideBlobUrls
  const localTracksRef = useRef(localTracks)
  localTracksRef.current = localTracks

  // Cloud sync (Supabase Database + Storage) state
  const [cloudStatus, setCloudStatus] = useState<'loading' | 'ready' | 'needs-setup' | 'offline'>(
    'loading'
  )
  const [cloudTracks, setCloudTracks] = useState<CloudTrackRow[]>([])
  const [cloudPads, setCloudPads] = useState<Record<string, CloudPadRow>>({})
  const [cloudPadMeta, setCloudPadMeta] = useState<Record<string, CloudPadMeta>>({})
  const [localPadMeta, setLocalPadMeta] = useState<Record<string, LocalPadMeta>>(() =>
    loadLocalPadMeta()
  )
  const [cloudError, setCloudError] = useState<string | null>(null)
  const [cloudModalOpen, setCloudModalOpen] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudSqlCopied, setCloudSqlCopied] = useState(false)

  // Pad Edit Mode & Edit Pad modal state
  const [padEditMode, setPadEditMode] = useState(false)
  const [padEditorTarget, setPadEditorTarget] = useState<{
    tabIdx: number
    padIdx: number
    id: string
  } | null>(null)
  const [padFormName, setPadFormName] = useState('')
  const [padFormSourceType, setPadFormSourceType] = useState<'file' | 'url'>('file')
  const [padFormUrl, setPadFormUrl] = useState('')
  const [padFormFile, setPadFormFile] = useState<File | null>(null)
  const [padFormLoop, setPadFormLoop] = useState(false)
  const [padFormError, setPadFormError] = useState('')
  const [padFormSaving, setPadFormSaving] = useState(false)

  const cloudStatusRef = useRef(cloudStatus)
  cloudStatusRef.current = cloudStatus
  const cloudTracksRef = useRef(cloudTracks)
  cloudTracksRef.current = cloudTracks
  const cloudPadsRef = useRef(cloudPads)
  cloudPadsRef.current = cloudPads
  const cloudPadMetaRef = useRef(cloudPadMeta)
  cloudPadMetaRef.current = cloudPadMeta
  const localPadMetaRef = useRef(localPadMeta)
  localPadMetaRef.current = localPadMeta
  const cloudModalOpenRef = useRef(cloudModalOpen)
  cloudModalOpenRef.current = cloudModalOpen
  const padEditorOpenRef = useRef(false)
  padEditorOpenRef.current = padEditorTarget !== null

  // Track Add / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTrack, setEditingTrack] = useState<TrackItem | null>(null)
  const [formTitle, setFormTitle] = useState('')
  const [formArtist, setFormArtist] = useState('')
  const [formGroup, setFormGroup] = useState<'main' | 'web' | 'temp'>('main')
  const [formSourceType, setFormSourceType] = useState<'file' | 'url'>('file')
  const [formUrl, setFormUrl] = useState('')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formDedication, setFormDedication] = useState('')
  const [formLrc, setFormLrc] = useState('')
  const [formError, setFormError] = useState('')
  const [formSaving, setFormSaving] = useState(false)
  const editorOpenRef = useRef(editorOpen)
  editorOpenRef.current = editorOpen

  const defaultTrackIds = useMemo(() => {
    const s = new Set<string>()
    BUILTIN_TRACKS.forEach((t) => s.add(t.id))
    baseWebTracks.forEach((t) => s.add(t.id))
    return s
  }, [baseWebTracks])
  const defaultTrackIdsRef = useRef(defaultTrackIds)
  defaultTrackIdsRef.current = defaultTrackIds

  const groups = useMemo<Record<TrackGroupKey, TrackItem[]>>(() => {
    const deletedSet = new Set(deletedIds)
    const cloudMap = new Map(cloudTracks.map((r) => [r.id, r]))
    const main: TrackItem[] = []
    const web: TrackItem[] = []
    const temp: TrackItem[] = []

    const applyDefault = (t: TrackItem) => {
      if (deletedSet.has(t.id)) return
      const cloudRow = cloudMap.get(t.id)
      if (cloudRow) {
        const targetGroup = cloudRow.group_key === 'web' ? 'web' : 'main'
        const merged: TrackItem = {
          ...t,
          title: cloudRow.title,
          artist: cloudRow.artist,
          credit: undefined,
          dedication: cloudRow.dedication || undefined,
          lrc: cloudRow.lrc !== null && cloudRow.lrc !== undefined ? cloudRow.lrc : t.lrc,
          src: cloudRow.audio_url || t.src,
          sourceUrl: cloudRow.audio_url || undefined,
          storagePath: cloudRow.storage_path || undefined,
          fileName: cloudRow.file_name || undefined,
          group: targetGroup,
          cloud: true,
        }
        if (targetGroup === 'main') main.push(merged)
        else web.push(merged)
        return
      }

      const ov = overrideMap[t.id]
      if (ov) {
        const targetGroup = ov.group === 'web' ? 'web' : 'main'
        const src = overrideBlobUrls[t.id] || ov.url || t.src
        const merged: TrackItem = {
          ...t,
          title: ov.title,
          artist: ov.artist,
          credit: undefined,
          dedication: ov.dedication || undefined,
          lrc: ov.lrc !== undefined ? ov.lrc : t.lrc,
          src,
          sourceUrl: ov.url || (t.src && /^https?:\/\//i.test(t.src) ? t.src : undefined),
          fileName: ov.fileName,
          group: targetGroup,
        }
        if (targetGroup === 'main') main.push(merged)
        else web.push(merged)
      } else {
        const item: TrackItem = {
          ...t,
          sourceUrl: t.src && /^https?:\/\//i.test(t.src) ? t.src : undefined,
        }
        if (t.group === 'main') main.push(item)
        else web.push(item)
      }
    }

    BUILTIN_TRACKS.forEach(applyDefault)
    baseWebTracks.forEach(applyDefault)

    // Cloud-hosted custom tracks (synced across all devices)
    cloudTracks.forEach((row) => {
      if (defaultTrackIds.has(row.id)) return
      const item: TrackItem = {
        id: row.id,
        title: row.title,
        artist: row.artist,
        dedication: row.dedication || undefined,
        lrc: row.lrc || undefined,
        src: row.audio_url,
        sourceUrl: row.audio_url,
        storagePath: row.storage_path || undefined,
        fileName: row.file_name || undefined,
        cover: coverFor(row.file_name || row.title),
        group: row.group_key,
        user: true,
        custom: true,
        cloud: true,
      }
      if (row.group_key === 'main') main.push(item)
      else if (row.group_key === 'web') web.push(item)
      else temp.push(item)
    })

    // Local-only IndexedDB custom tracks not yet pushed to cloud
    const sortedCustom = [...customTrackRecs].sort((a, b) => a.added - b.added)
    sortedCustom.forEach((rec) => {
      if (cloudMap.has(rec.id)) return
      const src = customBlobUrls[rec.id] || rec.url || ''
      const item: TrackItem = {
        id: rec.id,
        title: rec.title,
        artist: rec.artist,
        dedication: rec.dedication || undefined,
        lrc: rec.lrc || undefined,
        src,
        sourceUrl: rec.url,
        fileName: rec.fileName,
        cover: coverFor(rec.fileName || rec.title),
        group: rec.group,
        user: true,
        custom: true,
        added: rec.added,
      }
      if (rec.group === 'main') main.push(item)
      else if (rec.group === 'web') web.push(item)
      else temp.push(item)
    })

    const orderIndex = new Map<string, number>()
    trackOrder.forEach((id, pos) => orderIndex.set(id, pos))
    const sortByOrder = (arr: TrackItem[]) => {
      if (!orderIndex.size) return arr
      return [...arr].sort((a, b) => {
        const ia = orderIndex.has(a.id) ? orderIndex.get(a.id)! : Number.MAX_SAFE_INTEGER
        const ib = orderIndex.has(b.id) ? orderIndex.get(b.id)! : Number.MAX_SAFE_INTEGER
        return ia - ib
      })
    }

    return {
      main: sortByOrder(main),
      web: sortByOrder(web),
      local: localTracks,
      temp: sortByOrder(temp),
    }
  }, [
    baseWebTracks,
    cloudTracks,
    customBlobUrls,
    customTrackRecs,
    defaultTrackIds,
    deletedIds,
    localTracks,
    overrideBlobUrls,
    overrideMap,
    trackOrder,
  ])

  const groupsRef = useRef(groups)
  groupsRef.current = groups

  const tracks = useMemo(
    () => [...groups.main, ...groups.web, ...groups.local, ...groups.temp],
    [groups]
  )
  const tracksRef = useRef(tracks)
  tracksRef.current = tracks

  const [idx, setIdx] = useState(0)
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null)
  const safeIdx = useMemo(() => {
    if (activeTrackId) {
      const found = tracks.findIndex((t) => t.id === activeTrackId)
      if (found >= 0) return found
    }
    return Math.min(idx, Math.max(0, tracks.length - 1))
  }, [activeTrackId, idx, tracks])
  const idxRef = useRef(0)
  idxRef.current = safeIdx

  const [isPlaying, setIsPlaying] = useState(false)
  const [needTap, setNeedTap] = useState(false)
  const [pausedByPad, setPausedByPad] = useState(false)
  const [isIdle, setIsIdle] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [repeatOne, setRepeatOne] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [lyricsOff, setLyricsOff] = useState<boolean>(() => Boolean(lsStore('musicplay-lyrics-off')))
  const [started, setStarted] = useState(false)

  const repeatOneRef = useRef(repeatOne)
  repeatOneRef.current = repeatOne
  const shuffleRef = useRef(shuffle)
  shuffleRef.current = shuffle
  const startedRef = useRef(started)
  startedRef.current = started

  // Current time / duration / cover fade
  const [curTime, setCurTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [coverSrc, setCoverSrc] = useState(BUILTIN_TRACKS[0]?.cover || HERO_COVER)
  const [coverVisible, setCoverVisible] = useState(true)

  // Rotating caption
  const [captionText, setCaptionText] = useState(`“${WEDDING_LINES[0]}”`)
  const [captionOut, setCaptionOut] = useState(false)
  const capIdxRef = useRef(0)

  // Lyrics state
  const [lyLines, setLyLines] = useState<LrcLine[] | null>(null)
  const [syncing, setSyncing] = useState(false)
  const lyRef = useRef<{
    lines: LrcLine[] | null
    track: TrackItem | null
    cur: number
    offset: number
  }>({ lines: null, track: null, cur: -2, offset: 0 })
  const syncRef = useRef<SyncState | null>(null)

  // Local directory handle state
  const [localDirName, setLocalDirName] = useState<string | null>(null)
  const [needPermission, setNeedPermission] = useState(false)
  const localDirRef = useRef<DirHandleLike | null>(null)
  const needPermissionRef = useRef(false)
  needPermissionRef.current = needPermission

  // Toast
  const [toastMsg, setToastMsg] = useState('')
  const [toastShow, setToastShow] = useState(false)
  const toastTimerRef = useRef<number | null>(null)

  // Pads state
  const [autoPauseOnPad, setAutoPauseOnPad] = useState(true)
  const autoPauseOnPadRef = useRef(autoPauseOnPad)
  autoPauseOnPadRef.current = autoPauseOnPad

  const [playingPadIds, setPlayingPadIds] = useState<Record<string, boolean>>({})
  const [padProgress, setPadProgress] = useState<Record<string, number>>({})
  const [customPadUrls, setCustomPadUrls] = useState<Record<string, string>>({})
  const customPadUrlsRef = useRef(customPadUrls)
  customPadUrlsRef.current = customPadUrls

  const padPlayersRef = useRef<Record<string, ActivePadPlayer>>({})

  // Internal playback refs
  const loadTokenRef = useRef(0)
  const activeTrackRef = useRef<TrackItem | null>(null)
  const failedTokenRef = useRef(-1)
  const failCountRef = useRef(0)
  const skipTimerRef = useRef<number | null>(null)
  const pauseTimerRef = useRef<number | null>(null)
  const padPauseTimerRef = useRef<number | null>(null)
  const pausedByPadRef = useRef(false)
  const tapArmedRef = useRef(false)
  const firstLoadRef = useRef(true)

  const toast = useCallback((msg: string) => {
    setToastMsg(msg)
    setToastShow(true)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToastShow(false), 2600)
  }, [])

  // Lock viewport & body styles while on MusicPage
  useEffect(() => {
    document.documentElement.classList.add('mp-lock')
    document.body.classList.add('mp-lock')
    const vp = document.getElementById('viewport')
    const prevVp = vp?.getAttribute('content')
    if (vp) vp.setAttribute('content', 'width=device-width, initial-scale=1.0')
    const prevTitle = document.title

    return () => {
      document.documentElement.classList.remove('mp-lock')
      document.body.classList.remove('mp-lock')
      if (vp && prevVp) vp.setAttribute('content', prevVp)
      document.title = prevTitle
    }
  }, [])

  // Web Audio pipeline & glow meter
  const ensurePipeline = useCallback((): AudioPipeline | null => {
    const audio = audioRef.current
    if (!audio || IS_MOBILE) return null
    const existing = audioPipelineMap.get(audio)
    if (existing) return existing
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new AudioCtx()
      const src = ctx.createMediaElementSource(audio)
      const gain = ctx.createGain()
      const duckGain = ctx.createGain()
      duckGain.gain.value = 1
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.75
      const freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
      src.connect(gain)
      gain.connect(duckGain)
      duckGain.connect(analyser)
      analyser.connect(ctx.destination)
      const pipe: AudioPipeline = { ctx, gain, duckGain, analyser, freq }
      audioPipelineMap.set(audio, pipe)
      return pipe
    } catch {
      return null
    }
  }, [])

  const fadeTo = useCallback((v: number, ms: number) => {
    const audio = audioRef.current
    if (!audio) return
    const pipe = audioPipelineMap.get(audio)
    if (pipe) {
      const apply = () => {
        const now = pipe.ctx.currentTime
        scheduleParamRamp(pipe.gain.gain, now, v, ms / 1000)
      }
      if (pipe.ctx.state === 'suspended') {
        pipe.ctx.resume().then(apply).catch(apply)
      } else {
        apply()
      }
    } else {
      audio.volume = Math.max(0, Math.min(1, v))
    }
  }, [])

  // Forward declarations via refs for mutual callbacks
  const loadTrackRef = useRef<(i: number, autoplay: boolean) => void>(() => {})
  const playRef = useRef<() => void>(() => {})
  const pauseRef = useRef<() => void>(() => {})
  const stopAllPadsRef = useRef<(skipResume?: boolean) => void>(() => {})
  const askLocalPermissionRef = useRef<() => void>(() => {})

  const pauseForPad = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !autoPauseOnPadRef.current) return
    if (pausedByPadRef.current) return
    // Chỉ tạm dừng nếu nhạc nền đang phát (và không phải đang trong quá trình tự pause bằng tay)
    if (audio.paused || pauseTimerRef.current) return

    pausedByPadRef.current = true
    setPausedByPad(true)
    fadeTo(0, 300)
    if (padPauseTimerRef.current) window.clearTimeout(padPauseTimerRef.current)
    padPauseTimerRef.current = window.setTimeout(() => {
      padPauseTimerRef.current = null
      if (pausedByPadRef.current) {
        audio.pause()
      }
    }, 300)
  }, [fadeTo])

  const resumeFromPad = useCallback(() => {
    if (!pausedByPadRef.current) return
    pausedByPadRef.current = false
    setPausedByPad(false)
    if (padPauseTimerRef.current) {
      window.clearTimeout(padPauseTimerRef.current)
      padPauseTimerRef.current = null
    }
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      playRef.current()
    } else {
      fadeTo(1, 600)
    }
  }, [fadeTo])

  const padsPlaying = useCallback(() => {
    return Object.values(padPlayersRef.current).some((p) => !p.stopping)
  }, [])

  const skipBroken = useCallback(
    (t: TrackItem | null, token: number) => {
      const list = tracksRef.current
      if (
        !startedRef.current ||
        !t ||
        list[idxRef.current] !== t ||
        token !== loadTokenRef.current ||
        failedTokenRef.current === token
      ) {
        return
      }
      failedTokenRef.current = token
      failCountRef.current += 1
      if (skipTimerRef.current) window.clearTimeout(skipTimerRef.current)
      if (failCountRef.current >= list.length) {
        toast('Không phát được bài nào trong danh sách')
        failCountRef.current = 0
        return
      }
      toast(`Bỏ qua bài lỗi: ${t.title}`)
      skipTimerRef.current = window.setTimeout(() => {
        if (token === loadTokenRef.current) loadTrackRef.current(idxRef.current + 1, true)
      }, 1200)
    },
    [toast]
  )

  const waitForTap = useCallback(() => {
    setNeedTap(true)
    if (tapArmedRef.current) return
    tapArmedRef.current = true
    const go = (e: Event) => {
      tapArmedRef.current = false
      document.removeEventListener('pointerdown', go, true)
      document.removeEventListener('keydown', go, true)
      setNeedTap(false)
      if (needPermissionRef.current) askLocalPermissionRef.current()
      const target = e.target as HTMLElement | null
      if (target?.closest?.('button, .mp-item, label')) return
      if (e.type === 'keydown') {
        const ke = e as KeyboardEvent
        if (ke.key === ' ' || ke.key === 'ArrowLeft' || ke.key === 'ArrowRight') return
      }
      playRef.current()
    }
    document.addEventListener('pointerdown', go, true)
    document.addEventListener('keydown', go, true)
  }, [])

  const play = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    startedRef.current = true
    setStarted(true)
    const attemptedTrack = tracksRef.current[idxRef.current] || null
    const attemptedToken = loadTokenRef.current
    const pipe = ensurePipeline()
    if (pipe && pipe.ctx.state === 'suspended') {
      pipe.ctx.resume().catch(() => {})
    }
    if (pauseTimerRef.current) {
      window.clearTimeout(pauseTimerRef.current)
      pauseTimerRef.current = null
    }
    if (padPauseTimerRef.current) {
      window.clearTimeout(padPauseTimerRef.current)
      padPauseTimerRef.current = null
    }
    if (pausedByPadRef.current) {
      pausedByPadRef.current = false
      setPausedByPad(false)
    }
    if (pipe) {
      const now = pipe.ctx.currentTime
      pipe.gain.gain.cancelScheduledValues(now)
      pipe.gain.gain.setValueAtTime(0, now)
    }
    const p = audio.play()
    if (p && typeof p.then === 'function') {
      p.then(
        () => {
          setNeedTap(false)
          fadeTo(1, 1500)
        },
        (err: DOMException) => {
          if (err && err.name === 'NotAllowedError') waitForTap()
          else if (!err || err.name !== 'AbortError') skipBroken(attemptedTrack, attemptedToken)
        }
      )
    } else {
      fadeTo(1, 1500)
    }
  }, [ensurePipeline, fadeTo, skipBroken, waitForTap])
  playRef.current = play

  const pause = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    if (padPauseTimerRef.current) {
      window.clearTimeout(padPauseTimerRef.current)
      padPauseTimerRef.current = null
    }
    pausedByPadRef.current = false
    setPausedByPad(false)
    fadeTo(0, 700)
    if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current)
    pauseTimerRef.current = window.setTimeout(() => {
      pauseTimerRef.current = null
      audio.pause()
    }, 700)
  }, [fadeTo])
  pauseRef.current = pause

  const togglePlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused && padsPlaying()) {
      stopAllPadsRef.current(true)
      play()
      return
    }
    if (audio.paused) play()
    else pause()
  }, [padsPlaying, pause, play])

  // ---------- Lyrics engine ----------
  const lyTick = useCallback((force: boolean) => {
    const lines = lyRef.current.lines
    const trackEl = lyTrackRef.current
    const boxEl = lyBoxRef.current
    const audio = audioRef.current
    if (!lines || !trackEl || !boxEl || !audio) return

    const sync = syncRef.current
    let i: number
    const now = audio.currentTime - lyRef.current.offset + LEAD_SEC
    if (sync) {
      i = sync.last
    } else {
      for (i = lines.length - 1; i >= 0 && lines[i].t > now; i--) {
        // scan back
      }
    }

    const els = trackEl.children
    if (i !== lyRef.current.cur || force) {
      lyRef.current.cur = i
      for (let j = 0; j < els.length; j++) {
        const el = els[j] as HTMLElement
        el.className =
          'mp-ly' +
          (lines[j].text ? '' : ' gap') +
          (j === i ? ' cur' : j > i && j <= i + 2 ? ' next' : '') +
          (sync && j === sync.k ? ' target' : '')
      }
      const anchor = els[Math.max(i, 0)] as HTMLElement | undefined
      let y = anchor ? boxEl.clientHeight * 0.24 - anchor.offsetTop : 0
      if (i < 0 && anchor) y += anchor.offsetHeight
      trackEl.style.transform = `translateY(${y}px)`
    }

    const curEl = els[i] as HTMLElement | undefined
    if (curEl && !sync) {
      const a = lines[i].t
      const b = i + 1 < lines.length ? lines[i + 1].t : a + 5
      const words = lines[i].text.split(/\s+/).filter(Boolean).length
      const dur = Math.max(0.5, Math.min(b - a - 0.1, words * 0.38))
      const p = Math.max(0, Math.min(1, (now - a) / dur))
      const span = curEl.firstElementChild as HTMLElement | null
      if (span) span.style.setProperty('--p', `${(p * 100).toFixed(1)}%`)
    }
  }, [])

  const loadLyricsForTrack = useCallback(
    async (t: TrackItem) => {
      if (syncRef.current) {
        syncRef.current = null
        setSyncing(false)
      }
      lyRef.current.track = t
      lyRef.current.lines = null
      lyRef.current.cur = -2
      lyRef.current.offset = parseFloat(lsStore(`musicplay-lrc-offset:${t.id}`) || '0') || 0
      setLyLines(null)

      let txt = ''
      try {
        const saved = lsStore(lrcStorageKey(t))
        if (saved) txt = saved
        else if (t.lrc) txt = t.lrc
        else if (t.lrcSrc) {
          const r = await fetch(t.lrcSrc)
          if (r.ok) txt = await r.text()
        } else if (t.lrcHandle) {
          const f = await t.lrcHandle.getFile()
          txt = await f.text()
        }
      } catch {
        txt = ''
      }

      if (lyRef.current.track !== t) return
      const parsed = parseLrc(txt)
      lyRef.current.lines = parsed
      lyRef.current.cur = -2
      setLyLines(parsed)
      window.requestAnimationFrame(() => lyTick(true))
    },
    [lyTick]
  )

  const nextSung = (lines: LrcLine[], k: number) => {
    let idxK = k
    while (idxK < lines.length && !lines[idxK].text) idxK++
    return idxK
  }

  const downloadLrc = useCallback(
    (lrc: string) => {
      const track = lyRef.current.track
      if (!track) return
      const a = document.createElement('a')
      const url = URL.createObjectURL(new Blob([lrc], { type: 'text/plain' }))
      a.href = url
      a.download =
        track.id.replace(/^[wl]:/, '').replace(/^.*\//, '').replace(/\.[^.]+$/, '') + '.lrc'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast('Đã lưu lời trên máy này và tải file .lrc về')
    },
    [toast]
  )

  const endSync = useCallback(
    (save: boolean) => {
      const sync = syncRef.current
      const lines = lyRef.current.lines
      const track = lyRef.current.track
      if (!sync || !lines || !track) return
      const k = sync.last + 1
      syncRef.current = null
      setSyncing(false)
      if (!save || k < 1) {
        loadLyricsForTrack(track)
        return
      }
      for (let i = k; i < lines.length; i++) {
        if (lines[i].t <= lines[i - 1].t) {
          const d = lines[i - 1].t + 0.5 - lines[i].t
          for (let j = i; j < lines.length; j++) lines[j].t += d
          break
        }
      }
      const lrc = toLrc(lines)
      lsStore(lrcStorageKey(track), lrc)
      lsStore(`musicplay-lrc-offset:${track.id}`, null)
      lyTick(true)
      const done = () =>
        toast('Đã lưu lời trên máy này và sao chép LRC. Dán vào code để lưu hẳn.')
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(lrc).then(done, () => downloadLrc(lrc))
      } else {
        downloadLrc(lrc)
      }
    },
    [downloadLrc, loadLyricsForTrack, lyTick, toast]
  )

  const startSync = useCallback(() => {
    const lines = lyRef.current.lines
    const audio = audioRef.current
    if (!lines || !audio) {
      toast('Bài này chưa có lời (.lrc)')
      return
    }
    if (lyricsOff) {
      setLyricsOff(false)
      lsStore('musicplay-lyrics-off', null)
    }
    syncRef.current = { k: nextSung(lines, 0), last: -1, history: [] }
    lyRef.current.offset = 0
    setSyncing(true)
    audio.currentTime = 0
    play()
    lyTick(true)
    toast('Canh lời: bấm Enter hoặc chạm khung lời khi câu ▶ bắt đầu')
  }, [lyricsOff, lyTick, play, toast])

  const markSync = useCallback(() => {
    const sync = syncRef.current
    const lines = lyRef.current.lines
    const audio = audioRef.current
    if (!sync || !lines || !audio) return
    const { k, last: prev } = sync
    if (k >= lines.length) {
      endSync(true)
      return
    }
    let t = Math.max(0, audio.currentTime - REACTION_SEC)
    if (prev >= 0) t = Math.max(t, lines[prev].t + 0.1)
    t = Math.round(t * 100) / 100
    lines[k].t = t
    for (let j = prev + 1; j < k; j++) {
      lines[j].t =
        prev < 0 ? 0 : Math.max(lines[prev].t + 0.05, Math.min(lines[prev].t + 4.5, t - 1))
    }
    sync.history = [...sync.history, prev]
    sync.last = k
    sync.k = nextSung(lines, k + 1)
    if (sync.k >= lines.length) endSync(true)
    else lyTick(true)
  }, [endSync, lyTick])

  const undoSync = useCallback(() => {
    const sync = syncRef.current
    const lines = lyRef.current.lines
    const audio = audioRef.current
    if (!sync || !lines || !audio || !sync.history.length) return
    sync.k = sync.last
    sync.last = sync.history.pop() ?? -1
    audio.currentTime = Math.max(0, (sync.last >= 0 ? lines[sync.last].t : 0) - 1)
    lyTick(true)
  }, [lyTick])

  const toggleLyrics = useCallback(() => {
    setLyricsOff((prev) => {
      const next = !prev
      lsStore('musicplay-lyrics-off', next ? '1' : null)
      if (!next) window.requestAnimationFrame(() => lyTick(true))
      return next
    })
  }, [lyTick])

  const nudgeLyrics = useCallback(
    (delta: number) => {
      const track = lyRef.current.track
      if (!lyRef.current.lines || !track) return
      const nextOff = Math.round((lyRef.current.offset + delta) * 10) / 10
      lyRef.current.offset = nextOff
      lsStore(`musicplay-lrc-offset:${track.id}`, nextOff ? String(nextOff) : null)
      lyTick(true)
      toast(
        nextOff === 0
          ? 'Lời khớp giờ gốc'
          : `Lời ${nextOff > 0 ? 'trễ' : 'sớm'} hơn ${Math.abs(nextOff).toFixed(1)} giây`
      )
    },
    [lyTick, toast]
  )

  // ---------- Caption rotation ----------
  const showCaption = useCallback((reset: boolean, trackOverride?: TrackItem) => {
    const t = trackOverride || tracksRef.current[idxRef.current]
    const lines = t?.lines?.length ? t.lines : WEDDING_LINES
    if (reset) capIdxRef.current = 0
    setCaptionOut(true)
    window.setTimeout(
      () => {
        setCaptionText(`“${lines[capIdxRef.current % lines.length]}”`)
        setCaptionOut(false)
        capIdxRef.current += 1
      },
      reset ? 0 : 800
    )
  }, [])

  // ---------- Media Session ----------
  const setMediaSession = useCallback(
    (t: TrackItem) => {
      if (!('mediaSession' in navigator)) return
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.title,
          artist: t.artist || '',
          album: COUPLE_DISPLAY,
          artwork: [{ src: new URL(t.cover || HERO_COVER, window.location.href).href }],
        })
        navigator.mediaSession.setActionHandler('play', () => playRef.current())
        navigator.mediaSession.setActionHandler('pause', () => pauseRef.current())
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          const list = tracksRef.current
          if (shuffleRef.current && list.length > 1) {
            let j = idxRef.current
            while (j === idxRef.current) j = Math.floor(Math.random() * list.length)
            loadTrackRef.current(j, startedRef.current)
          } else {
            loadTrackRef.current(idxRef.current + 1, startedRef.current)
          }
        })
        navigator.mediaSession.setActionHandler('previoustrack', () => {
          const audio = audioRef.current
          if (audio && audio.currentTime > 4) {
            audio.currentTime = 0
            return
          }
          loadTrackRef.current(idxRef.current - 1, startedRef.current)
        })
        navigator.mediaSession.setActionHandler('seekto', (d) => {
          const audio = audioRef.current
          if (audio && d && typeof d.seekTime === 'number' && Number.isFinite(d.seekTime)) {
            audio.currentTime = d.seekTime
          }
        })
      } catch {
        // ignore unsupported mediaSession features
      }
    },
    []
  )

  // ---------- Load track ----------
  const loadTrack = useCallback(
    (i: number, autoplay: boolean) => {
      const list = tracksRef.current
      const audio = audioRef.current
      if (!list.length || !audio) return

      const token = ++loadTokenRef.current
      if (skipTimerRef.current) window.clearTimeout(skipTimerRef.current)
      const nextIdx = ((i % list.length) + list.length) % list.length
      idxRef.current = nextIdx
      setIdx(nextIdx)
      const t = list[nextIdx]
      setActiveTrackId(t.id)

      const setSource = (src: string) => {
        if (token !== loadTokenRef.current || tracksRef.current[idxRef.current] !== t) return
        activeTrackRef.current = t
        failedTokenRef.current = -1
        audio.src = src
        if (autoplay) playRef.current()
      }

      if (t.src) {
        setSource(t.src)
      } else if (t.handle) {
        t.handle
          .getFile()
          .then((f) => {
            t.src = URL.createObjectURL(f)
            setSource(t.src)
          })
          .catch(() => skipBroken(t, token))
      }

      const nextCover = t.cover || HERO_COVER
      if (firstLoadRef.current) {
        setCoverSrc(nextCover)
        firstLoadRef.current = false
      } else {
        setCoverVisible(false)
        window.setTimeout(() => {
          setCoverSrc(nextCover)
          setCoverVisible(true)
        }, 300)
      }

      document.title = `${t.title} | ${COUPLE_DISPLAY}`
      setCurTime(0)
      setDuration(0)
      showCaption(true, t)
      loadLyricsForTrack(t)
      setMediaSession(t)
    },
    [loadLyricsForTrack, setMediaSession, showCaption, skipBroken]
  )
  loadTrackRef.current = loadTrack

  const nextTrack = useCallback(() => {
    const list = tracksRef.current
    if (!list.length) return
    if (shuffleRef.current && list.length > 1) {
      let j = idxRef.current
      while (j === idxRef.current) j = Math.floor(Math.random() * list.length)
      loadTrack(j, startedRef.current)
    } else {
      loadTrack(idxRef.current + 1, startedRef.current)
    }
  }, [loadTrack])

  const prevTrack = useCallback(() => {
    const audio = audioRef.current
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0
      return
    }
    loadTrack(idxRef.current - 1, startedRef.current)
  }, [loadTrack])

  // ---------- Cloud Sync Refresh & Migration ----------
  const syncFromCloud = useCallback(
    async (showNotice = false) => {
      const snap = await fetchCloudMusicState()
      if (snap.ready) {
        setCloudStatus('ready')
        setCloudError(null)
        setCloudTracks(snap.tracks)
        const padMap: Record<string, CloudPadRow> = {}
        snap.pads.forEach((p) => {
          padMap[p.pad_id] = p
        })
        setCloudPads(padMap)
        setCloudPadMeta(snap.padMeta)
        setDeletedIds(snap.deletedIds)
        saveDeletedTrackIds(snap.deletedIds)
        setTrackOrder(snap.trackOrder)
        saveTrackOrder(snap.trackOrder)
        if (showNotice) {
          toast(`Đã đồng bộ Cloud: ${snap.tracks.length} bài & ${snap.pads.length} pad`)
        }
      } else if (snap.needsSetup) {
        setCloudStatus('needs-setup')
        setCloudError(snap.error || null)
        if (showNotice) toast('Chưa tạo bảng nhạc trên Supabase — hãy chạy SQL thiết lập')
      } else {
        setCloudStatus('offline')
        setCloudError(snap.error || null)
        if (showNotice) toast(`Không kết nối được Cloud: ${snap.error || 'Lỗi mạng'}`)
      }
    },
    [toast]
  )

  const pushLocalDataToCloud = useCallback(async () => {
    if (cloudStatusRef.current !== 'ready') return
    setCloudBusy(true)
    try {
      const cloudIdSet = new Set(cloudTracksRef.current.map((r) => r.id))
      const pendingTracks = customTrackRecs.filter((r) => !cloudIdSet.has(r.id))
      const pendingOverrides = Object.values(overrideMap).filter((ov) => !cloudIdSet.has(ov.id))
      const localPads =
        (await dbDo<StoredPadAudio[]>('pads', 'readonly', (st) => st.getAll()).catch(() => [])) ||
        []
      const pendingPads = localPads.filter((p) => !cloudPadsRef.current[p.id])

      let uploadedCount = 0

      for (const rec of pendingTracks) {
        let audioUrl = rec.url || ''
        let storagePath: string | null = null
        if (rec.blob) {
          toast(`Đang tải lên Cloud: ${rec.title}…`)
          const up = await uploadAudioToCloud(rec.blob, rec.fileName || `${rec.title}.mp3`, 'tracks')
          audioUrl = up.publicUrl
          storagePath = up.storagePath
        }
        if (!audioUrl) continue
        await upsertCloudTrack({
          id: rec.id,
          title: rec.title,
          artist: rec.artist,
          group_key: rec.group,
          audio_url: audioUrl,
          storage_path: storagePath,
          file_name: rec.fileName || null,
          dedication: rec.dedication || null,
          lrc: rec.lrc || null,
          sort_order: Math.floor(rec.added / 1000) % 2147483647,
        })
        await dbDo('customTracks', 'readwrite', (st) => st.delete(rec.id)).catch(() => {})
        uploadedCount++
      }

      for (const ov of pendingOverrides) {
        const baseTrack = [...BUILTIN_TRACKS, ...baseWebTracks].find((t) => t.id === ov.id)
        let audioUrl = ov.url || baseTrack?.src || ''
        let storagePath: string | null = null
        if (ov.blob) {
          toast(`Đang tải lên Cloud: ${ov.title}…`)
          const up = await uploadAudioToCloud(ov.blob, ov.fileName || `${ov.title}.mp3`, 'tracks')
          audioUrl = up.publicUrl
          storagePath = up.storagePath
        }
        if (!audioUrl) continue
        await upsertCloudTrack({
          id: ov.id,
          title: ov.title,
          artist: ov.artist,
          group_key: ov.group,
          audio_url: audioUrl,
          storage_path: storagePath,
          file_name: ov.fileName || null,
          dedication: ov.dedication || null,
          lrc: ov.lrc || null,
          sort_order: 0,
        })
        await dbDo('trackOverrides', 'readwrite', (st) => st.delete(ov.id)).catch(() => {})
        uploadedCount++
      }

      for (const p of pendingPads) {
        toast(`Đang tải Pad lên Cloud: ${p.name}…`)
        const up = await uploadAudioToCloud(p.blob, p.name, 'pads')
        await upsertCloudPad({
          pad_id: p.id,
          name: p.name,
          audio_url: up.publicUrl,
          storage_path: up.storagePath,
          file_name: p.name,
        })
        await dbDo('pads', 'readwrite', (st) => st.delete(p.id)).catch(() => {})
        uploadedCount++
      }

      if (deletedIds.length) {
        await saveCloudDeletedIds(deletedIds)
      }
      if (trackOrder.length) {
        await saveCloudTrackOrder(trackOrder)
      }

      setCustomTrackRecs([])
      setOverrideMap({})
      await syncFromCloud(false)
      toast(
        uploadedCount > 0
          ? `Đã đồng bộ ${uploadedCount} mục lên Cloud thành công!`
          : 'Tất cả dữ liệu đã đồng bộ lên Cloud!'
      )
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Lỗi khi đẩy dữ liệu lên Cloud')
    } finally {
      setCloudBusy(false)
    }
  }, [baseWebTracks, customTrackRecs, deletedIds, overrideMap, syncFromCloud, toast, trackOrder])

  const syncAllPadsToCloud = useCallback(async () => {
    if (cloudStatusRef.current !== 'ready') return
    setCloudBusy(true)
    try {
      const localPads =
        (await dbDo<StoredPadAudio[]>('pads', 'readonly', (st) => st.getAll()).catch(() => [])) ||
        []
      const localPadById = new Map(localPads.map((p) => [p.id, p]))
      const rows: CloudPadRow[] = []
      const nextPadMeta: Record<string, CloudPadMeta> = { ...cloudPadMetaRef.current }

      for (let tIdx = 0; tIdx < PAD_TABS.length; tIdx++) {
        const tb = PAD_TABS[tIdx]
        for (let pIdx = 0; pIdx < tb.pads.length; pIdx++) {
          const def = tb.pads[pIdx]
          const id = `${tIdx}-${pIdx}`
          const existing = cloudPadsRef.current[id]
          const locMeta = localPadMetaRef.current[id]
          const locFile = localPadById.get(id)

          const effectiveName = existing?.name || locMeta?.name || def.name
          const effectiveLoop =
            cloudPadMetaRef.current[id]?.loop ?? locMeta?.loop ?? Boolean(def.loop)
          nextPadMeta[id] = { loop: effectiveLoop }

          if (existing) {
            rows.push({
              ...existing,
              name: effectiveName,
            })
            continue
          }

          let audioUrl = locMeta?.url || getPadUrls(def)[0] || ''
          let storagePath: string | null = null
          let fileName: string | null = null

          if (locFile) {
            toast(`Đang tải file Pad lên Cloud: ${effectiveName}…`)
            const up = await uploadAudioToCloud(locFile.blob, locFile.name, 'pads')
            audioUrl = up.publicUrl
            storagePath = up.storagePath
            fileName = locFile.name
            await dbDo('pads', 'readwrite', (st) => st.delete(id)).catch(() => {})
          }

          rows.push({
            pad_id: id,
            name: effectiveName,
            audio_url: audioUrl,
            storage_path: storagePath,
            file_name: fileName,
          })
        }
      }

      await upsertCloudPadsBulk(rows)
      await saveCloudPadMeta(nextPadMeta)
      setLocalPadMeta({})
      saveLocalPadMeta({})
      await syncFromCloud(false)
      toast(`Đã đồng bộ đủ ${rows.length} Pad nghi lễ lên Supabase!`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Lỗi đồng bộ danh sách Pad lên Cloud')
    } finally {
      setCloudBusy(false)
    }
  }, [syncFromCloud, toast])

  // ---------- Track Reordering (Drag & Drop + Up/Down, persisted to localStorage & Cloud) ----------
  const persistOrder = useCallback(
    (nextGroups: { main: TrackItem[]; web: TrackItem[]; temp: TrackItem[] }) => {
      const nextOrder = [
        ...nextGroups.main.map((t) => t.id),
        ...nextGroups.web.map((t) => t.id),
        ...nextGroups.temp.map((t) => t.id),
      ]
      setTrackOrder(nextOrder)
      saveTrackOrder(nextOrder)
      if (cloudStatusRef.current === 'ready') {
        saveCloudTrackOrder(nextOrder).catch((err) => {
          toast(err instanceof Error ? err.message : 'Lỗi lưu thứ tự lên Cloud')
        })
      }
    },
    [toast]
  )

  const moveTrackByOffset = useCallback(
    (groupKey: 'main' | 'web' | 'temp', trackId: string, delta: -1 | 1) => {
      const current = groupsRef.current
      const list = [...current[groupKey]]
      const from = list.findIndex((t) => t.id === trackId)
      const to = from + delta
      if (from < 0 || to < 0 || to >= list.length) return
      const [moved] = list.splice(from, 1)
      list.splice(to, 0, moved)
      persistOrder({
        main: groupKey === 'main' ? list : current.main,
        web: groupKey === 'web' ? list : current.web,
        temp: groupKey === 'temp' ? list : current.temp,
      })
    },
    [persistOrder]
  )

  const reorderTrackInGroup = useCallback(
    (groupKey: 'main' | 'web' | 'temp', fromId: string, toId: string) => {
      if (fromId === toId) return
      const current = groupsRef.current
      const list = [...current[groupKey]]
      const from = list.findIndex((t) => t.id === fromId)
      const to = list.findIndex((t) => t.id === toId)
      if (from < 0 || to < 0) return
      const [moved] = list.splice(from, 1)
      list.splice(to, 0, moved)
      persistOrder({
        main: groupKey === 'main' ? list : current.main,
        web: groupKey === 'web' ? list : current.web,
        temp: groupKey === 'temp' ? list : current.temp,
      })
    },
    [persistOrder]
  )

  // ---------- Persistent Track CRUD (Cloud Supabase + Local IndexedDB fallback) ----------
  const addFiles = useCallback(
    async (fileList: FileList | File[], targetGroup: 'main' | 'web' | 'temp' = 'temp') => {
      const list = Array.from(fileList).filter(
        (f) => /^audio\//.test(f.type) || AUDIO_RE.test(f.name)
      )
      if (!list.length) {
        toast('Chỉ nhận file nhạc (mp3, m4a, wav…)')
        return
      }
      const groupName =
        targetGroup === 'main'
          ? 'Bài hát cưới'
          : targetGroup === 'web'
            ? 'Nhạc tiệc'
            : 'Nhạc thêm tạm'

      if (cloudStatusRef.current === 'ready') {
        const now = Date.now()
        let okCount = 0
        for (let i = 0; i < list.length; i++) {
          const f = list[i]
          const parsed = parseName(f.name)
          toast(`Đang tải lên Cloud (${i + 1}/${list.length}): ${parsed.title || f.name}…`)
          try {
            const up = await uploadAudioToCloud(f, f.name, 'tracks')
            const row: CloudTrackRow = {
              id: `c${now + i}${Math.random().toString(36).slice(2, 7)}`,
              title: parsed.title || f.name,
              artist: parsed.artist || '',
              group_key: targetGroup,
              audio_url: up.publicUrl,
              storage_path: up.storagePath,
              file_name: f.name,
              sort_order: Math.floor((now + i) / 1000) % 2147483647,
            }
            await upsertCloudTrack(row)
            setCloudTracks((prev) => [...prev, row])
            okCount++
          } catch (err) {
            toast(err instanceof Error ? err.message : `Lỗi tải ${f.name}`)
          }
        }
        if (okCount > 0) {
          toast(`Đã tải ${okCount} bài vào ${groupName} lên Cloud (đồng bộ mọi máy)`)
        }
        return
      }

      const addedRecs: StoredCustomTrack[] = []
      const newBlobMap: Record<string, string> = {}
      const now = Date.now()
      list.forEach((f, offset) => {
        const parsed = parseName(f.name)
        const rec: StoredCustomTrack = {
          id: `c${now + offset}${Math.random().toString(36).slice(2, 7)}`,
          title: parsed.title || f.name,
          artist: parsed.artist || (targetGroup === 'temp' ? 'Nhạc thêm tạm' : ''),
          group: targetGroup,
          blob: f,
          fileName: f.name,
          added: now + offset,
        }
        addedRecs.push(rec)
        newBlobMap[rec.id] = URL.createObjectURL(f)
        dbDo('customTracks', 'readwrite', (st) => st.put(rec)).catch(() => {})
      })
      setCustomBlobUrls((prev) => ({ ...prev, ...newBlobMap }))
      setCustomTrackRecs((prev) => [...prev, ...addedRecs])
      toast(`Đã thêm ${list.length} bài vào ${groupName} (lưu trên máy này)`)
    },
    [toast]
  )

  const openAddModal = useCallback((defaultGroup: 'main' | 'web' | 'temp' = 'main') => {
    setEditingTrack(null)
    setFormTitle('')
    setFormArtist('')
    setFormGroup(defaultGroup)
    setFormSourceType('file')
    setFormUrl('')
    setFormFile(null)
    setFormDedication('')
    setFormLrc('')
    setFormError('')
    setEditorOpen(true)
  }, [])

  const openEditModal = useCallback((t: TrackItem) => {
    setEditingTrack(t)
    setFormTitle(t.title)
    setFormArtist(t.artist || '')
    setFormGroup(t.group === 'local' ? 'main' : t.group)
    const hasUrl = Boolean(t.sourceUrl)
    setFormSourceType(hasUrl ? 'url' : 'file')
    setFormUrl(t.sourceUrl || '')
    setFormFile(null)
    setFormDedication(t.dedication || '')
    const savedLrc = lsStore(lrcStorageKey(t))
    setFormLrc(savedLrc || t.lrc || '')
    setFormError('')
    setEditorOpen(true)
  }, [])

  const closeEditorModal = useCallback(() => {
    setEditorOpen(false)
    setEditingTrack(null)
    setFormError('')
  }, [])

  const handleEditorFilePick = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0] || null
      e.target.value = ''
      if (!f) return
      setFormFile(f)
      setFormError('')
      if (!formTitle.trim()) {
        const parsed = parseName(f.name)
        setFormTitle(parsed.title || f.name)
        if (!formArtist.trim() && parsed.artist) {
          setFormArtist(parsed.artist)
        }
      }
    },
    [formArtist, formTitle]
  )

  const handleEditorLrcFilePick = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    f.text()
      .then((txt) => setFormLrc(txt))
      .catch(() => {})
  }, [])

  const saveTrackModal = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (formSaving) return
      const title = formTitle.trim()
      const artist = formArtist.trim()
      const dedication = formDedication.trim()
      const lrc = formLrc.trim()
      const cleanUrl = formUrl.trim()

      if (!title) {
        setFormError('Vui lòng nhập tên bài hát.')
        return
      }

      if (!editingTrack) {
        // Adding a new track
        if (formSourceType === 'file' && !formFile) {
          setFormError('Vui lòng chọn file nhạc từ máy.')
          return
        }
        if (formSourceType === 'url' && !/^https?:\/\/.+/i.test(cleanUrl)) {
          setFormError('Vui lòng nhập đường dẫn nhạc hợp lệ (bắt đầu bằng http:// hoặc https://).')
          return
        }

        if (cloudStatusRef.current === 'ready') {
          setFormSaving(true)
          setFormError('')
          try {
            let audioUrl = cleanUrl
            let storagePath: string | null = null
            let fileName: string | null = null
            if (formSourceType === 'file' && formFile) {
              const up = await uploadAudioToCloud(formFile, formFile.name, 'tracks')
              audioUrl = up.publicUrl
              storagePath = up.storagePath
              fileName = formFile.name
            }
            const now = Date.now()
            const row: CloudTrackRow = {
              id: `c${now}${Math.random().toString(36).slice(2, 7)}`,
              title,
              artist,
              group_key: formGroup,
              audio_url: audioUrl,
              storage_path: storagePath,
              file_name: fileName,
              dedication: dedication || null,
              lrc: lrc || null,
              sort_order: Math.floor(now / 1000) % 2147483647,
            }
            await upsertCloudTrack(row)
            setCloudTracks((prev) => [...prev, row])
            setEditorOpen(false)
            toast(`Đã thêm “${title}” lên Cloud (đồng bộ mọi máy)`)
          } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Lỗi lưu bài hát lên Cloud')
          } finally {
            setFormSaving(false)
          }
          return
        }

        const rec: StoredCustomTrack = {
          id: `c${Date.now()}${Math.random().toString(36).slice(2, 7)}`,
          title,
          artist,
          group: formGroup,
          dedication: dedication || undefined,
          lrc: lrc || undefined,
          url: formSourceType === 'url' ? cleanUrl : undefined,
          blob: formSourceType === 'file' ? formFile || undefined : undefined,
          fileName: formSourceType === 'file' ? formFile?.name : undefined,
          added: Date.now(),
        }
        if (rec.blob) {
          const objUrl = URL.createObjectURL(rec.blob)
          setCustomBlobUrls((prev) => ({ ...prev, [rec.id]: objUrl }))
        }
        dbDo('customTracks', 'readwrite', (st) => st.put(rec)).catch(() => {})
        setCustomTrackRecs((prev) => [...prev, rec])
        setEditorOpen(false)
        toast(`Đã thêm “${title}” (lưu trên máy này)`)
        return
      }

      // Editing an existing track
      if (formSourceType === 'url' && cleanUrl && !/^https?:\/\/.+/i.test(cleanUrl)) {
        setFormError('Link nhạc phải bắt đầu bằng http:// hoặc https://.')
        return
      }

      const wasActive = activeTrackRef.current?.id === editingTrack.id
      let newSrcForActive: string | null = null

      if (cloudStatusRef.current === 'ready') {
        setFormSaving(true)
        setFormError('')
        try {
          const existingCloud = cloudTracksRef.current.find((r) => r.id === editingTrack.id)
          const oldStoragePath = existingCloud?.storage_path || editingTrack.storagePath || null
          let nextAudioUrl = existingCloud?.audio_url || editingTrack.src || ''
          let nextStoragePath = oldStoragePath
          let nextFileName = existingCloud?.file_name || editingTrack.fileName || null

          if (formSourceType === 'file' && formFile) {
            const up = await uploadAudioToCloud(formFile, formFile.name, 'tracks')
            nextAudioUrl = up.publicUrl
            nextStoragePath = up.storagePath
            nextFileName = formFile.name
            newSrcForActive = up.publicUrl
            if (oldStoragePath) void deleteCloudAudioFile(oldStoragePath)
          } else if (formSourceType === 'url' && cleanUrl) {
            if (cleanUrl !== nextAudioUrl) {
              nextAudioUrl = cleanUrl
              newSrcForActive = cleanUrl
              if (oldStoragePath) {
                void deleteCloudAudioFile(oldStoragePath)
                nextStoragePath = null
                nextFileName = null
              }
            }
          }

          const targetGroup: 'main' | 'web' | 'temp' = editingTrack.custom
            ? formGroup
            : formGroup === 'web'
              ? 'web'
              : 'main'

          const row: CloudTrackRow = {
            id: editingTrack.id,
            title,
            artist,
            group_key: targetGroup,
            audio_url: nextAudioUrl,
            storage_path: nextStoragePath,
            file_name: nextFileName,
            dedication: dedication || null,
            lrc: lrc || null,
            sort_order: existingCloud?.sort_order ?? 0,
          }
          await upsertCloudTrack(row)
          setCloudTracks((prev) => {
            const idxFound = prev.findIndex((r) => r.id === row.id)
            if (idxFound >= 0) return prev.map((r) => (r.id === row.id ? row : r))
            return [...prev, row]
          })
          // Dọn bản cục bộ nếu trùng ID
          dbDo('customTracks', 'readwrite', (st) => st.delete(row.id)).catch(() => {})
          dbDo('trackOverrides', 'readwrite', (st) => st.delete(row.id)).catch(() => {})
          setCustomTrackRecs((prev) => prev.filter((r) => r.id !== row.id))
          setOverrideMap((prev) => {
            if (!prev[row.id]) return prev
            const next = { ...prev }
            delete next[row.id]
            return next
          })

          if (wasActive) {
            document.title = `${title} | ${COUPLE_DISPLAY}`
            const updatedTrackForLyrics: TrackItem = {
              ...editingTrack,
              title,
              artist,
              dedication: dedication || undefined,
              lrc: lrc || undefined,
              src: newSrcForActive || editingTrack.src,
            }
            loadLyricsForTrack(updatedTrackForLyrics)
            if (newSrcForActive && audioRef.current) {
              const wasPlayingNow = !audioRef.current.paused
              audioRef.current.src = newSrcForActive
              if (wasPlayingNow) playRef.current()
            }
          }

          setEditorOpen(false)
          setEditingTrack(null)
          toast(`Đã cập nhật “${title}” lên Cloud`)
        } catch (err) {
          setFormError(err instanceof Error ? err.message : 'Lỗi cập nhật bài hát lên Cloud')
        } finally {
          setFormSaving(false)
        }
        return
      }

      if (editingTrack.custom) {
        const prevRec = customTrackRecs.find((r) => r.id === editingTrack.id)
        if (!prevRec) return
        let nextBlob = prevRec.blob
        let nextFileName = prevRec.fileName
        let nextUrl = prevRec.url

        if (formSourceType === 'file' && formFile) {
          nextBlob = formFile
          nextFileName = formFile.name
          nextUrl = undefined
          const oldObj = customBlobUrlsRef.current[prevRec.id]
          if (oldObj) URL.revokeObjectURL(oldObj)
          const objUrl = URL.createObjectURL(formFile)
          setCustomBlobUrls((prev) => ({ ...prev, [prevRec.id]: objUrl }))
          newSrcForActive = objUrl
        } else if (formSourceType === 'url' && cleanUrl) {
          nextUrl = cleanUrl
          nextBlob = undefined
          nextFileName = undefined
          const oldObj = customBlobUrlsRef.current[prevRec.id]
          if (oldObj) {
            URL.revokeObjectURL(oldObj)
            setCustomBlobUrls((prev) => {
              const next = { ...prev }
              delete next[prevRec.id]
              return next
            })
          }
          if (cleanUrl !== prevRec.url) newSrcForActive = cleanUrl
        }

        const updated: StoredCustomTrack = {
          ...prevRec,
          title,
          artist,
          group: formGroup,
          dedication: dedication || undefined,
          lrc: lrc || undefined,
          url: nextUrl,
          blob: nextBlob,
          fileName: nextFileName,
        }
        dbDo('customTracks', 'readwrite', (st) => st.put(updated)).catch(() => {})
        setCustomTrackRecs((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      } else {
        // Built-in or party track override (local fallback)
        const prevOv = overrideMap[editingTrack.id]
        const targetGroup: 'main' | 'web' = formGroup === 'web' ? 'web' : 'main'
        let nextBlob = prevOv?.blob
        let nextFileName = prevOv?.fileName
        let nextUrl = prevOv?.url

        if (formSourceType === 'file' && formFile) {
          nextBlob = formFile
          nextFileName = formFile.name
          nextUrl = undefined
          const oldObj = overrideBlobUrlsRef.current[editingTrack.id]
          if (oldObj) URL.revokeObjectURL(oldObj)
          const objUrl = URL.createObjectURL(formFile)
          setOverrideBlobUrls((prev) => ({ ...prev, [editingTrack.id]: objUrl }))
          newSrcForActive = objUrl
        } else if (formSourceType === 'url' && cleanUrl) {
          nextUrl = cleanUrl
          nextBlob = undefined
          nextFileName = undefined
          const oldObj = overrideBlobUrlsRef.current[editingTrack.id]
          if (oldObj) {
            URL.revokeObjectURL(oldObj)
            setOverrideBlobUrls((prev) => {
              const next = { ...prev }
              delete next[editingTrack.id]
              return next
            })
          }
          if (cleanUrl !== editingTrack.src) newSrcForActive = cleanUrl
        }

        const ov: StoredTrackOverride = {
          id: editingTrack.id,
          title,
          artist,
          group: targetGroup,
          dedication: dedication || undefined,
          lrc: lrc || undefined,
          url: nextUrl,
          blob: nextBlob,
          fileName: nextFileName,
        }
        dbDo('trackOverrides', 'readwrite', (st) => st.put(ov)).catch(() => {})
        setOverrideMap((prev) => ({ ...prev, [ov.id]: ov }))
      }

      if (wasActive) {
        document.title = `${title} | ${COUPLE_DISPLAY}`
        const updatedTrackForLyrics: TrackItem = {
          ...editingTrack,
          title,
          artist,
          dedication: dedication || undefined,
          lrc: lrc || undefined,
          src: newSrcForActive || editingTrack.src,
        }
        loadLyricsForTrack(updatedTrackForLyrics)
        if (newSrcForActive && audioRef.current) {
          const wasPlayingNow = !audioRef.current.paused
          audioRef.current.src = newSrcForActive
          if (wasPlayingNow) playRef.current()
        }
      }

      setEditorOpen(false)
      setEditingTrack(null)
      toast(`Đã lưu thay đổi cho “${title}”`)
    },
    [
      customTrackRecs,
      editingTrack,
      formArtist,
      formDedication,
      formFile,
      formGroup,
      formLrc,
      formSaving,
      formSourceType,
      formTitle,
      formUrl,
      loadLyricsForTrack,
      overrideMap,
      toast,
    ]
  )

  const deleteTrack = useCallback(
    async (t: TrackItem) => {
      const flat = tracksRef.current
      const at = flat.findIndex((x) => x.id === t.id)
      const wasCurrent = activeTrackRef.current?.id === t.id || at === idxRef.current
      const remaining = flat.filter((x) => x.id !== t.id)
      const isDefault = defaultTrackIdsRef.current.has(t.id)

      if (cloudStatusRef.current === 'ready') {
        try {
          if (t.cloud || cloudTracksRef.current.some((r) => r.id === t.id)) {
            const row = cloudTracksRef.current.find((r) => r.id === t.id)
            await deleteCloudTrack(t.id, row?.storage_path || t.storagePath)
            setCloudTracks((prev) => prev.filter((r) => r.id !== t.id))
          }
          if (isDefault) {
            const nextDeleted = Array.from(new Set([...deletedIds, t.id]))
            setDeletedIds(nextDeleted)
            saveDeletedTrackIds(nextDeleted)
            await saveCloudDeletedIds(nextDeleted)
          }
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Lỗi xoá bài hát trên Cloud')
          return
        }
      } else if (isDefault) {
        setDeletedIds((prev) => {
          const next = Array.from(new Set([...prev, t.id]))
          saveDeletedTrackIds(next)
          return next
        })
      }

      if (t.custom) {
        const objUrl = customBlobUrlsRef.current[t.id]
        if (objUrl) {
          URL.revokeObjectURL(objUrl)
          setCustomBlobUrls((prev) => {
            const next = { ...prev }
            delete next[t.id]
            return next
          })
        }
        dbDo('customTracks', 'readwrite', (st) => st.delete(t.id)).catch(() => {})
        dbDo('tracks', 'readwrite', (st) => st.delete(t.id)).catch(() => {})
        setCustomTrackRecs((prev) => prev.filter((r) => r.id !== t.id))
      } else {
        const ovUrl = overrideBlobUrlsRef.current[t.id]
        if (ovUrl) {
          URL.revokeObjectURL(ovUrl)
          setOverrideBlobUrls((prev) => {
            const next = { ...prev }
            delete next[t.id]
            return next
          })
        }
        dbDo('trackOverrides', 'readwrite', (st) => st.delete(t.id)).catch(() => {})
        setOverrideMap((prev) => {
          if (!prev[t.id]) return prev
          const next = { ...prev }
          delete next[t.id]
          return next
        })
      }

      if (wasCurrent) {
        audioRef.current?.pause()
        tracksRef.current = remaining
        if (remaining.length > 0) {
          loadTrack(Math.min(Math.max(at, 0), remaining.length - 1), false)
        } else {
          activeTrackRef.current = null
          setActiveTrackId(null)
          if (audioRef.current) audioRef.current.removeAttribute('src')
          setCurTime(0)
          setDuration(0)
        }
      }

      toast(
        cloudStatusRef.current === 'ready'
          ? `Đã xoá “${t.title}” trên Cloud`
          : `Đã xoá “${t.title}”`
      )
    },
    [deletedIds, loadTrack, toast]
  )

  const clearTemp = useCallback(async () => {
    const tempItems = groupsRef.current.temp
    if (!tempItems.length) return
    const tempIdSet = new Set(tempItems.map((t) => t.id))
    const wasCurrent = Boolean(
      activeTrackRef.current && tempIdSet.has(activeTrackRef.current.id)
    )
    for (const t of tempItems) {
      if (cloudStatusRef.current === 'ready' && t.cloud) {
        await deleteCloudTrack(t.id, t.storagePath).catch(() => {})
      }
      const objUrl = customBlobUrlsRef.current[t.id]
      if (objUrl) URL.revokeObjectURL(objUrl)
      dbDo('customTracks', 'readwrite', (st) => st.delete(t.id)).catch(() => {})
      dbDo('tracks', 'readwrite', (st) => st.delete(t.id)).catch(() => {})
    }
    if (cloudStatusRef.current === 'ready') {
      setCloudTracks((prev) => prev.filter((r) => !tempIdSet.has(r.id)))
    }
    setCustomBlobUrls((prev) => {
      const next = { ...prev }
      tempIdSet.forEach((id) => delete next[id])
      return next
    })
    setCustomTrackRecs((prev) => prev.filter((r) => !tempIdSet.has(r.id)))
    if (wasCurrent) {
      audioRef.current?.pause()
      const remaining = tracksRef.current.filter((t) => !tempIdSet.has(t.id))
      tracksRef.current = remaining
      if (remaining.length) loadTrack(0, false)
    }
    toast('Đã xoá nhạc thêm tạm')
  }, [loadTrack, toast])

  const restoreDefaults = useCallback(async () => {
    Object.values(overrideBlobUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
    setOverrideBlobUrls({})
    setOverrideMap({})
    setDeletedIds([])
    saveDeletedTrackIds([])
    setTrackOrder([])
    saveTrackOrder([])
    dbDo('trackOverrides', 'readwrite', (st) => st.clear()).catch(() => {})
    if (cloudStatusRef.current === 'ready') {
      const defIds = Array.from(defaultTrackIdsRef.current)
      await clearCloudOverridesAndDeleted(defIds).catch(() => {})
      setCloudTracks((prev) => prev.filter((r) => !defaultTrackIdsRef.current.has(r.id)))
    }
    toast('Đã khôi phục danh sách mặc định')
  }, [toast])

  // ---------- Web party folder (/music/party/list.json -> reference party folder fallback) ----------
  const loadWebFolder = useCallback(
    async (manual: boolean) => {
      const base = import.meta.env.BASE_URL || '/'
      const localWebDir = `${base.endsWith('/') ? base : `${base}/`}music/party/`
      try {
        let names: string[] = []
        let activeDir = localWebDir

        try {
          const res = await fetch(`${localWebDir}list.json`, { cache: 'no-store' })
          if (res.ok) {
            const data = await res.json()
            if (Array.isArray(data) && data.length > 0) {
              names = data
            }
          }
        } catch {
          // ignore local fetch error
        }

        if (!names.length) {
          try {
            const gh = await fetch(REPO_PARTY_API, { cache: 'no-store' })
            if (gh.ok) {
              const arr = (await gh.json()) as { type: string; name: string }[]
              const ghNames = (arr || [])
                .filter((x) => x.type === 'file' && AUDIO_RE.test(x.name))
                .map((x) => x.name)
              if (ghNames.length) names = ghNames
            }
          } catch {
            // ignore GitHub API error
          }
        }

        if (!names.length) {
          activeDir = REF_PARTY_DIR
          try {
            const refRes = await fetch(`${REF_PARTY_DIR}list.json`, { cache: 'no-store' })
            if (refRes.ok) {
              const refData = await refRes.json()
              if (Array.isArray(refData) && refData.length > 0) names = refData
            }
          } catch {
            // fallback to built-in list
          }
          if (!names.length) names = REF_PARTY_FALLBACK_FILES
        }

        const lrcs: Record<string, string> = {}
        names.forEach((n) => {
          if (LRC_RE.test(n)) lrcs[baseName(n)] = activeDir + encodeURIComponent(n)
        })
        const audioNames = names.filter((n) => AUDIO_RE.test(n)).sort(byName)
        const webTracks: TrackItem[] = audioNames.map((n) => {
          const p = parseName(n)
          return {
            id: `w:${n}`,
            title: p.title,
            artist: p.artist || 'Nhạc tiệc',
            src: activeDir + encodeURIComponent(n),
            lrcSrc: lrcs[baseName(n)],
            cover: coverFor(n),
            group: 'web',
          }
        })
        setBaseWebTracks(webTracks)
        if (manual) toast(`Thư mục nhạc tiệc: ${webTracks.length} bài`)
      } catch {
        if (manual) toast('Không đọc được thư mục nhạc tiệc trên web, thử lại sau ít phút')
      }
    },
    [toast]
  )

  // ---------- Local computer directory (File System Access API) ----------
  const scanLocal = useCallback(
    async (manual: boolean) => {
      const dir = localDirRef.current
      if (!dir) return
      try {
        const all = await walkDirectory(dir, '', [], 0)
        const lrcs: Record<string, FileSystemFileHandle> = {}
        all.forEach((f) => {
          if (LRC_RE.test(f.path)) lrcs[baseName(f.path)] = f.handle
        })
        const files = all
          .filter((f) => AUDIO_RE.test(f.path))
          .sort((a, b) => byName(a.path, b.path))
        const oldMap = new Map(localTracksRef.current.map((t) => [t.id, t]))
        const before = localTracksRef.current.length
        const nextLocal: TrackItem[] = files.map((f) => {
          const id = `l:${f.path}`
          const existing = oldMap.get(id)
          if (existing) {
            existing.lrcHandle = lrcs[baseName(f.path)]
            return existing
          }
          const p = parseName(f.path)
          return {
            id,
            title: p.title,
            artist: p.artist || dir.name,
            handle: f.handle,
            lrcHandle: lrcs[baseName(f.path)],
            cover: coverFor(f.path),
            group: 'local',
          }
        })
        setNeedPermission(false)
        setLocalTracks(nextLocal)
        if (manual) toast(`Thư mục “${dir.name}”: ${nextLocal.length} bài`)
        else if (nextLocal.length > before && before > 0) {
          toast(`Có ${nextLocal.length - before} bài mới trong thư mục`)
        }
      } catch {
        setNeedPermission(true)
      }
    },
    [toast]
  )

  const askLocalPermission = useCallback(() => {
    const dir = localDirRef.current
    if (!dir) return
    dir
      .requestPermission({ mode: 'read' })
      .then((p) => {
        if (p === 'granted') scanLocal(true)
      })
      .catch(() => {})
  }, [scanLocal])
  askLocalPermissionRef.current = askLocalPermission

  const pickLocalDir = useCallback(() => {
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts: { id: string; mode: 'read' }) => Promise<DirHandleLike>
      }
    ).showDirectoryPicker
    if (!picker) return
    picker({ id: 'musicplay', mode: 'read' })
      .then((h) => {
        localDirRef.current = h
        setLocalDirName(h.name)
        setLocalTracks([])
        dbDo('handles', 'readwrite', (st) => st.put(h, 'dir')).catch(() => {})
        return scanLocal(true)
      })
      .catch(() => {})
  }, [scanLocal])

  const forgetLocal = useCallback(() => {
    const wasCurrent = tracksRef.current[idxRef.current]?.group === 'local'
    localTracksRef.current.forEach((t) => {
      if (t.src) URL.revokeObjectURL(t.src)
    })
    localDirRef.current = null
    setLocalDirName(null)
    setNeedPermission(false)
    dbDo('handles', 'readwrite', (st) => st.delete('dir')).catch(() => {})
    setLocalTracks([])
    if (wasCurrent) {
      audioRef.current?.pause()
      loadTrack(0, false)
    }
  }, [loadTrack])

  // ---------- Ceremony Sound Pads ----------
  const rampAudioVol = (
    pl: ActivePadPlayer,
    a: HTMLAudioElement,
    to: number,
    ms: number,
    done?: () => void
  ) => {
    if (pl.rampTimer) {
      window.clearInterval(pl.rampTimer)
      pl.rampTimer = undefined
    }
    const from = a.volume
    const t0 = performance.now()
    pl.rampTimer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms)
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k))
      if (k >= 1) {
        if (pl.rampTimer) {
          window.clearInterval(pl.rampTimer)
          pl.rampTimer = undefined
        }
        if (done) done()
      }
    }, 30)
  }

  const endPad = useCallback(
    (id: string, pl: ActivePadPlayer) => {
      if (pl.rampTimer) {
        window.clearInterval(pl.rampTimer)
        pl.rampTimer = undefined
      }
      if (padPlayersRef.current[id] !== pl) return
      delete padPlayersRef.current[id]
      setPlayingPadIds((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      setPadProgress((prev) => ({ ...prev, [id]: 0 }))
      if (!padsPlaying() && pausedByPadRef.current) resumeFromPad()
    },
    [padsPlaying, resumeFromPad]
  )

  const stopPad = useCallback(
    (id: string, skipResume = false) => {
      const pl = padPlayersRef.current[id]
      if (!pl || pl.stopping) return
      pl.stopping = true
      setPlayingPadIds((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      if (pl.audio) {
        const a = pl.audio
        rampAudioVol(pl, a, 0, 700, () => {
          a.pause()
          endPad(id, pl)
        })
      } else if (pl.synth) {
        pl.synth.stop()
        endPad(id, pl)
      } else {
        endPad(id, pl)
      }
      if (!skipResume && !padsPlaying() && pausedByPadRef.current) resumeFromPad()
    },
    [endPad, padsPlaying, resumeFromPad]
  )

  const stopAllPads = useCallback(
    (skipResume = false) => {
      Object.keys(padPlayersRef.current).forEach((id) => stopPad(id, true))
      if (!skipResume && pausedByPadRef.current) resumeFromPad()
      else if (skipResume) {
        pausedByPadRef.current = false
        setPausedByPad(false)
      }
    },
    [resumeFromPad, stopPad]
  )
  stopAllPadsRef.current = stopAllPads

  const startPad = useCallback(
    (tabIdx: number, padIdx: number) => {
      const def = PAD_TABS[tabIdx]?.pads[padIdx]
      if (!def) return
      const id = `${tabIdx}-${padIdx}`
      const mode: PadMode = def.mode || 'music'
      const effectiveName = cloudPadsRef.current[id]?.name || localPadMetaRef.current[id]?.name || def.name
      const loop =
        cloudPadMetaRef.current[id]?.loop ?? localPadMetaRef.current[id]?.loop ?? Boolean(def.loop)

      if (mode === 'music') {
        Object.keys(padPlayersRef.current).forEach((k) => {
          if (padPlayersRef.current[k]?.mode === 'music') stopPad(k, true)
        })
      }

      const cloudPadUrl = cloudPadsRef.current[id]?.audio_url
      const customUrl = cloudPadUrl || customPadUrlsRef.current[id] || localPadMetaRef.current[id]?.url
      const candidateUrls = customUrl ? [customUrl] : getPadUrls(def)

      const startSynthFallback = () => {
        if (!def.synthSfx) return false
        const pl: ActivePadPlayer = { mode }
        const synth = playSynthSfx(
          def.synthSfx,
          (ratio) => setPadProgress((prev) => ({ ...prev, [id]: ratio * 100 })),
          () => endPad(id, pl)
        )
        if (!synth) return false
        pl.synth = synth
        padPlayersRef.current[id] = pl
        setPlayingPadIds((prev) => ({ ...prev, [id]: true }))
        pauseForPad()
        return true
      }

      const tryUrlAt = (urlIndex: number) => {
        if (urlIndex >= candidateUrls.length) {
          if (startSynthFallback()) return
          if (!padsPlaying() && pausedByPadRef.current) resumeFromPad()
          toast(`Chưa có file nhạc cho “${effectiveName}” (bật ✎ Sửa pad để gán nhạc)`)
          return
        }
        const a = new Audio(candidateUrls[urlIndex])
        a.loop = loop
        a.volume = mode === 'music' ? 0 : 1
        const pl: ActivePadPlayer = { audio: a, mode }
        padPlayersRef.current[id] = pl

        a.addEventListener('ended', () => endPad(id, pl))
        a.addEventListener('error', () => {
          if (padPlayersRef.current[id] === pl) {
            if (pl.rampTimer) window.clearInterval(pl.rampTimer)
            delete padPlayersRef.current[id]
            setPlayingPadIds((prev) => {
              const next = { ...prev }
              delete next[id]
              return next
            })
            setPadProgress((prev) => ({ ...prev, [id]: 0 }))
            tryUrlAt(urlIndex + 1)
          }
        })
        a.addEventListener('timeupdate', () => {
          if (a.duration) {
            setPadProgress((prev) => ({ ...prev, [id]: (a.currentTime / a.duration) * 100 }))
          }
        })

        const pr = a.play()
        if (pr && typeof pr.catch === 'function') {
          pr.catch((err: DOMException) => {
            if (err?.name === 'NotAllowedError') {
              toast('Bấm lại pad để trình duyệt cho phát tiếng')
              endPad(id, pl)
            }
          })
        }
        if (mode === 'music') rampAudioVol(pl, a, 1, 400)
        setPlayingPadIds((prev) => ({ ...prev, [id]: true }))
        pauseForPad()
      }

      tryUrlAt(0)
    },
    [endPad, padsPlaying, pauseForPad, resumeFromPad, stopPad, toast]
  )

  const togglePad = useCallback(
    (tabIdx: number, padIdx: number) => {
      const id = `${tabIdx}-${padIdx}`
      const existing = padPlayersRef.current[id]
      if (existing && !existing.stopping) stopPad(id)
      else startPad(tabIdx, padIdx)
    },
    [startPad, stopPad]
  )

  const openPadEditor = useCallback((tabIdx: number, padIdx: number) => {
    const def = PAD_TABS[tabIdx]?.pads[padIdx]
    if (!def) return
    const id = `${tabIdx}-${padIdx}`
    const cloudRow = cloudPadsRef.current[id]
    const locMeta = localPadMetaRef.current[id]
    const currentName = cloudRow?.name || locMeta?.name || def.name
    const currentUrl = cloudRow?.audio_url || locMeta?.url || getPadUrls(def)[0] || ''
    const currentLoop =
      cloudPadMetaRef.current[id]?.loop ?? locMeta?.loop ?? Boolean(def.loop)

    setPadEditorTarget({ tabIdx, padIdx, id })
    setPadFormName(currentName)
    setPadFormSourceType(cloudRow?.storage_path || customPadUrlsRef.current[id] ? 'file' : 'url')
    setPadFormUrl(currentUrl)
    setPadFormFile(null)
    setPadFormLoop(currentLoop)
    setPadFormError('')
  }, [])

  const closePadEditor = useCallback(() => {
    setPadEditorTarget(null)
    setPadFormFile(null)
    setPadFormError('')
  }, [])

  const savePadModal = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!padEditorTarget || padFormSaving) return
      const { tabIdx, padIdx, id } = padEditorTarget
      const def = PAD_TABS[tabIdx]?.pads[padIdx]
      if (!def) return

      const name = padFormName.trim()
      const cleanUrl = padFormUrl.trim()
      if (!name) {
        setPadFormError('Vui lòng nhập tên nút pad.')
        return
      }
      if (padFormSourceType === 'url' && cleanUrl && !/^https?:\/\/.+/i.test(cleanUrl)) {
        setPadFormError('Link nhạc phải bắt đầu bằng http:// hoặc https://.')
        return
      }

      if (cloudStatusRef.current === 'ready') {
        setPadFormSaving(true)
        setPadFormError('')
        try {
          const existing = cloudPadsRef.current[id]
          const oldPath = existing?.storage_path || null
          let nextUrl = existing?.audio_url || getPadUrls(def)[0] || ''
          let nextPath = oldPath
          let nextFileName = existing?.file_name || null

          if (padFormSourceType === 'file' && padFormFile) {
            const up = await uploadAudioToCloud(padFormFile, padFormFile.name, 'pads')
            nextUrl = up.publicUrl
            nextPath = up.storagePath
            nextFileName = padFormFile.name
            if (oldPath) void deleteCloudAudioFile(oldPath)
          } else if (padFormSourceType === 'url' && cleanUrl) {
            if (cleanUrl !== nextUrl) {
              nextUrl = cleanUrl
              if (oldPath) {
                void deleteCloudAudioFile(oldPath)
                nextPath = null
                nextFileName = null
              }
            }
          }

          const row: CloudPadRow = {
            pad_id: id,
            name,
            audio_url: nextUrl,
            storage_path: nextPath,
            file_name: nextFileName,
          }
          await upsertCloudPad(row)
          setCloudPads((prev) => ({ ...prev, [id]: row }))

          const nextMeta: Record<string, CloudPadMeta> = {
            ...cloudPadMetaRef.current,
            [id]: { loop: padFormLoop },
          }
          await saveCloudPadMeta(nextMeta)
          setCloudPadMeta(nextMeta)

          setPadEditorTarget(null)
          setPadFormFile(null)
          toast(`Đã lưu pad “${name}” lên Supabase Cloud`)
        } catch (err) {
          setPadFormError(err instanceof Error ? err.message : 'Lỗi lưu pad lên Cloud')
        } finally {
          setPadFormSaving(false)
        }
        return
      }

      // Local fallback when Cloud is not active
      if (padFormSourceType === 'file' && padFormFile) {
        const prevUrl = customPadUrlsRef.current[id]
        if (prevUrl) URL.revokeObjectURL(prevUrl)
        const objUrl = URL.createObjectURL(padFormFile)
        setCustomPadUrls((prev) => ({ ...prev, [id]: objUrl }))
        const rec: StoredPadAudio = { id, name: padFormFile.name, blob: padFormFile }
        dbDo('pads', 'readwrite', (st) => st.put(rec)).catch(() => {})
      }

      const nextLocMeta: Record<string, LocalPadMeta> = {
        ...localPadMetaRef.current,
        [id]: {
          name,
          url: padFormSourceType === 'url' && cleanUrl ? cleanUrl : localPadMetaRef.current[id]?.url,
          loop: padFormLoop,
        },
      }
      setLocalPadMeta(nextLocMeta)
      saveLocalPadMeta(nextLocMeta)
      setPadEditorTarget(null)
      setPadFormFile(null)
      toast(`Đã lưu pad “${name}” (cục bộ trên máy này)`)
    },
    [
      padEditorTarget,
      padFormFile,
      padFormLoop,
      padFormName,
      padFormSaving,
      padFormSourceType,
      padFormUrl,
      toast,
    ]
  )

  const resetPadToDefault = useCallback(async () => {
    if (!padEditorTarget || padFormSaving) return
    const { tabIdx, padIdx, id } = padEditorTarget
    const def = PAD_TABS[tabIdx]?.pads[padIdx]
    if (!def) return

    if (cloudStatusRef.current === 'ready') {
      setPadFormSaving(true)
      try {
        const existing = cloudPadsRef.current[id]
        if (existing) {
          await deleteCloudPad(id, existing.storage_path)
          setCloudPads((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
        }
        if (cloudPadMetaRef.current[id]) {
          const nextMeta = { ...cloudPadMetaRef.current }
          delete nextMeta[id]
          await saveCloudPadMeta(nextMeta)
          setCloudPadMeta(nextMeta)
        }
      } catch (err) {
        setPadFormError(err instanceof Error ? err.message : 'Lỗi khôi phục pad')
        setPadFormSaving(false)
        return
      } finally {
        setPadFormSaving(false)
      }
    }

    if (customPadUrlsRef.current[id]) {
      URL.revokeObjectURL(customPadUrlsRef.current[id])
      setCustomPadUrls((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      dbDo('pads', 'readwrite', (st) => st.delete(id)).catch(() => {})
    }
    if (localPadMetaRef.current[id]) {
      const nextLoc = { ...localPadMetaRef.current }
      delete nextLoc[id]
      setLocalPadMeta(nextLoc)
      saveLocalPadMeta(nextLoc)
    }

    setPadEditorTarget(null)
    toast(`Đã khôi phục pad “${def.name}” về mặc định`)
  }, [padEditorTarget, padFormSaving, toast])

  const handlePadContextMenu = useCallback(
    (e: React.MouseEvent, tabIdx: number, padIdx: number) => {
      e.preventDefault()
      openPadEditor(tabIdx, padIdx)
    },
    [openPadEditor]
  )

  const handlePadFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      const id = assignPadTargetRef.current
      assignPadTargetRef.current = null
      if (!file || !id) return

      if (cloudStatusRef.current === 'ready') {
        toast(`Đang tải file Pad lên Cloud: ${file.name}…`)
        try {
          const oldPath = cloudPadsRef.current[id]?.storage_path
          const up = await uploadAudioToCloud(file, file.name, 'pads')
          const row: CloudPadRow = {
            pad_id: id,
            name: file.name,
            audio_url: up.publicUrl,
            storage_path: up.storagePath,
            file_name: file.name,
          }
          await upsertCloudPad(row)
          setCloudPads((prev) => ({ ...prev, [id]: row }))
          if (oldPath) void deleteCloudAudioFile(oldPath)
          toast(`Đã gán “${file.name}” cho pad trên Cloud (đồng bộ mọi máy)`)
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Lỗi tải file Pad lên Cloud')
        }
        return
      }

      const prevUrl = customPadUrlsRef.current[id]
      if (prevUrl) URL.revokeObjectURL(prevUrl)
      const url = URL.createObjectURL(file)
      setCustomPadUrls((prev) => ({ ...prev, [id]: url }))
      const rec: StoredPadAudio = { id, name: file.name, blob: file }
      dbDo('pads', 'readwrite', (st) => st.put(rec)).catch(() => {})
      toast(`Đã gán “${file.name}” cho pad (lưu trên máy này)`)
    },
    [toast]
  )

  // ---------- Background slideshow (lightweight on iOS/mobile to avoid GPU OOM reloads) ----------
  useEffect(() => {
    const fullPool = GALLERY_PHOTOS.length ? [...GALLERY_PHOTOS] : [HERO_COVER]
    fullPool.sort(() => Math.random() - 0.5)
    // Trên iOS/mobile chỉ xoay vòng tối đa 6 ảnh và chu kỳ chậm hơn để không tràn RAM GPU Safari
    const pool = IS_MOBILE ? fullPool.slice(0, 6) : fullPool
    let photoIdx = 0
    let front: 0 | 1 = 0
    let cancelled = false

    const nextBg = () => {
      if (document.hidden) return
      const url = pool[photoIdx++ % pool.length]
      const img = new Image()
      img.onload = () => {
        if (cancelled) return
        front = front === 0 ? 1 : 0
        setBgLayers((prev) => (front === 0 ? [url, prev[1]] : [prev[0], url]))
        setBgFront(front)
      }
      img.src = url
    }

    nextBg()
    const timer = window.setInterval(nextBg, IS_MOBILE ? 25000 : 9000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  // ---------- Caption interval ----------
  useEffect(() => {
    const timer = window.setInterval(() => showCaption(false), 7000)
    return () => window.clearInterval(timer)
  }, [showCaption])

  // ---------- RAF loop: lyrics + audio glow meter (only runs while playing, scoped to glowRef) ----------
  useEffect(() => {
    const onResize = () => lyTick(true)
    window.addEventListener('resize', onResize)

    const glowEl = glowRef.current
    if (!isPlaying) {
      if (glowEl) glowEl.style.setProperty('--mp-lvl', '0')
      return () => {
        window.removeEventListener('resize', onResize)
      }
    }

    // Trên iOS/mobile không cần chạy JS 60fps nếu bài không có lời LRC (vòng sáng dùng CSS nhẹ hơn)
    if (IS_MOBILE && !lyLines) {
      return () => {
        window.removeEventListener('resize', onResize)
      }
    }

    let rafId = 0
    let lvl = 0
    const tick = () => {
      if (lyLines) lyTick(false)
      if (!IS_MOBILE) {
        const audio = audioRef.current
        const targetGlow = glowRef.current
        if (audio && targetGlow) {
          const pipe = audioPipelineMap.get(audio)
          if (pipe && !audio.paused) {
            pipe.analyser.getByteFrequencyData(pipe.freq)
            let sum = 0
            for (let i = 0; i < 16; i++) sum += pipe.freq[i]
            const target = Math.min(1, Math.max(0, (sum / 16 - 90) / 140))
            lvl += (target - lvl) * 0.35
          } else if (!audio.paused) {
            const pulse = 0.3 + 0.22 * Math.sin(performance.now() / 260)
            lvl += (pulse - lvl) * 0.2
          } else {
            lvl *= 0.9
          }
          targetGlow.style.setProperty('--mp-lvl', lvl.toFixed(3))
        }
      }
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onResize)
    }
  }, [isPlaying, lyLines, lyTick])

  // ---------- Initial data load (IndexedDB custom tracks, overrides, pads, local dir, web folder, track 0) ----------
  useEffect(() => {
    const audioEl = audioRef.current

    Promise.all([
      dbDo<StoredCustomTrack[]>('customTracks', 'readonly', (st) => st.getAll()).catch(() => []),
      dbDo<StoredTempTrack[]>('tracks', 'readonly', (st) => st.getAll()).catch(() => []),
    ])
      .then(([customRows, legacyRows]) => {
        const merged: StoredCustomTrack[] = [...(customRows || [])]
        const existingIds = new Set(merged.map((r) => r.id))
        ;(legacyRows || []).forEach((leg) => {
          if (existingIds.has(leg.id)) return
          const parsed = parseName(leg.name)
          const migrated: StoredCustomTrack = {
            id: leg.id,
            title: parsed.title || leg.name,
            artist: parsed.artist || 'Nhạc thêm tạm',
            group: 'temp',
            blob: leg.blob,
            fileName: leg.name,
            added: leg.added,
          }
          merged.push(migrated)
          dbDo('customTracks', 'readwrite', (st) => st.put(migrated)).catch(() => {})
          dbDo('tracks', 'readwrite', (st) => st.delete(leg.id)).catch(() => {})
        })
        if (!merged.length) return
        const urlMap: Record<string, string> = {}
        merged.forEach((r) => {
          if (r.blob) urlMap[r.id] = URL.createObjectURL(r.blob)
        })
        setCustomBlobUrls(urlMap)
        setCustomTrackRecs(merged)
      })
      .catch(() => {})

    dbDo<StoredTrackOverride[]>('trackOverrides', 'readonly', (st) => st.getAll())
      .then((rows) => {
        if (!rows?.length) return
        const map: Record<string, StoredTrackOverride> = {}
        const urlMap: Record<string, string> = {}
        rows.forEach((ov) => {
          map[ov.id] = ov
          if (ov.blob) urlMap[ov.id] = URL.createObjectURL(ov.blob)
        })
        setOverrideBlobUrls(urlMap)
        setOverrideMap(map)
      })
      .catch(() => {})

    dbDo<StoredPadAudio[]>('pads', 'readonly', (st) => st.getAll())
      .then((rows) => {
        if (!rows?.length) return
        const map: Record<string, string> = {}
        rows.forEach((r) => {
          map[r.id] = URL.createObjectURL(r.blob)
        })
        setCustomPadUrls(map)
      })
      .catch(() => {})

    const initTimer = window.setTimeout(() => {
      void loadWebFolder(false)
      void syncFromCloud(false)
      if (tracksRef.current.length > 0) loadTrack(0, true)
    }, 0)

    let dirScanTimer: number | null = null
    if (CAN_PICK_DIR) {
      dbDo<DirHandleLike>('handles', 'readonly', (st) => st.get('dir'))
        .then((h) => {
          if (!h) return
          localDirRef.current = h
          setLocalDirName(h.name)
          return h.queryPermission({ mode: 'read' }).then((p) => {
            if (p === 'granted') scanLocal(false)
            else setNeedPermission(true)
          })
        })
        .catch(() => {})

      dirScanTimer = window.setInterval(() => {
        if (localDirRef.current && !needPermissionRef.current) scanLocal(false)
      }, 20000)
    }

    return () => {
      window.clearTimeout(initTimer)
      if (dirScanTimer) window.clearInterval(dirScanTimer)
      if (skipTimerRef.current) window.clearTimeout(skipTimerRef.current)
      if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current)
      if (padPauseTimerRef.current) window.clearTimeout(padPauseTimerRef.current)
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      stopAllPadsRef.current(true)
      audioEl?.pause()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- Audio element event listeners & visibility resume ----------
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const syncMediaState = () => {
      if (!('mediaSession' in navigator)) return
      try {
        navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'
        if (
          audio.duration &&
          Number.isFinite(audio.duration) &&
          navigator.mediaSession.setPositionState
        ) {
          navigator.mediaSession.setPositionState({
            duration: audio.duration,
            playbackRate: audio.playbackRate || 1,
            position: Math.min(audio.currentTime, audio.duration),
          })
        }
      } catch {
        // ignore
      }
    }

    const onPlay = () => {
      setIsPlaying(true)
      syncMediaState()
    }
    const onPlaying = () => {
      failCountRef.current = 0
    }
    const onPause = () => {
      setIsPlaying(false)
      syncMediaState()
    }
    const onEnded = () => {
      if (repeatOneRef.current) {
        audio.currentTime = 0
        playRef.current()
      } else {
        nextTrack()
      }
    }
    const onLoadedMeta = () => {
      setDuration(audio.duration || 0)
      syncMediaState()
    }
    const onTimeUpdate = () => {
      setCurTime(audio.currentTime || 0)
    }
    const onSeeked = () => {
      lyTick(true)
      syncMediaState()
    }
    const onError = () => {
      if (audio.error && audio.error.code === MediaError.MEDIA_ERR_ABORTED) return
      if (audio.getAttribute('src')) skipBroken(activeTrackRef.current, loadTokenRef.current)
    }
    const onVisChange = () => {
      const pipe = audioPipelineMap.get(audio)
      if (!document.hidden && pipe && pipe.ctx.state === 'suspended' && !audio.paused) {
        pipe.ctx.resume().catch(() => {})
      }
    }

    audio.addEventListener('play', onPlay)
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('loadedmetadata', onLoadedMeta)
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('seeked', onSeeked)
    audio.addEventListener('error', onError)
    document.addEventListener('visibilitychange', onVisChange)

    return () => {
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('loadedmetadata', onLoadedMeta)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('seeked', onSeeked)
      audio.removeEventListener('error', onError)
      document.removeEventListener('visibilitychange', onVisChange)
    }
  }, [lyTick, nextTrack, skipBroken])

  // ---------- Auto-refresh from Supabase Cloud (Realtime + window focus) ----------
  useEffect(() => {
    if (cloudStatus !== 'ready') return
    const client = createSupabaseClient()
    const onFocus = () => {
      void syncFromCloud(false)
    }
    window.addEventListener('focus', onFocus)

    const channel = client
      ? client
          .channel('wedding-music-sync')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'music_tracks' },
            () => void syncFromCloud(false)
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'music_pads' },
            () => void syncFromCloud(false)
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'music_settings' },
            () => void syncFromCloud(false)
          )
          .subscribe()
      : null

    return () => {
      window.removeEventListener('focus', onFocus)
      if (client && channel) {
        void client.removeChannel(channel)
      }
    }
  }, [cloudStatus, syncFromCloud])

  // ---------- Idle cursor/UI fade after 3s ----------
  useEffect(() => {
    let idleTimer: number | null = null
    const wake = () => {
      setIsIdle(false)
      if (idleTimer) window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => {
        if (
          audioRef.current &&
          !audioRef.current.paused &&
          !editorOpenRef.current &&
          !cloudModalOpenRef.current &&
          !padEditorOpenRef.current
        ) {
          setIsIdle(true)
        }
      }, 3000)
    }
    const events: (keyof DocumentEventMap)[] = ['mousemove', 'mousedown', 'touchstart', 'keydown']
    events.forEach((ev) => document.addEventListener(ev, wake, { passive: true }))
    if (isPlaying) wake()
    return () => {
      if (idleTimer) window.clearTimeout(idleTimer)
      events.forEach((ev) => document.removeEventListener(ev, wake))
    }
  }, [isPlaying])

  // ---------- Drag & drop audio files ----------
  useEffect(() => {
    let dragDepth = 0
    const isExternalFileDrag = (e: DragEvent) =>
      Boolean(e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files'))
    const onEnter = (e: DragEvent) => {
      if (!isExternalFileDrag(e)) return
      e.preventDefault()
      dragDepth++
      setIsDragging(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!isExternalFileDrag(e)) return
      if (--dragDepth <= 0) {
        dragDepth = 0
        setIsDragging(false)
      }
    }
    const onOver = (e: DragEvent) => {
      if (!isExternalFileDrag(e)) return
      e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!isExternalFileDrag(e)) return
      e.preventDefault()
      dragDepth = 0
      setIsDragging(false)
      if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles])

  // ---------- Keyboard shortcuts ----------
  const toggleRepeat = useCallback(() => {
    setRepeatOne((prev) => {
      const next = !prev
      toast(next ? 'Lặp lại bài này' : 'Lặp lại cả danh sách')
      return next
    })
  }, [toast])

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev
      toast(next ? 'Phát ngẫu nhiên' : 'Phát theo thứ tự')
      return next
    })
  }, [toast])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const padKeyOf = (key: string): [number, number] | null => {
      for (let t = 0; t < PAD_KEYS.length; t++) {
        const i = PAD_KEYS[t].indexOf(key)
        if (i >= 0 && i < PAD_TABS[t].pads.length) return [t, i]
      }
      return null
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (cloudModalOpenRef.current) {
        if (e.key === 'Escape') setCloudModalOpen(false)
        return
      }
      if (padEditorOpenRef.current) {
        if (e.key === 'Escape') closePadEditor()
        return
      }
      if (editorOpenRef.current) {
        if (e.key === 'Escape') closeEditorModal()
        return
      }
      const target = e.target as HTMLInputElement | null
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          (target.tagName === 'INPUT' && target.type !== 'checkbox' && target.type !== 'range'))
      ) {
        return
      }
      const k = e.key.toLowerCase()
      if (syncRef.current && (k === 'enter' || k === 'arrowdown')) {
        e.preventDefault()
        markSync()
        return
      }
      if (syncRef.current && k === 'backspace') {
        e.preventDefault()
        undoSync()
        return
      }
      if (k === ' ' || k === 'k') {
        e.preventDefault()
        togglePlay()
      } else if (k === 'arrowright') {
        nextTrack()
      } else if (k === 'arrowleft') {
        prevTrack()
      } else if (k === 'f') {
        toggleFullscreen()
      } else if (e.key === 'Escape') {
        if (syncRef.current) endSync(true)
        else stopAllPads()
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && padKeyOf(k)) {
        e.preventDefault()
        const hit = padKeyOf(k)!
        togglePad(hit[0], hit[1])
      } else if (k === 'r') {
        toggleRepeat()
      } else if (k === 's') {
        toggleShuffle()
      } else if (k === 'l') {
        toggleLyrics()
      } else if (k === 't' && !syncRef.current) {
        startSync()
      } else if (k === '[') {
        nudgeLyrics(-0.2)
      } else if (k === ']') {
        nudgeLyrics(0.2)
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [
    closeEditorModal,
    closePadEditor,
    endSync,
    markSync,
    nextTrack,
    nudgeLyrics,
    prevTrack,
    startSync,
    stopAllPads,
    toggleFullscreen,
    toggleLyrics,
    togglePad,
    togglePlay,
    toggleRepeat,
    toggleShuffle,
    undoSync,
  ])

  const currentTrack = tracks[safeIdx] || BUILTIN_TRACKS[0]
  const totalPadCount = useMemo(
    () => PAD_TABS.reduce((acc, tb) => acc + tb.pads.length, 0),
    []
  )
  const syncedPadCount = Object.keys(cloudPads).length
  const hasDefaultChanges =
    deletedIds.length > 0 ||
    trackOrder.length > 0 ||
    Object.keys(overrideMap).length > 0 ||
    cloudTracks.some((r) => defaultTrackIds.has(r.id))
  const pendingLocalCount =
    customTrackRecs.filter((r) => !cloudTracks.some((c) => c.id === r.id)).length +
    Object.keys(overrideMap).filter((id) => !cloudTracks.some((c) => c.id === id)).length +
    Object.keys(customPadUrls).filter((id) => !cloudPads[id]).length
  const statusLabel = needTap
    ? '🔊 Chạm để bật nhạc'
    : pausedByPad
      ? '⏸ Tạm dừng nhạc nền · Pad đang phát'
      : !isPlaying
        ? started
          ? 'Tạm dừng'
          : 'Sẵn sàng'
        : 'Đang phát'

  const progressPct = duration > 0 ? Math.min(100, (curTime / duration) * 100) : 0

  const rootClassName = [
    'mp-root',
    IS_MOBILE ? 'mp-mobile' : '',
    isPlaying ? 'mp-playing' : '',
    needTap ? 'mp-need-tap' : '',
    pausedByPad ? 'mp-ducked' : '',
    isIdle ? 'mp-idle' : '',
    syncing ? 'mp-syncing' : '',
    !lyLines ? 'mp-no-lyrics' : '',
    lyricsOff ? 'mp-lyrics-off' : '',
    isDragging ? 'mp-dragging' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const handleBarSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current
    if (!audio || !audio.duration) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    audio.currentTime = ratio * audio.duration
  }

  const handleLyricsClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (syncRef.current) {
      markSync()
      return
    }
    const target = (e.target as HTMLElement).closest('.mp-ly') as HTMLElement | null
    const lines = lyRef.current.lines
    const audio = audioRef.current
    if (!target || !lines || !audio) return
    const i = Number(target.getAttribute('data-i'))
    if (Number.isNaN(i) || !lines[i]) return
    audio.currentTime = Math.max(0, lines[i].t + lyRef.current.offset - LEAD_SEC + 0.05)
    if (audio.paused) play()
  }

  return (
    <div ref={rootRef} className={rootClassName}>
      {/* Nền ảnh cưới mờ chuyển dần */}
      <div className="mp-bg" aria-hidden="true">
        <div
          className={`mp-bg-layer${bgFront === 0 ? ' on' : ''}`}
          style={bgLayers[0] ? { backgroundImage: `url('${bgLayers[0]}')` } : undefined}
        />
        <div
          className={`mp-bg-layer${bgFront === 1 ? ' on' : ''}`}
          style={bgLayers[1] ? { backgroundImage: `url('${bgLayers[1]}')` } : undefined}
        />
      </div>

      {/* Sân khấu chính: đĩa than + thông tin bài hát */}
      <main className="mp-stage">
        <div className="mp-disc-wrap">
          <div ref={glowRef} className="mp-glow" />
          <div className="mp-vinyl">
            <div className="mp-label">
              <img
                src={coverSrc}
                alt={COUPLE_DISPLAY}
                style={{ opacity: coverVisible ? 1 : 0 }}
              />
            </div>
            <div className="mp-hole" />
          </div>
          <div className="mp-arm" aria-hidden="true">
            <div className="mp-arm-rod" />
            <div className="mp-arm-pivot" />
            <div className="mp-arm-head" />
          </div>
        </div>

        <section className="mp-info">
          <div className="mp-eyebrow">
            <span className="mp-bars">
              <i />
              <i />
              <i />
            </span>
            <span>{statusLabel}</span>
          </div>

          <h1 className="mp-title">{currentTrack.title}</h1>

          <div className="mp-credit">
            {currentTrack.credit ? (
              <span dangerouslySetInnerHTML={{ __html: currentTrack.credit }} />
            ) : currentTrack.artist ? (
              <>
                Trình bày: <b>{currentTrack.artist}</b>
              </>
            ) : null}
          </div>

          {currentTrack.dedication ? (
            <div className="mp-dedication">{currentTrack.dedication}</div>
          ) : null}

          <div className={`mp-caption${captionOut ? ' out' : ''}`}>{captionText}</div>

          <div className="mp-lyrics">
            <div className="mp-ly-head">
              <span>Lời bài hát</span>
              <button
                type="button"
                title="Bấm theo nhạc để canh giờ từng câu (T)"
                onClick={startSync}
              >
                ⏱ Canh lời
              </button>
            </div>
            <div
              ref={lyBoxRef}
              className="mp-ly-box"
              title="Bấm vào câu để nhảy tới đoạn đó"
              onClick={handleLyricsClick}
            >
              <div ref={lyTrackRef} className="mp-ly-track">
                {(lyLines || []).map((l, i) => (
                  <div
                    key={`${currentTrack.id}-${i}`}
                    className={`mp-ly${l.text ? '' : ' gap'}`}
                    data-i={i}
                  >
                    <span>{l.text || '♪ ♪ ♪'}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mp-ly-sync">
              <span>
                Chạm khung lời hoặc Enter đúng lúc câu <b>▶</b> bắt đầu
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  undoSync()
                }}
              >
                ↶ Lùi 1 câu
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  endSync(true)
                }}
              >
                ✓ Xong
              </button>
            </div>
          </div>

          <div className="mp-progress">
            <div className="mp-bar" onClick={handleBarSeek}>
              <div className="mp-bar-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="mp-times">
              <span>{fmtTime(curTime)}</span>
              <span>{fmtTime(duration)}</span>
            </div>
          </div>

          <div className="mp-controls">
            <button
              type="button"
              className="mp-ctl"
              title="Bài trước (←)"
              aria-label="Bài trước"
              onClick={prevTrack}
            >
              <svg viewBox="0 0 24 24">
                <path d="M6 5h2v14H6zM20 5v14L9 12z" />
              </svg>
            </button>

            <button
              type="button"
              className="mp-ctl big"
              title="Phát / Dừng (Space)"
              aria-label="Phát hoặc dừng"
              onClick={togglePlay}
            >
              <svg viewBox="0 0 24 24">
                {isPlaying ? (
                  <path d="M6 4h4v16H6zm8 0h4v16h-4z" />
                ) : (
                  <path d="M7 4v16l13-8z" />
                )}
              </svg>
            </button>

            <button
              type="button"
              className="mp-ctl"
              title="Bài tiếp (→)"
              aria-label="Bài tiếp"
              onClick={nextTrack}
            >
              <svg viewBox="0 0 24 24">
                <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
              </svg>
            </button>

            <button
              type="button"
              className={`mp-ctl${shuffle ? ' on' : ''}`}
              title="Phát ngẫu nhiên (S)"
              aria-label="Phát ngẫu nhiên"
              onClick={toggleShuffle}
            >
              <svg viewBox="0 0 24 24">
                <path d="M14 4h6v6l-2.3-2.3-4.2 4.2-1.4-1.4 4.2-4.2zM4 5.4 5.4 4 20 18.6 18.6 20zM20 14v6h-6l2.3-2.3-3.1-3.1 1.4-1.4 3.1 3.1z" />
              </svg>
            </button>

            <button
              type="button"
              className={`mp-ctl${repeatOne ? ' on' : ''}`}
              title="Bật: lặp lại 1 bài · Tắt: phát hết danh sách rồi tự quay lại bài đầu (R)"
              aria-label="Lặp lại"
              onClick={toggleRepeat}
            >
              <svg viewBox="0 0 24 24">
                <path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z" />
              </svg>
            </button>

            <button
              type="button"
              className={`mp-ctl${!lyricsOff ? ' on' : ''}`}
              title="Hiện / ẩn lời bài hát (L)"
              aria-label="Hiện hoặc ẩn lời bài hát"
              onClick={toggleLyrics}
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4zm13-1 5 3-5 3z" />
              </svg>
            </button>

            <button
              type="button"
              className="mp-ctl"
              title="Toàn màn hình (F)"
              aria-label="Toàn màn hình"
              onClick={toggleFullscreen}
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z" />
              </svg>
            </button>
          </div>
        </section>
      </main>

      {/* Bảng pad nhạc nghi lễ */}
      <section className="mp-pads" aria-label="Pad nhạc nghi lễ">
        <div className="mp-pads-head">
          <span className="mp-lbl">🎛️ Pad nghi lễ</span>
          <span className="mp-sp" />
          <label title="Khi có pad đang phát, nhạc nền tự tạm dừng và phát tiếp khi pad dừng">
            <input
              type="checkbox"
              checked={autoPauseOnPad}
              onChange={(e) => {
                const checked = e.target.checked
                setAutoPauseOnPad(checked)
                if (!checked && pausedByPadRef.current) {
                  resumeFromPad()
                } else if (checked && padsPlaying()) {
                  pauseForPad()
                }
              }}
            />
            Tự tạm dừng nhạc nền
          </label>
          <button
            type="button"
            className={`mp-pbtn${padEditMode ? ' on' : ''}`}
            title="Bật/tắt chế độ sửa tên, file nhạc và lặp lại cho từng Pad nghi lễ"
            onClick={() => setPadEditMode((prev) => !prev)}
          >
            {padEditMode ? '✓ Xong sửa' : '✎ Sửa pad'}
          </button>
          <button
            type="button"
            className="mp-pbtn stop"
            title="Dừng mọi pad, nhạc nền tiếp tục phát (Esc)"
            onClick={() => stopAllPads(false)}
          >
            ■ Dừng pad
          </button>
        </div>

        <div className="mp-pad-grid">
          {PAD_TABS.map((tb, tIdx) => {
            const cols = Math.ceil(tb.pads.length / 3)
            const palette = GROUP_COLORS[tIdx]
            return (
              <div
                key={tb.name}
                className="mp-pgroup"
                style={
                  {
                    flex: `${cols} 1 0`,
                    '--cols': cols,
                    '--gc': palette.label,
                  } as React.CSSProperties
                }
              >
                <h4>{tb.name}</h4>
                <div className="mp-pgroup-cells">
                  {tb.pads.map((def, pIdx) => {
                    const id = `${tIdx}-${pIdx}`
                    const colors = palette.pads[pIdx % 2]
                    const keyLabel = (PAD_KEYS[tIdx]?.[pIdx] || '').toUpperCase()
                    const isPadPlaying = Boolean(playingPadIds[id])
                    const cloudRow = cloudPads[id]
                    const locMeta = localPadMeta[id]
                    const displayName = cloudRow?.name || locMeta?.name || def.name
                    const isLoop =
                      cloudPadMeta[id]?.loop ?? locMeta?.loop ?? Boolean(def.loop)
                    const hasCustom = Boolean(cloudRow || customPadUrls[id] || locMeta)
                    const mode = def.mode || 'music'
                    const badge = padEditMode
                      ? '✎'
                      : mode === 'sfx'
                        ? '✨'
                        : isLoop
                          ? '🔁'
                          : cloudRow
                            ? '☁️'
                            : hasCustom
                              ? '🎵'
                              : ''
                    const pct = padProgress[id] || 0

                    return (
                      <button
                        key={id}
                        type="button"
                        className={`mp-pad${isPadPlaying ? ' playing' : ''}${
                          padEditMode ? ' editing' : ''
                        }`}
                        style={
                          {
                            '--c1': colors[0],
                            '--c2': colors[1],
                          } as React.CSSProperties
                        }
                        title={
                          padEditMode
                            ? `Bấm để sửa pad “${displayName}”`
                            : `${tb.name} · ${displayName}${
                                keyLabel ? ` · phím ${keyLabel}` : ''
                              } · Chuột phải để sửa`
                        }
                        onClick={() => {
                          if (padEditMode) openPadEditor(tIdx, pIdx)
                          else togglePad(tIdx, pIdx)
                        }}
                        onContextMenu={(e) => handlePadContextMenu(e, tIdx, pIdx)}
                      >
                        <span className="mp-k">
                          <span>{keyLabel}</span>
                          <i>{badge}</i>
                        </span>
                        <span className="mp-n">{displayName}</span>
                        <span className="mp-pbar" style={{ width: `${pct}%` }} />
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Footer trên màn dọc / điện thoại */}
      <div className="mp-footer">
        <span className="mp-names">{COUPLE_DISPLAY}</span>
        {WEDDING_DATE_DISPLAY}
      </div>

      {/* Danh sách phát nổi bên phải */}
      <aside className="mp-drawer" aria-label="Danh sách nhạc">
        <header className="mp-drawer-header">
          <div className="mp-drawer-top">
            <h2>Danh sách nhạc</h2>
            <Link to="/" className="mp-home-link" title="Quay về thiệp cưới">
              ← Thiệp
            </Link>
          </div>
          <div className="mp-header-btns">
            <button
              type="button"
              className={`mp-cloud-pill ${cloudStatus === 'ready' ? 'ok' : 'warn'}`}
              title={
                cloudStatus === 'ready'
                  ? 'Đang đồng bộ online qua Supabase Cloud'
                  : 'Bấm để bật đồng bộ online giữa nhiều máy'
              }
              onClick={() => setCloudModalOpen(true)}
            >
              {cloudStatus === 'ready'
                ? '☁️ Cloud'
                : cloudStatus === 'loading'
                  ? '☁️…'
                  : '☁️ Bật Cloud'}
            </button>
            <button
              type="button"
              className={`mp-sort-pill${sortMode ? ' on' : ''}`}
              title="Bật/tắt chế độ sắp xếp thứ tự bài hát (kéo thả hoặc bấm ↑ ↓)"
              onClick={() => setSortMode((prev) => !prev)}
            >
              {sortMode ? '✓ Xong' : '⇅ Sắp xếp'}
            </button>
          </div>
        </header>

        <div className="mp-list">
          {(['main', 'web', 'local', 'temp'] as TrackGroupKey[]).map((key) => {
            if (key === 'local' && !localDirName) return null
            if (key === 'temp' && !groups.temp.length) return null
            const items = groups[key]
            const label = key === 'local' && localDirName ? `💻 ${localDirName}` : GROUP_INFO[key].name

            return (
              <div key={key}>
                <div className="mp-group">
                  <span className="mp-gname">
                    {label} ({items.length})
                  </span>
                  <span className="mp-gacts">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetIdx = tracks.indexOf(items[0])
                          if (targetIdx >= 0) loadTrack(targetIdx, true)
                        }}
                      >
                        ▶ Phát nhóm
                      </button>
                    )}
                    {key === 'web' && (
                      <button
                        type="button"
                        title="Quét lại nhạc tiệc"
                        onClick={() => loadWebFolder(true)}
                      >
                        ↻
                      </button>
                    )}
                    {key === 'local' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (needPermission) askLocalPermission()
                            else scanLocal(true)
                          }}
                        >
                          ↻ Quét lại
                        </button>
                        <button type="button" title="Bỏ thư mục" onClick={forgetLocal}>
                          ✕
                        </button>
                      </>
                    )}
                    {key === 'temp' && (
                      <button type="button" onClick={clearTemp}>
                        Xoá hết
                      </button>
                    )}
                  </span>
                </div>

                {!items.length ? (
                  <div className="mp-empty">
                    {key === 'local'
                      ? needPermission
                        ? 'Bấm “↻ Quét lại” để cho phép trình duyệt đọc thư mục.'
                        : 'Thư mục chưa có file nhạc.'
                      : GROUP_INFO[key].empty}
                  </div>
                ) : (
                  items.map((t, itemIdx) => {
                    const flatIdx = tracks.indexOf(t)
                    const isCur = flatIdx === safeIdx
                    const canModify = t.group !== 'local'
                    const sortableGroup =
                      key === 'main' || key === 'web' || key === 'temp' ? key : null
                    const isDraggingThis = draggingTrackId === t.id
                    const isDragOverThis =
                      dragOverTrackId === t.id &&
                      draggingTrackId !== t.id &&
                      draggingGroupRef.current === key

                    return (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        draggable={Boolean(sortableGroup)}
                        className={`mp-item${isCur ? ' cur' : ''}${
                          sortMode && sortableGroup ? ' sorting' : ''
                        }${isDraggingThis ? ' dragging' : ''}${
                          isDragOverThis ? ' drag-over' : ''
                        }`}
                        onDragStart={(e) => {
                          if (!sortableGroup) return
                          draggingGroupRef.current = sortableGroup
                          setDraggingTrackId(t.id)
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', t.id)
                        }}
                        onDragOver={(e) => {
                          if (!sortableGroup || draggingGroupRef.current !== sortableGroup) return
                          e.preventDefault()
                          e.dataTransfer.dropEffect = 'move'
                          if (dragOverTrackId !== t.id) setDragOverTrackId(t.id)
                        }}
                        onDragLeave={() => {
                          if (dragOverTrackId === t.id) setDragOverTrackId(null)
                        }}
                        onDrop={(e) => {
                          if (!sortableGroup || draggingGroupRef.current !== sortableGroup) return
                          e.preventDefault()
                          e.stopPropagation()
                          const fromId = draggingTrackId || e.dataTransfer.getData('text/plain')
                          if (fromId) reorderTrackInGroup(sortableGroup, fromId, t.id)
                          setDraggingTrackId(null)
                          setDragOverTrackId(null)
                          draggingGroupRef.current = null
                        }}
                        onDragEnd={() => {
                          setDraggingTrackId(null)
                          setDragOverTrackId(null)
                          draggingGroupRef.current = null
                        }}
                        onClick={() => {
                          if (sortMode) return
                          if (padsPlaying()) stopAllPads(true)
                          loadTrack(flatIdx, true)
                        }}
                        onKeyDown={(e) => {
                          if (sortMode) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            if (padsPlaying()) stopAllPads(true)
                            loadTrack(flatIdx, true)
                          }
                        }}
                      >
                        {sortMode && sortableGroup ? (
                          <span className="mp-drag-grip" title="Kéo thả để đổi vị trí">
                            ⋮⋮
                          </span>
                        ) : (
                          <span className="mp-num">
                            {isCur && isPlaying ? '♪' : flatIdx + 1}
                          </span>
                        )}
                        <img
                          className="mp-thumb"
                          src={t.cover || HERO_COVER}
                          alt=""
                          width={32}
                          height={32}
                          loading="lazy"
                          decoding="async"
                        />
                        <span className="mp-meta">
                          <div className="mp-t">{t.title}</div>
                          <div className="mp-a">{t.artist || ''}</div>
                        </span>
                        {canModify &&
                          (sortMode && sortableGroup ? (
                            <span className="mp-item-acts always">
                              <button
                                type="button"
                                className="mp-act-btn move"
                                title="Đưa lên trên"
                                aria-label={`Đưa ${t.title} lên trên`}
                                disabled={itemIdx === 0}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  moveTrackByOffset(sortableGroup, t.id, -1)
                                }}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="mp-act-btn move"
                                title="Đưa xuống dưới"
                                aria-label={`Đưa ${t.title} xuống dưới`}
                                disabled={itemIdx === items.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  moveTrackByOffset(sortableGroup, t.id, 1)
                                }}
                              >
                                ↓
                              </button>
                            </span>
                          ) : (
                            <span className="mp-item-acts">
                              <button
                                type="button"
                                className="mp-act-btn edit"
                                title="Sửa thông tin bài hát"
                                aria-label={`Sửa ${t.title}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  openEditModal(t)
                                }}
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                className="mp-act-btn del"
                                title="Xoá khỏi danh sách"
                                aria-label={`Xoá ${t.title}`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  deleteTrack(t)
                                }}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                      </div>
                    )
                  })
                )}
              </div>
            )
          })}
        </div>

        <footer className="mp-drawer-footer">
          <button
            type="button"
            className="mp-add"
            title="Thêm bài hát mới (từ file trên máy hoặc link URL)"
            onClick={() => openAddModal('main')}
          >
            + Thêm bài hát
          </button>
          <div className="mp-footer-row">
            <label className="mp-add alt" title="Chọn nhanh nhiều file nhạc từ máy">
              + Nhiều file
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) addFiles(e.target.files, 'temp')
                  e.target.value = ''
                }}
              />
            </label>
            {CAN_PICK_DIR && (
              <button
                type="button"
                className="mp-add alt"
                title="Chọn thư mục nhạc trên máy"
                onClick={pickLocalDir}
              >
                📁 Thư mục
              </button>
            )}
          </div>
          {hasDefaultChanges && (
            <button
              type="button"
              className="mp-restore-btn"
              title="Khôi phục lại các bài hát mặc định đã xoá hoặc chỉnh sửa"
              onClick={restoreDefaults}
            >
              ↺ Khôi phục danh sách mặc định
            </button>
          )}
          <p className="mp-hint">
            {cloudStatus === 'ready'
              ? 'Đang bật đồng bộ Cloud: thêm / sửa / xoá tự cập nhật trên mọi máy.'
              : 'Đang lưu cục bộ trên máy này. Bấm “☁️ Bật Cloud” ở trên để đồng bộ mọi máy.'}
          </p>
        </footer>
      </aside>

      {cloudModalOpen && (
        <div
          className="mp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Đồng bộ nhạc Cloud Supabase"
          onClick={() => setCloudModalOpen(false)}
        >
          <div className="mp-modal mp-cloud-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-head">
              <h3>☁️ Đồng bộ nhạc online (Supabase)</h3>
              <button
                type="button"
                className="mp-modal-close"
                aria-label="Đóng"
                onClick={() => setCloudModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="mp-modal-body">
              {cloudStatus === 'ready' ? (
                <>
                  <div className="mp-cloud-status ok">
                    <strong>Đã kết nối & tự chủ 100% trên Supabase!</strong>
                    <span>
                      Đang đồng bộ {cloudTracks.length} bài hát và {Object.keys(cloudPads).length}{' '}
                      pad trên Cloud (file MP3/M4A upload lên kho <code>wedding-music</code>).
                    </span>
                  </div>

                  {pendingLocalCount > 0 && (
                    <div className="mp-cloud-migrate">
                      <span>
                        Phát hiện <b>{pendingLocalCount}</b> mục đã lưu cục bộ trên máy này chưa
                        đưa lên Cloud.
                      </span>
                      <button
                        type="button"
                        className="mp-btn-save"
                        disabled={cloudBusy}
                        onClick={() => void pushLocalDataToCloud()}
                      >
                        {cloudBusy ? 'Đang tải lên…' : `⬆ Đẩy ${pendingLocalCount} mục lên Cloud`}
                      </button>
                    </div>
                  )}

                  <div className="mp-cloud-actions">
                    <button
                      type="button"
                      className="mp-btn-save"
                      disabled={cloudBusy}
                      onClick={() => void syncAllPadsToCloud()}
                    >
                      {cloudBusy
                        ? 'Đang đồng bộ…'
                        : syncedPadCount < totalPadCount
                          ? `🎛️ Lưu đủ ${totalPadCount} Pad lên Supabase`
                          : `🎛️ Cập nhật lại ${totalPadCount} Pad lên Supabase`}
                    </button>
                    <button
                      type="button"
                      className="mp-btn-cancel"
                      disabled={cloudBusy}
                      onClick={() => void syncFromCloud(true)}
                    >
                      ↻ Đồng bộ lại ngay
                    </button>
                  </div>

                  <p className="mp-cloud-note">
                    Mẹo: Mỗi khi bạn bấm <b>+ Thêm bài hát</b>, <b>+ Nhiều file</b>, kéo thả file
                    nhạc, sửa/xoá bài, hoặc <b>chuột phải vào Pad nghi lễ</b> để gán file nhạc — tất
                    cả sẽ tự tải lên Supabase Storage và đồng bộ sang mọi máy khác (laptop, điện
                    thoại, màn LED).
                  </p>
                </>
              ) : (
                <>
                  <div className="mp-cloud-status warn">
                    <strong>Chưa khởi tạo bảng & kho nhạc trên Supabase</strong>
                    <span>
                      {cloudError
                        ? `Chi tiết: ${cloudError}`
                        : 'Chạy đoạn SQL bên dưới 1 lần duy nhất trong Supabase SQL Editor để kích hoạt.'}
                    </span>
                  </div>

                  <div className="mp-field">
                    <div className="mp-field-row">
                      <span>SQL tạo bảng & bucket wedding-music (chạy 1 lần)</span>
                      <button
                        type="button"
                        className="mp-mini-btn"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(MUSIC_SUPABASE_SQL_SCHEMA)
                            .then(() => {
                              setCloudSqlCopied(true)
                              window.setTimeout(() => setCloudSqlCopied(false), 2000)
                            })
                            .catch(() => {})
                        }}
                      >
                        {cloudSqlCopied ? '✓ Đã sao chép' : '📋 Sao chép SQL'}
                      </button>
                    </div>
                    <textarea
                      rows={9}
                      readOnly
                      value={MUSIC_SUPABASE_SQL_SCHEMA}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  </div>

                  <p className="mp-cloud-note">
                    1. Mở trang quản trị Supabase → mục <b>SQL Editor</b> → dán đoạn SQL trên và bấm{' '}
                    <b>Run</b>.<br />
                    2. Quay lại đây bấm <b>Kiểm tra & Kích hoạt Cloud</b>.
                  </p>
                </>
              )}
            </div>

            <div className="mp-modal-foot">
              <button
                type="button"
                className="mp-btn-cancel"
                onClick={() => setCloudModalOpen(false)}
              >
                Đóng
              </button>
              {cloudStatus !== 'ready' && (
                <button
                  type="button"
                  className="mp-btn-save"
                  disabled={cloudBusy}
                  onClick={() => void syncFromCloud(true)}
                >
                  ✓ Kiểm tra & Kích hoạt Cloud
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {editorOpen && (
        <div
          className="mp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingTrack ? 'Sửa bài hát' : 'Thêm bài hát mới'}
          onClick={closeEditorModal}
        >
          <form
            className="mp-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveTrackModal}
          >
            <div className="mp-modal-head">
              <h3>{editingTrack ? 'Sửa bài hát' : 'Thêm bài hát mới'}</h3>
              <button
                type="button"
                className="mp-modal-close"
                aria-label="Đóng"
                onClick={closeEditorModal}
              >
                ✕
              </button>
            </div>

            <div className="mp-modal-body">
              <div className="mp-field">
                <span>Nguồn nhạc</span>
                <div className="mp-seg">
                  <button
                    type="button"
                    className={formSourceType === 'file' ? 'on' : ''}
                    onClick={() => {
                      setFormSourceType('file')
                      setFormError('')
                    }}
                  >
                    📂 File từ máy
                  </button>
                  <button
                    type="button"
                    className={formSourceType === 'url' ? 'on' : ''}
                    onClick={() => {
                      setFormSourceType('url')
                      setFormError('')
                    }}
                  >
                    🔗 Dán link nhạc
                  </button>
                </div>
              </div>

              {formSourceType === 'file' ? (
                <div className="mp-field">
                  <label className="mp-file-pick">
                    <span>
                      {formFile
                        ? `🎵 ${formFile.name}`
                        : editingTrack
                          ? `Chọn file mới để thay thế (để trống nếu giữ nguyên${
                              editingTrack.fileName ? `: ${editingTrack.fileName}` : ''
                            })`
                          : 'Chọn file nhạc (.mp3, .m4a, .wav…)'}
                    </span>
                    <input type="file" accept="audio/*" hidden onChange={handleEditorFilePick} />
                  </label>
                </div>
              ) : (
                <label className="mp-field">
                  <span>Đường dẫn file nhạc (URL)</span>
                  <input
                    type="url"
                    placeholder="https://.../bai-hat.mp3"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                  />
                </label>
              )}

              <label className="mp-field">
                <span>Tên bài hát *</span>
                <input
                  type="text"
                  placeholder="VD: Lễ Đường"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  required
                />
              </label>

              <div className="mp-field-grid">
                <label className="mp-field">
                  <span>Ca sĩ / Trình bày</span>
                  <input
                    type="text"
                    placeholder="VD: Kai Đinh"
                    value={formArtist}
                    onChange={(e) => setFormArtist(e.target.value)}
                  />
                </label>

                <label className="mp-field">
                  <span>Nhóm danh sách</span>
                  <select
                    value={formGroup}
                    onChange={(e) =>
                      setFormGroup(e.target.value as 'main' | 'web' | 'temp')
                    }
                  >
                    <option value="main">💍 Bài hát cưới</option>
                    <option value="web">🎉 Nhạc tiệc</option>
                    {(!editingTrack || editingTrack.custom) && (
                      <option value="temp">⏳ Nhạc thêm tạm</option>
                    )}
                  </select>
                </label>
              </div>

              <label className="mp-field">
                <span>Lời đề tặng (tuỳ chọn)</span>
                <input
                  type="text"
                  placeholder="VD: Dành riêng cho ngày chung đôi..."
                  value={formDedication}
                  onChange={(e) => setFormDedication(e.target.value)}
                />
              </label>

              <div className="mp-field">
                <div className="mp-field-row">
                  <span>Lời bài hát định dạng .lrc (tuỳ chọn)</span>
                  <label className="mp-mini-btn">
                    📄 Nạp file .lrc
                    <input
                      type="file"
                      accept=".lrc,.txt,text/plain"
                      hidden
                      onChange={handleEditorLrcFilePick}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  placeholder="[00:12.00]Câu hát đầu tiên..."
                  value={formLrc}
                  onChange={(e) => setFormLrc(e.target.value)}
                />
              </div>

              {formError && <div className="mp-form-error">{formError}</div>}
            </div>

            <div className="mp-modal-foot">
              <button type="button" className="mp-btn-cancel" onClick={closeEditorModal}>
                Huỷ
              </button>
              <button type="submit" className="mp-btn-save" disabled={formSaving}>
                {formSaving
                  ? 'Đang tải lên Cloud…'
                  : editingTrack
                    ? 'Lưu thay đổi'
                    : 'Thêm vào danh sách'}
              </button>
            </div>
          </form>
        </div>
      )}

      {padEditorTarget && (
        <div
          className="mp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Sửa Pad nghi lễ"
          onClick={closePadEditor}
        >
          <form className="mp-modal" onClick={(e) => e.stopPropagation()} onSubmit={savePadModal}>
            <div className="mp-modal-head">
              <h3>🎛️ Sửa Pad nghi lễ</h3>
              <button
                type="button"
                className="mp-modal-close"
                aria-label="Đóng"
                onClick={closePadEditor}
              >
                ✕
              </button>
            </div>

            <div className="mp-modal-body">
              <label className="mp-field">
                <span>Tên hiển thị trên nút pad *</span>
                <input
                  type="text"
                  placeholder="VD: Cô dâu chú rể lên sân khấu"
                  value={padFormName}
                  onChange={(e) => setPadFormName(e.target.value)}
                  required
                />
              </label>

              <div className="mp-field">
                <span>Nguồn nhạc của pad</span>
                <div className="mp-seg">
                  <button
                    type="button"
                    className={padFormSourceType === 'file' ? 'on' : ''}
                    onClick={() => {
                      setPadFormSourceType('file')
                      setPadFormError('')
                    }}
                  >
                    📂 Tải file từ máy
                  </button>
                  <button
                    type="button"
                    className={padFormSourceType === 'url' ? 'on' : ''}
                    onClick={() => {
                      setPadFormSourceType('url')
                      setPadFormError('')
                    }}
                  >
                    🔗 Dán link nhạc
                  </button>
                </div>
              </div>

              {padFormSourceType === 'file' ? (
                <div className="mp-field">
                  <label className="mp-file-pick">
                    <span>
                      {padFormFile
                        ? `🎵 ${padFormFile.name}`
                        : `Chọn file nhạc mới (.mp3, .m4a, .wav…) — để trống nếu giữ nhạc hiện tại${
                            cloudPads[padEditorTarget.id]?.file_name
                              ? ` (${cloudPads[padEditorTarget.id].file_name})`
                              : ''
                          }`}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null
                        e.target.value = ''
                        if (f) {
                          setPadFormFile(f)
                          setPadFormError('')
                        }
                      }}
                    />
                  </label>
                </div>
              ) : (
                <label className="mp-field">
                  <span>Đường dẫn file nhạc (URL)</span>
                  <input
                    type="url"
                    placeholder="https://.../nhac-nghi-le.m4a"
                    value={padFormUrl}
                    onChange={(e) => setPadFormUrl(e.target.value)}
                  />
                </label>
              )}

              <label className="mp-pad-loop-check">
                <input
                  type="checkbox"
                  checked={padFormLoop}
                  onChange={(e) => setPadFormLoop(e.target.checked)}
                />
                <span>🔁 Lặp lại liên tục cho đến khi bấm dừng</span>
              </label>

              {padFormError && <div className="mp-form-error">{padFormError}</div>}
            </div>

            <div className="mp-modal-foot mp-modal-foot-split">
              <button
                type="button"
                className="mp-btn-cancel"
                disabled={padFormSaving}
                onClick={() => void resetPadToDefault()}
              >
                ↺ Về mặc định
              </button>
              <div className="mp-modal-foot-right">
                <button
                  type="button"
                  className="mp-btn-cancel"
                  disabled={padFormSaving}
                  onClick={closePadEditor}
                >
                  Huỷ
                </button>
                <button type="submit" className="mp-btn-save" disabled={padFormSaving}>
                  {padFormSaving
                    ? 'Đang lưu…'
                    : cloudStatus === 'ready'
                      ? '☁️ Lưu lên Cloud'
                      : 'Lưu thay đổi'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <input
        ref={padFileInputRef}
        type="file"
        accept="audio/*"
        hidden
        onChange={handlePadFileChange}
      />

      <div className="mp-drop">Thả file nhạc vào đây 🎵</div>
      <div className={`mp-toast${toastShow ? ' show' : ''}`}>{toastMsg}</div>

      <audio ref={audioRef} preload={IS_MOBILE ? 'metadata' : 'auto'} crossOrigin="anonymous" />
    </div>
  )
}
