import marryYouUrl from '../assets/audio/121bda4b-5ed1-4dcb-bfc5-e84b35063796.mp3'
import bannerCoupleImg from '../assets/images/banner-couple.jpg'

const galleryModules = import.meta.glob('../assets/images/gallery-*.jpg', {
  eager: true,
  import: 'default',
}) as Record<string, string>

export const GALLERY_PHOTOS: string[] = Object.entries(galleryModules)
  .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  .map(([, url]) => url)

export const HERO_COVER = bannerCoupleImg

export const COUPLE_DISPLAY = 'Quang Trung & Thu Hằng'
export const WEDDING_DATE_DISPLAY = '19 . 12 . 2026'

export const WEDDING_LINES: string[] = [
  'Hạnh phúc là khi được nắm tay nhau đi hết cuộc đời',
  'Quang Trung & Thu Hằng · Về chung một nhà',
  'Cảm ơn mọi người đã đến chung vui cùng chúng mình 💚',
  'Trăm năm tình viên mãn, bạc đầu nghĩa phu thê',
]

export type TrackGroupKey = 'main' | 'web' | 'local' | 'temp'

export interface TrackItem {
  id: string
  title: string
  artist: string
  credit?: string
  dedication?: string
  src?: string
  cover: string
  lines?: string[]
  lrc?: string
  lrcSrc?: string
  handle?: FileSystemFileHandle
  lrcHandle?: FileSystemFileHandle
  group: TrackGroupKey
  user?: boolean
  custom?: boolean
  cloud?: boolean
  storagePath?: string
  fileName?: string
  sourceUrl?: string
  added?: number
}

export const REF_AUDIO_ORIGIN = 'https://huuvinhyenthi.io.vn'
export const REF_PARTY_DIR = `${REF_AUDIO_ORIGIN}/musicplay/party/`
export const REF_PAD_DIR = `${REF_AUDIO_ORIGIN}/assets/audio/pads/`
export const REF_SFX_DIR = `${REF_AUDIO_ORIGIN}/assets/audio/game/`

export const REF_PARTY_FALLBACK_FILES: string[] = [
  '01 - A Thousand Years - Christina Perri.mp3',
  '02 - Beautiful In White - Shane Filan.mp3',
  '03 - Can You Feel The Love Tonight - Elton John.mp3',
  '04 - Endless Love.mp3',
  '05 - Everyday I Love You - Boyzone.mp3',
  '06 - Love To Be Loved By You - Marc Terenzi.mp3',
  '07 - My Heart Will Go On - Celine Dion.mp3',
  '08 - My Love - Westlife.mp3',
  '09 - Only Love.mp3',
  '10 - Sugar - Maroon 5.mp3',
  '11 - Until You - Shayne Ward.mp3',
  '12 - We Found Love.mp3',
  '13 - Chăm Em Một Đời - Đức Phúc, Kai Đinh, Kewtiie.mp3',
  '20 - Một Đời Thương Em Một Đời Yêu Em (playlist).mp3',
  '21 - Top 5 Bài Hát Happy Wedding (playlist).mp3',
  '22 - Nhạc Đám Cưới Nhẹ Nhàng (playlist).mp3',
  '23 - Nhạc Tiếng Anh Đám Cưới (playlist).mp3',
  '24 - Wedding Songs Part 1 (playlist).mp3',
  '25 - Wedding Songs Part 2 (playlist).mp3',
  '26 - Nhạc Cưới Tiếng Anh Hay Nhất 2024 (playlist).mp3',
  '27 - Top 20 Ca Khúc Đám Cưới (playlist).mp3',
  '28 - Top 10 Ca Khúc Tiếng Anh Đám Cưới (playlist).mp3',
]

export const BUILTIN_TRACKS: TrackItem[] = [
  {
    id: 'marry-you',
    title: 'Marry You',
    artist: 'Bruno Mars',
    credit: 'Trình bày: <b>Bruno Mars</b>',
    dedication: 'Dành riêng cho ngày chung đôi Quang\u00a0Trung & Thu\u00a0Hằng',
    src: marryYouUrl,
    cover: HERO_COVER,
    lines: WEDDING_LINES,
    group: 'main',
  },
  {
    id: 'le-duong',
    title: 'Lễ Đường',
    artist: 'Kai Đinh',
    src: `${REF_AUDIO_ORIGIN}/assets/audio/music-vi.mp3`,
    cover: GALLERY_PHOTOS[4] || HERO_COVER,
    group: 'main',
  },
  {
    id: 'thousand-years',
    title: 'A Thousand Years',
    artist: 'Christina Perri',
    src: `${REF_AUDIO_ORIGIN}/assets/audio/music-en.mp3`,
    cover: GALLERY_PHOTOS[11] || HERO_COVER,
    group: 'main',
  },
  {
    id: 'stand-by-me',
    title: 'Stand by Me',
    artist: 'SHINee',
    src: `${REF_AUDIO_ORIGIN}/assets/audio/music-ko.mp3`,
    cover: GALLERY_PHOTOS[19] || HERO_COVER,
    group: 'main',
  },
  {
    id: 'co-chut-ngot-ngao',
    title: 'Có Chút Ngọt Ngào',
    artist: 'Uông Tô Lang, BY2',
    src: `${REF_AUDIO_ORIGIN}/assets/audio/music-zh.mp3`,
    cover: GALLERY_PHOTOS[29] || HERO_COVER,
    group: 'main',
  },
]

export const AUDIO_RE = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i
export const LRC_RE = /\.lrc$/i

export const REPO_PARTY_API =
  'https://api.github.com/repos/break98pl/thiep-cuoi/contents/public/music/party'

export function baseName(p: string): string {
  return p.replace(/\.[^./]+$/, '').toLowerCase()
}

export function parseName(file: string): { title: string; artist: string } {
  const base = file
    .replace(/^.*\//, '')
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\s*\d{1,3}\s*[-.)]\s*/, '')
    .trim()
  const parts = base.split(/\s+-\s+/)
  return {
    title: parts[0] || base,
    artist: parts.slice(1).join(' - '),
  }
}

export function coverFor(key: string): string {
  if (!GALLERY_PHOTOS.length) return HERO_COVER
  let h = 0
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0
  }
  return GALLERY_PHOTOS[h % GALLERY_PHOTOS.length] || HERO_COVER
}

export function byName(a: string, b: string): number {
  return a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' })
}

export function fmtTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00'
  const sec = Math.floor(s)
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

export interface LrcLine {
  t: number
  text: string
}

export function parseLrc(text: string): LrcLine[] | null {
  const out: LrcLine[] = []
  String(text || '')
    .split(/\r?\n/)
    .forEach((rawRow) => {
      const row = rawRow.trim()
      const re = /\[(\d+):(\d+(?:[.,]\d+)?)\]/g
      const times: number[] = []
      let end = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(row)) && m.index === end) {
        times.push(Number(m[1]) * 60 + parseFloat(m[2].replace(',', '.')))
        end = re.lastIndex
      }
      const txt = row.slice(end).trim()
      times.forEach((t) => out.push({ t, text: txt }))
    })
  out.sort((a, b) => a.t - b.t)
  return out.length ? out : null
}

export function toLrc(lines: LrcLine[]): string {
  return lines
    .map((l) => {
      const m = Math.floor(l.t / 60)
      const s = l.t - m * 60
      return `[${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}]${l.text}`
    })
    .join('\n')
}

export function lrcStorageKey(t: TrackItem): string {
  let h = 0
  const s = t.lrc || ''
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0
  }
  return `musicplay-lrc:${t.id}:${h.toString(36)}`
}

export type PadMode = 'music' | 'sfx'
export type SynthSfxKind = 'fanfare' | 'drum-roll' | 'firecrackers' | 'gong'

export interface PadDef {
  name: string
  slug: string
  mode?: PadMode
  loop?: boolean
  synthSfx?: SynthSfxKind
}

export interface PadTabDef {
  name: string
  pads: PadDef[]
}

export const PAD_TABS: PadTabDef[] = [
  {
    name: 'Nghi lễ',
    pads: [
      { name: 'Ổn định', slug: '01-on-dinh', mode: 'music', loop: true },
      { name: 'MC chào bắt đầu', slug: '02-mc-chao-bat-dau' },
      { name: 'Cô dâu chú rể lên sân khấu', slug: '03-cdcr-len-san-khau' },
      { name: 'Chú rể xuống đón cô dâu', slug: '04-cr-xuong-don-cd' },
      { name: 'Đón hai họ, ba mẹ', slug: '05-don-hai-ho-ba-me' },
      { name: 'Phát biểu, đọc lời thề', slug: '06-phat-bieu-vows' },
      { name: 'Cắt bánh, rót rượu (ngắn)', slug: '07-cat-banh-rot-ruou-ngan' },
      { name: 'Cắt bánh, rót rượu (dài)', slug: '08-cat-banh-rot-ruou-dai' },
      { name: 'Dâng rượu', slug: '09-dang-ruou' },
      { name: 'Giao bôi, kết lễ', slug: '10-giao-boi-ket-le' },
      { name: 'Rước cha mẹ', slug: '11-ruoc-cha-me' },
      { name: 'Nhạc chào cưới', slug: '12-nhac-chao-cuoi' },
    ],
  },
  {
    name: 'Cắt bánh',
    pads: [
      { name: 'Die With A Smile', slug: '13-cat-banh-die-with-a-smile' },
      { name: 'Lễ Đường', slug: '14-cat-banh-le-duong' },
      { name: 'Young And Beautiful', slug: '15-cat-banh-young-and-beautiful' },
      { name: 'Golden Hour', slug: '16-cat-banh-golden-hour' },
    ],
  },
  {
    name: 'Đoạn lễ',
    pads: [
      { name: 'Đoạn lễ 1', slug: '17-doan-le-1' },
      { name: 'Đoạn lễ 2', slug: '18-doan-le-2' },
      { name: 'Đoạn lễ 3', slug: '19-doan-le-3' },
      { name: 'Đoạn lễ 4', slug: '20-doan-le-4' },
      { name: 'Đoạn lễ 5', slug: '21-doan-le-5' },
      { name: 'Đoạn lễ 6', slug: '22-doan-le-6' },
    ],
  },
  {
    name: 'Hiệu ứng',
    pads: [
      { name: '🥂 Nâng ly · Dô!', slug: 'sfx/fanfare.mp3', mode: 'sfx', synthSfx: 'fanfare' },
      { name: '🥁 Trống hồi hộp', slug: 'sfx/drum-roll.mp3', mode: 'sfx', synthSfx: 'drum-roll' },
      { name: '🧨 Pháo mừng', slug: 'sfx/firecrackers.mp3', mode: 'sfx', synthSfx: 'firecrackers' },
      { name: '🔔 Cồng', slug: 'sfx/gong.mp3', mode: 'sfx', synthSfx: 'gong' },
    ],
  },
]

// Phím tắt từng nhóm (tránh phím đã dùng: k f r s l t [ ])
export const PAD_KEYS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='],
  ['q', 'w', 'e', 'y'],
  ['u', 'i', 'o', 'p', 'a', 'd'],
  ['z', 'x', 'c', 'v'],
]

export const GROUP_COLORS: { label: string; pads: [string, string][] }[] = [
  {
    label: '#E8A0AC',
    pads: [
      ['#8E2C3C', '#5A1622'],
      ['#7A2F47', '#45162A'],
    ],
  },
  {
    label: '#E3C27A',
    pads: [
      ['#7A5A1E', '#433010'],
      ['#8A6626', '#4A3614'],
    ],
  },
  {
    label: '#9FD3B4',
    pads: [
      ['#2F6B4F', '#173A2A'],
      ['#3A7558', '#1D4030'],
    ],
  },
  {
    label: '#A9B8EA',
    pads: [
      ['#3D4F8C', '#1F2A4E'],
      ['#4A5B95', '#253159'],
    ],
  },
]

export function getPadUrls(def: PadDef): string[] {
  if (def.slug.startsWith('sfx/')) {
    const fileName = def.slug.slice(4)
    return [`${REF_SFX_DIR}${fileName}`]
  }
  return [`${REF_PAD_DIR}${def.slug}.m4a`]
}
