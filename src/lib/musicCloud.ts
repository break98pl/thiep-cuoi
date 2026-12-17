import { createSupabaseClient, MUSIC_STORAGE_BUCKET } from './supabase'

export interface CloudTrackRow {
  id: string
  title: string
  artist: string
  group_key: 'main' | 'web' | 'temp'
  audio_url: string
  storage_path?: string | null
  file_name?: string | null
  dedication?: string | null
  lrc?: string | null
  sort_order?: number
  created_at?: string
  updated_at?: string
}

export interface CloudPadRow {
  pad_id: string
  name: string
  audio_url: string
  storage_path?: string | null
  file_name?: string | null
  updated_at?: string
}

export interface CloudPadMeta {
  loop?: boolean
}

export interface CloudMusicSnapshot {
  ready: boolean
  needsSetup: boolean
  error?: string
  tracks: CloudTrackRow[]
  pads: CloudPadRow[]
  deletedIds: string[]
  trackOrder: string[]
  padMeta: Record<string, CloudPadMeta>
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB (Supabase free tier default limit)

export function sanitizeStorageFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  const ext = dot >= 0 ? fileName.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '.mp3'
  const base = (dot >= 0 ? fileName.slice(0, dot) : fileName)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60)
  return `${base || 'audio'}${ext || '.mp3'}`
}

export async function fetchCloudMusicState(): Promise<CloudMusicSnapshot> {
  const client = createSupabaseClient()
  if (!client) {
    return {
      ready: false,
      needsSetup: false,
      error: 'Chưa cấu hình Supabase',
      tracks: [],
      pads: [],
      deletedIds: [],
      trackOrder: [],
      padMeta: {},
    }
  }

  const [tracksRes, padsRes, settingsRes] = await Promise.all([
    client
      .from('music_tracks')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    client.from('music_pads').select('*'),
    client
      .from('music_settings')
      .select('key, value')
      .in('key', ['deleted_default_ids', 'track_order', 'pad_meta']),
  ])

  const firstErr = tracksRes.error || padsRes.error || settingsRes.error
  if (firstErr) {
    const msg = firstErr.message || ''
    const missingTable =
      firstErr.code === '42P01' ||
      firstErr.code === 'PGRST205' ||
      /does not exist|could not find the table|relation/i.test(msg)
    return {
      ready: false,
      needsSetup: missingTable,
      error: msg,
      tracks: [],
      pads: [],
      deletedIds: [],
      trackOrder: [],
      padMeta: {},
    }
  }

  const settingsRows = (settingsRes.data as { key: string; value?: unknown }[]) || []
  const deletedRow = settingsRows.find((r) => r.key === 'deleted_default_ids')
  const orderRow = settingsRows.find((r) => r.key === 'track_order')
  const padMetaRow = settingsRows.find((r) => r.key === 'pad_meta')

  const rawDeleted = (deletedRow?.value as { ids?: unknown } | undefined)?.ids
  const deletedIds = Array.isArray(rawDeleted)
    ? rawDeleted.filter((x): x is string => typeof x === 'string')
    : []

  const rawOrder = (orderRow?.value as { ids?: unknown } | undefined)?.ids
  const trackOrder = Array.isArray(rawOrder)
    ? rawOrder.filter((x): x is string => typeof x === 'string')
    : []

  const rawPadMeta = padMetaRow?.value
  const padMeta: Record<string, CloudPadMeta> =
    rawPadMeta && typeof rawPadMeta === 'object' && !Array.isArray(rawPadMeta)
      ? (rawPadMeta as Record<string, CloudPadMeta>)
      : {}

  return {
    ready: true,
    needsSetup: false,
    tracks: (tracksRes.data as CloudTrackRow[]) || [],
    pads: (padsRes.data as CloudPadRow[]) || [],
    deletedIds,
    trackOrder,
    padMeta,
  }
}

export async function uploadAudioToCloud(
  file: Blob,
  fileName: string,
  folder: 'tracks' | 'pads'
): Promise<{ publicUrl: string; storagePath: string }> {
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')

  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1)
    throw new Error(
      `File “${fileName}” nặng ${mb}MB, vượt giới hạn 50MB/file của Supabase miễn phí.`
    )
  }

  const safeName = sanitizeStorageFileName(fileName)
  const storagePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`

  const { error } = await client.storage.from(MUSIC_STORAGE_BUCKET).upload(storagePath, file, {
    cacheControl: '31536000',
    upsert: true,
    contentType: file.type || 'audio/mpeg',
  })

  if (error) {
    throw new Error(`Không tải được file lên Supabase Storage: ${error.message}`)
  }

  const { data } = client.storage.from(MUSIC_STORAGE_BUCKET).getPublicUrl(storagePath)
  return { publicUrl: data.publicUrl, storagePath }
}

export async function deleteCloudAudioFile(storagePath?: string | null): Promise<void> {
  if (!storagePath) return
  const client = createSupabaseClient()
  if (!client) return
  try {
    await client.storage.from(MUSIC_STORAGE_BUCKET).remove([storagePath])
  } catch {
    // ignore cleanup failures
  }
}

export async function upsertCloudTrack(row: CloudTrackRow): Promise<void> {
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')
  const { error } = await client.from('music_tracks').upsert(
    {
      ...row,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  )
  if (error) throw new Error(`Lỗi lưu bài hát lên Cloud: ${error.message}`)
}

export async function deleteCloudTrack(id: string, storagePath?: string | null): Promise<void> {
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')
  const { error } = await client.from('music_tracks').delete().eq('id', id)
  if (error) throw new Error(`Lỗi xoá bài hát trên Cloud: ${error.message}`)
  if (storagePath) await deleteCloudAudioFile(storagePath)
}

export async function upsertCloudPad(row: CloudPadRow): Promise<void> {
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')
  const { error } = await client.from('music_pads').upsert(
    {
      ...row,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'pad_id' }
  )
  if (error) throw new Error(`Lỗi lưu Pad lên Cloud: ${error.message}`)
}

export async function upsertCloudPadsBulk(rows: CloudPadRow[]): Promise<void> {
  if (!rows.length) return
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')
  const now = new Date().toISOString()
  const { error } = await client.from('music_pads').upsert(
    rows.map((r) => ({ ...r, updated_at: now })),
    { onConflict: 'pad_id' }
  )
  if (error) throw new Error(`Lỗi đồng bộ danh sách Pad lên Cloud: ${error.message}`)
}

export async function saveCloudPadMeta(meta: Record<string, CloudPadMeta>): Promise<void> {
  const client = createSupabaseClient()
  if (!client) return
  const { error } = await client.from('music_settings').upsert(
    {
      key: 'pad_meta',
      value: meta,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  )
  if (error) throw new Error(`Lỗi đồng bộ tuỳ chọn Pad lên Cloud: ${error.message}`)
}

export async function deleteCloudPad(padId: string, storagePath?: string | null): Promise<void> {
  const client = createSupabaseClient()
  if (!client) throw new Error('Chưa cấu hình Supabase.')
  const { error } = await client.from('music_pads').delete().eq('pad_id', padId)
  if (error) throw new Error(`Lỗi xoá Pad trên Cloud: ${error.message}`)
  if (storagePath) await deleteCloudAudioFile(storagePath)
}

export async function saveCloudDeletedIds(ids: string[]): Promise<void> {
  const client = createSupabaseClient()
  if (!client) return
  const unique = Array.from(new Set(ids))
  const { error } = await client.from('music_settings').upsert(
    {
      key: 'deleted_default_ids',
      value: { ids: unique },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  )
  if (error) throw new Error(`Lỗi đồng bộ trạng thái xoá lên Cloud: ${error.message}`)
}

export async function saveCloudTrackOrder(ids: string[]): Promise<void> {
  const client = createSupabaseClient()
  if (!client) return
  const unique = Array.from(new Set(ids))
  const { error } = await client.from('music_settings').upsert(
    {
      key: 'track_order',
      value: { ids: unique },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  )
  if (error) throw new Error(`Lỗi đồng bộ thứ tự bài hát lên Cloud: ${error.message}`)
}

export async function clearCloudOverridesAndDeleted(defaultIds: string[]): Promise<void> {
  const client = createSupabaseClient()
  if (!client) return
  if (defaultIds.length) {
    await client.from('music_tracks').delete().in('id', defaultIds)
  }
  await Promise.all([saveCloudDeletedIds([]), saveCloudTrackOrder([])])
}
