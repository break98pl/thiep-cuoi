import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type GuestSide = 'groom' | 'bride'

export interface Guest {
  id: string
  name: string
  side: GuestSide
  is_invited?: boolean
  created_at?: string
}

const SHORT_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz'

/**
 * Generates a deterministic 4-character alphanumeric code from a guest UUID
 * so short URLs like /k8m2 cannot be guessed by incrementing 1, 2, 3...
 */
export function getGuestShortCode(guestId: string): string {
  const clean = guestId.replace(/-/g, '')
  if (clean.length < 16) return clean.slice(0, 4).padEnd(4, 'a')
  let code = ''
  for (let i = 0; i < 4; i++) {
    const chunk = parseInt(clean.slice(i * 4, i * 4 + 4), 16)
    code += SHORT_ALPHABET[chunk % SHORT_ALPHABET.length]
  }
  return code
}

const STORAGE_URL_KEY = 'wedding_supabase_url'
const STORAGE_ANON_KEY = 'wedding_supabase_anon_key'

export function getSupabaseConfig() {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  const url = (envUrl || localStorage.getItem(STORAGE_URL_KEY) || '').trim()
  const anonKey = (envKey || localStorage.getItem(STORAGE_ANON_KEY) || '').trim()
  return { url, anonKey, isConfigured: Boolean(url && anonKey) }
}

export function saveSupabaseConfig(url: string, anonKey: string) {
  localStorage.setItem(STORAGE_URL_KEY, url.trim())
  localStorage.setItem(STORAGE_ANON_KEY, anonKey.trim())
}

let cachedClient: SupabaseClient | null = null
let cachedKey = ''

export function createSupabaseClient(): SupabaseClient | null {
  const { url, anonKey, isConfigured } = getSupabaseConfig()
  if (!isConfigured) return null
  const sig = `${url}|${anonKey}`
  if (cachedClient && cachedKey === sig) return cachedClient
  cachedClient = createClient(url, anonKey)
  cachedKey = sig
  return cachedClient
}

export const SUPABASE_SQL_SCHEMA = `create table if not exists public.guests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  side text not null check (side in ('groom', 'bride')),
  is_invited boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.guests drop column if exists code;
alter table public.guests add column if not exists is_invited boolean not null default false;

alter table public.guests enable row level security;

create policy "Allow public CRUD on guests"
  on public.guests
  for all
  to anon, authenticated
  using (true)
  with check (true);`

export const MUSIC_STORAGE_BUCKET = 'wedding-music'

export const MUSIC_SUPABASE_SQL_SCHEMA = `-- 1. Bảng danh sách nhạc đồng bộ online giữa nhiều máy
create table if not exists public.music_tracks (
  id text primary key,
  title text not null,
  artist text not null default '',
  group_key text not null default 'main' check (group_key in ('main', 'web', 'temp')),
  audio_url text not null,
  storage_path text,
  file_name text,
  dedication text,
  lrc text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.music_tracks enable row level security;

drop policy if exists "Allow public CRUD on music_tracks" on public.music_tracks;
create policy "Allow public CRUD on music_tracks"
  on public.music_tracks
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 2. Bảng lưu file nhạc gán cho các Pad nghi lễ
create table if not exists public.music_pads (
  pad_id text primary key,
  name text not null default '',
  audio_url text not null,
  storage_path text,
  file_name text,
  updated_at timestamptz not null default now()
);

alter table public.music_pads enable row level security;

drop policy if exists "Allow public CRUD on music_pads" on public.music_pads;
create policy "Allow public CRUD on music_pads"
  on public.music_pads
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Bảng lưu cài đặt (ví dụ danh sách bài mặc định đã xoá)
create table if not exists public.music_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.music_settings enable row level security;

drop policy if exists "Allow public CRUD on music_settings" on public.music_settings;
create policy "Allow public CRUD on music_settings"
  on public.music_settings
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- Cấp quyền truy cập bảng cho role anon & authenticated
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.music_tracks to anon, authenticated;
grant select, insert, update, delete on table public.music_pads to anon, authenticated;
grant select, insert, update, delete on table public.music_settings to anon, authenticated;

-- 4. Kho lưu trữ file nhạc MP3/M4A (Supabase Storage public bucket)
insert into storage.buckets (id, name, public)
values ('wedding-music', 'wedding-music', true)
on conflict (id) do update set public = true;

drop policy if exists "Allow public read wedding-music" on storage.objects;
create policy "Allow public read wedding-music"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'wedding-music');

drop policy if exists "Allow public insert wedding-music" on storage.objects;
create policy "Allow public insert wedding-music"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'wedding-music');

drop policy if exists "Allow public update wedding-music" on storage.objects;
create policy "Allow public update wedding-music"
  on storage.objects
  for update
  to anon, authenticated
  using (bucket_id = 'wedding-music')
  with check (bucket_id = 'wedding-music');

drop policy if exists "Allow public delete wedding-music" on storage.objects;
create policy "Allow public delete wedding-music"
  on storage.objects
  for delete
  to anon, authenticated
  using (bucket_id = 'wedding-music');`
