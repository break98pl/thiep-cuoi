import type { SynthSfxKind, TrackGroupKey } from './musicConfig'

export interface StoredTempTrack {
  id: string
  name: string
  blob: Blob
  added: number
}

export interface StoredCustomTrack {
  id: string
  title: string
  artist: string
  group: Exclude<TrackGroupKey, 'local'>
  dedication?: string
  lrc?: string
  url?: string
  blob?: Blob
  fileName?: string
  added: number
}

export interface StoredTrackOverride {
  id: string
  title: string
  artist: string
  group: 'main' | 'web'
  dedication?: string
  lrc?: string
  url?: string
  blob?: Blob
  fileName?: string
}

export interface StoredPadAudio {
  id: string
  name: string
  blob: Blob
}

export type MusicStoreName = 'tracks' | 'handles' | 'pads' | 'customTracks' | 'trackOverrides'

const DB_NAME = 'musicplay-thiep-cuoi'
const DB_VERSION = 2
const DELETED_IDS_KEY = 'musicplay-deleted-tracks'
const TRACK_ORDER_KEY = 'musicplay-track-order'
const PAD_META_KEY = 'musicplay-pad-meta'

export interface LocalPadMeta {
  name?: string
  url?: string
  loop?: boolean
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('tracks')) {
        db.createObjectStore('tracks', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('handles')) {
        db.createObjectStore('handles')
      }
      if (!db.objectStoreNames.contains('pads')) {
        db.createObjectStore('pads', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('customTracks')) {
        db.createObjectStore('customTracks', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('trackOverrides')) {
        db.createObjectStore('trackOverrides', { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export function dbDo<T = unknown>(
  storeName: MusicStoreName,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, mode)
        const req = fn(tx.objectStore(storeName))
        tx.oncomplete = () => resolve(req ? req.result : undefined)
        tx.onerror = () => reject(tx.error)
      })
  )
}

export function loadDeletedTrackIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function saveDeletedTrackIds(ids: string[]): void {
  try {
    if (!ids.length) localStorage.removeItem(DELETED_IDS_KEY)
    else localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(new Set(ids))))
  } catch {
    // ignore storage quota errors
  }
}

export function loadTrackOrder(): string[] {
  try {
    const raw = localStorage.getItem(TRACK_ORDER_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function saveTrackOrder(ids: string[]): void {
  try {
    if (!ids.length) localStorage.removeItem(TRACK_ORDER_KEY)
    else localStorage.setItem(TRACK_ORDER_KEY, JSON.stringify(Array.from(new Set(ids))))
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalPadMeta(): Record<string, LocalPadMeta> {
  try {
    const raw = localStorage.getItem(PAD_META_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, LocalPadMeta>)
      : {}
  } catch {
    return {}
  }
}

export function saveLocalPadMeta(meta: Record<string, LocalPadMeta>): void {
  try {
    if (!Object.keys(meta).length) localStorage.removeItem(PAD_META_KEY)
    else localStorage.setItem(PAD_META_KEY, JSON.stringify(meta))
  } catch {
    // ignore storage quota errors
  }
}

export function lsStore(key: string, val?: string | null): string | null {
  try {
    if (val === undefined) return localStorage.getItem(key)
    if (val === null) localStorage.removeItem(key)
    else localStorage.setItem(key, val)
    return null
  } catch {
    return null
  }
}

export interface SynthPlayback {
  durationMs: number
  stop: () => void
}

let sharedSfxCtx: AudioContext | null = null

function getSfxAudioContext(): AudioContext | null {
  try {
    if (!sharedSfxCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      sharedSfxCtx = new AudioCtx()
    }
    if (sharedSfxCtx.state === 'suspended') {
      sharedSfxCtx.resume().catch(() => {})
    }
    return sharedSfxCtx
  } catch {
    return null
  }
}

function createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1
  }
  return buf
}

export function playSynthSfx(
  kind: SynthSfxKind,
  onProgress: (ratio: number) => void,
  onEnd: () => void
): SynthPlayback | null {
  const ctx = getSfxAudioContext()
  if (!ctx) return null

  const master = ctx.createGain()
  master.gain.value = 0.7
  master.connect(ctx.destination)

  const now = ctx.currentTime
  let durationSec = 2.5
  let stopped = false

  if (kind === 'fanfare') {
    durationSec = 2.8
    // Celebratory brass-like arpeggio + chord (C5 -> E5 -> G5 -> C6)
    const notes = [
      { freq: 523.25, start: 0.0, dur: 0.22 },
      { freq: 659.25, start: 0.16, dur: 0.22 },
      { freq: 783.99, start: 0.32, dur: 0.28 },
      { freq: 1046.5, start: 0.52, dur: 1.9 },
      { freq: 523.25, start: 0.52, dur: 1.9 },
      { freq: 659.25, start: 0.52, dur: 1.9 },
      { freq: 783.99, start: 0.52, dur: 1.9 },
    ]
    notes.forEach((n) => {
      const osc = ctx.createOscillator()
      const filter = ctx.createBiquadFilter()
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(n.freq, now + n.start)
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(2200, now + n.start)
      filter.frequency.exponentialRampToValueAtTime(900, now + n.start + n.dur)
      g.gain.setValueAtTime(0.001, now + n.start)
      g.gain.linearRampToValueAtTime(0.16, now + n.start + 0.04)
      g.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur)
      osc.connect(filter)
      filter.connect(g)
      g.connect(master)
      osc.start(now + n.start)
      osc.stop(now + n.start + n.dur + 0.05)
    })
  } else if (kind === 'drum-roll') {
    durationSec = 3.2
    const noiseBuf = createNoiseBuffer(ctx, 0.12)
    const hits = 34
    for (let i = 0; i < hits; i++) {
      const t = now + (i / hits) * 2.55
      const intensity = 0.08 + (i / hits) * 0.22
      const src = ctx.createBufferSource()
      src.buffer = noiseBuf
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1100 + (i % 2) * 220
      bp.Q.value = 1.4
      const g = ctx.createGain()
      g.gain.setValueAtTime(intensity, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075)
      src.connect(bp)
      bp.connect(g)
      g.connect(master)
      src.start(t)
      src.stop(t + 0.08)
    }
    // Final cymbal crash
    const crashSrc = ctx.createBufferSource()
    crashSrc.buffer = createNoiseBuffer(ctx, 1.0)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 2600
    const cg = ctx.createGain()
    cg.gain.setValueAtTime(0.35, now + 2.55)
    cg.gain.exponentialRampToValueAtTime(0.001, now + 3.2)
    crashSrc.connect(hp)
    hp.connect(cg)
    cg.connect(master)
    crashSrc.start(now + 2.55)
    crashSrc.stop(now + 3.2)
  } else if (kind === 'firecrackers') {
    durationSec = 3.4
    const popBuf = createNoiseBuffer(ctx, 0.08)
    for (let i = 0; i < 36; i++) {
      const t = now + Math.random() * 2.9
      const src = ctx.createBufferSource()
      src.buffer = popBuf
      const hp = ctx.createBiquadFilter()
      hp.type = 'bandpass'
      hp.frequency.value = 900 + Math.random() * 2500
      hp.Q.value = 0.9
      const g = ctx.createGain()
      const peak = 0.14 + Math.random() * 0.25
      g.gain.setValueAtTime(peak, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.04)
      src.connect(hp)
      hp.connect(g)
      g.connect(master)
      src.start(t)
      src.stop(t + 0.1)
    }
  } else if (kind === 'gong') {
    durationSec = 4.2
    const partials = [
      { freq: 110, gain: 0.35, decay: 4.0 },
      { freq: 164.8, gain: 0.24, decay: 3.4 },
      { freq: 233.1, gain: 0.18, decay: 2.8 },
      { freq: 311.1, gain: 0.12, decay: 2.2 },
      { freq: 466.2, gain: 0.09, decay: 1.6 },
    ]
    partials.forEach((p) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(p.freq, now)
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.985, now + p.decay)
      g.gain.setValueAtTime(0.001, now)
      g.gain.linearRampToValueAtTime(p.gain, now + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0008, now + p.decay)
      osc.connect(g)
      g.connect(master)
      osc.start(now)
      osc.stop(now + p.decay + 0.05)
    })
    const strike = ctx.createBufferSource()
    strike.buffer = createNoiseBuffer(ctx, 0.3)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 900
    const sg = ctx.createGain()
    sg.gain.setValueAtTime(0.3, now)
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.25)
    strike.connect(bp)
    bp.connect(sg)
    sg.connect(master)
    strike.start(now)
    strike.stop(now + 0.28)
  }

  const durationMs = durationSec * 1000
  const startedAt = performance.now()
  const timer = window.setInterval(() => {
    if (stopped) return
    const ratio = Math.min(1, (performance.now() - startedAt) / durationMs)
    onProgress(ratio)
    if (ratio >= 1) {
      window.clearInterval(timer)
      if (!stopped) {
        stopped = true
        onEnd()
      }
    }
  }, 40)

  const stop = () => {
    if (stopped) return
    stopped = true
    window.clearInterval(timer)
    try {
      const t = ctx.currentTime
      master.gain.cancelScheduledValues(t)
      master.gain.setValueAtTime(master.gain.value, t)
      master.gain.linearRampToValueAtTime(0.0001, t + 0.25)
      window.setTimeout(() => {
        try {
          master.disconnect()
        } catch {
          // ignore
        }
      }, 300)
    } catch {
      // ignore
    }
  }

  return { durationMs, stop }
}
