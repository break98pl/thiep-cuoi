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

export function createSupabaseClient(): SupabaseClient | null {
  const { url, anonKey, isConfigured } = getSupabaseConfig()
  if (!isConfigured) return null
  return createClient(url, anonKey)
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
