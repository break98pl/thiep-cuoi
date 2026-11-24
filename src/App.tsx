import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import './App.css'
import bgMusicUrl from './assets/audio/121bda4b-5ed1-4dcb-bfc5-e84b35063796.mp3'
import {
  createSupabaseClient,
  getGuestShortCode,
  type Guest,
  type GuestSide,
} from './lib/supabase'

declare global {
  interface Window {
    LadiPageScript?: any
    LadiPageApp?: any
    LadiPageAppV2?: any
    ladi?: any
  }
}

export const WEDDING_DATA = {
  groomShort: 'Quang Trung',
  brideShort: 'Thu Hằng',
  groomInitial: 'T',
  brideInitial: 'H',
  timeText: 'Vào lúc 16:30',
  dayWithTime: '16:30, thứ bảy',
  day: '19',
  monthText: 'THÁNG 12',
  monthLower: 'tháng 12',
  year: '2026',
  yearText: 'năm 2026',
  lunarDate: '( Tức ngày 11 tháng 11 năm Bính Ngọ)',
  venueShort: 'Tại Gia đình Nhà trai',
  venueLine1: 'Gia đình',
  venueLine2: 'Nhà trai',
  groomParents: {
    father: 'Bố: Nguyễn Quang Tảo',
    mother: 'Mẹ: Nguyễn Thị Duyên',
    address: 'Số nhà 29 - Tổ 7 - Phường Phủ Lý - Ninh Bình',
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      '29 Trần Hưng Đạo, Phủ Lý, Ninh Bình, Việt Nam'
    )}`,
  },
  brideParents: {
    father: 'Bố: Hoàng Đình Thụ',
    mother: 'Mẹ: Hoàng Thị Yên',
    address: 'Nghĩa Hảo - Phú Nghĩa - Chương Mỹ - Hà Nội',
    mapsUrl: `https://www.google.com/maps/place/Nh%C3%A0+Th%E1%BB%A5+Y%C3%AAn/@20.9256963,105.6605239,19z/data=!4m6!3m5!1s0x31344f005a6a3abf:0x305800b39879656d!8m2!3d20.9256522!4d105.6611685!16s%2Fg%2F11yvz_kvnx?entry=ttu&g_ep=EgoyMDI2MTExOC4xIKXMDSoASAFQAw%3D%3D'
    )}`,
  },
  musicUrl: bgMusicUrl,
}

const CALENDAR_ROWS = [
  // Row 1 (GROUP30): 1..6 (Tue..Sun)
  {
    groupId: 'GROUP30',
    days: [
      { id: 'HEADLINE42', day: 1, tag: 'h3' },
      { id: 'HEADLINE43', day: 2, tag: 'h3' },
      { id: 'HEADLINE44', day: 3, tag: 'h3' },
      { id: 'HEADLINE45', day: 4, tag: 'h3' },
      { id: 'HEADLINE46', day: 5, tag: 'h1' },
      { id: 'HEADLINE72', day: 6, tag: 'h3' },
    ],
  },
  // Row 2 (GROUP31): 7..13
  {
    groupId: 'GROUP31',
    days: [
      { id: 'HEADLINE47', day: 7, tag: 'h3' },
      { id: 'HEADLINE48', day: 8, tag: 'h3' },
      { id: 'HEADLINE49', day: 9, tag: 'h3' },
      { id: 'HEADLINE50', day: 10, tag: 'h3' },
      { id: 'HEADLINE51', day: 11, tag: 'h3' },
      { id: 'HEADLINE52', day: 12, tag: 'h3' },
      { id: 'HEADLINE53', day: 13, tag: 'h1' },
    ],
  },
  // Row 3 (GROUP28): 14..20
  {
    groupId: 'GROUP28',
    days: [
      { id: 'HEADLINE54', day: 14, tag: 'h3' },
      { id: 'HEADLINE55', day: 15, tag: 'h3' },
      { id: 'HEADLINE56', day: 16, tag: 'h3' },
      { id: 'HEADLINE57', day: 17, tag: 'h3' },
      { id: 'HEADLINE58', day: 18, tag: 'h3' },
      { id: 'HEADLINE59', day: 19, tag: 'h3' },
      { id: 'HEADLINE60', day: 20, tag: 'h1' },
    ],
  },
  // Row 4 (GROUP27): 21..27
  {
    groupId: 'GROUP27',
    days: [
      { id: 'HEADLINE61', day: 21, tag: 'h3' },
      { id: 'HEADLINE62', day: 22, tag: 'h3' },
      { id: 'HEADLINE63', day: 23, tag: 'h3' },
      { id: 'HEADLINE64', day: 24, tag: 'h3' },
      { id: 'HEADLINE65', day: 25, tag: 'h3' },
      { id: 'HEADLINE66', day: 26, tag: 'h3' },
      { id: 'HEADLINE67', day: 27, tag: 'h1' },
    ],
  },
  // Row 5 (GROUP29): 28..31
  {
    groupId: 'GROUP29',
    days: [
      { id: 'HEADLINE68', day: 28, tag: 'h3' },
      { id: 'HEADLINE69', day: 29, tag: 'h3' },
      { id: 'HEADLINE70', day: 30, tag: 'h3' },
      { id: 'HEADLINE71', day: 31, tag: 'h3' },
    ],
  },
]

const GALLERY_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

const DEFAULT_GUEST_NAME = 'Quý vị và gia đình'

export default function App() {
  const { code: codeParam } = useParams<{ code?: string }>()
  const [searchParams] = useSearchParams()
  const toParam = (searchParams.get('to') || searchParams.get('guest') || '').trim()
  const idParam = (searchParams.get('id') || '').trim()
  const sideParam = (searchParams.get('side') || '').trim()
  const initialSide: GuestSide = sideParam === 'bride' ? 'bride' : 'groom'

  const [guestName, setGuestName] = useState<string>(toParam || DEFAULT_GUEST_NAME)
  const [guestSide, setGuestSide] = useState<GuestSide>(initialSide)
  const [guestFontSize, setGuestFontSize] = useState<number>(22)
  const guestNameRef = useRef<HTMLElement | null>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const isPlayingRef = useRef(false)
  const scrollTriggeredRef = useRef(false)
  const unlockedRef = useRef(false)

  useEffect(() => {
    if (sideParam === 'bride' || sideParam === 'groom') {
      setGuestSide(sideParam)
    }

    // 1. Short link /:code (4-char random code like /k8m2)
    if (codeParam) {
      const client = createSupabaseClient()
      if (!client) {
        setGuestName(DEFAULT_GUEST_NAME)
        return
      }
      const normalized = codeParam.trim().toLowerCase()
      client
        .from('guests')
        .select('*')
        .then(({ data }) => {
          const list = (data as Guest[]) || []
          const matched = list.find(
            (g) =>
              getGuestShortCode(g.id).toLowerCase() === normalized ||
              g.id.toLowerCase().startsWith(normalized)
          )
          if (matched) {
            setGuestName(matched.name)
            if (matched.side === 'bride' || matched.side === 'groom') {
              setGuestSide(matched.side)
            }
          } else {
            setGuestName(DEFAULT_GUEST_NAME)
          }
        })
      return
    }

    // 2. Query param ?to=...
    if (toParam) {
      setGuestName(toParam)
      if (!sideParam) {
        const client = createSupabaseClient()
        if (client) {
          client
            .from('guests')
            .select('side')
            .eq('name', toParam)
            .limit(1)
            .maybeSingle()
            .then(({ data }) => {
              if (data?.side === 'bride' || data?.side === 'groom') {
                setGuestSide(data.side)
              }
            })
        }
      }
      return
    }

    // 3. Query param ?id=...
    if (idParam) {
      const client = createSupabaseClient()
      if (!client) {
        setGuestName(DEFAULT_GUEST_NAME)
        return
      }
      client
        .from('guests')
        .select('name, side')
        .eq('id', idParam)
        .single()
        .then(({ data }) => {
          if (data?.name) {
            setGuestName(data.name)
          } else {
            setGuestName(DEFAULT_GUEST_NAME)
          }
          if (data?.side === 'bride' || data?.side === 'groom') {
            setGuestSide(data.side)
          }
        })
      return
    }
    setGuestName(DEFAULT_GUEST_NAME)
  }, [codeParam, toParam, idParam, sideParam])

  const isBrideSide = guestSide === 'bride'
  const venueShortText = isBrideSide ? 'Tại Gia đình Nhà gái' : 'Tại Gia đình Nhà trai'
  const venueTitleText = isBrideSide ? 'Gia đình Nhà gái' : 'Gia đình Nhà trai'
  const venueAddressText = isBrideSide
    ? WEDDING_DATA.brideParents.address
    : WEDDING_DATA.groomParents.address
  const venueMapsUrl = isBrideSide
    ? WEDDING_DATA.brideParents.mapsUrl
    : WEDDING_DATA.groomParents.mapsUrl

  useEffect(() => {
    const el = guestNameRef.current
    if (!el) return

    const fitText = () => {
      const maxWidth = el.parentElement?.clientWidth || 327
      let size = 22
      el.style.fontSize = `${size}px`
      while (el.scrollWidth > maxWidth && size > 9) {
        size -= 0.5
        el.style.fontSize = `${size}px`
      }
      setGuestFontSize(size)
    }

    fitText()
    if (document.fonts?.ready) {
      document.fonts.ready.then(fitText)
    }
  }, [guestName])

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const audio = new Audio(WEDDING_DATA.musicUrl)
    audio.loop = true
    audioRef.current = audio

    const unlockAudio = () => {
      if (unlockedRef.current) return
      unlockedRef.current = true
      audio.load()
      document.removeEventListener('click', unlockAudio)
      document.removeEventListener('touchstart', unlockAudio)
    }

    const onScroll = () => {
      const scrolled = window.scrollY || document.documentElement.scrollTop
      if (!scrollTriggeredRef.current && scrolled > 50) {
        scrollTriggeredRef.current = true
        if (!isPlayingRef.current) {
          isPlayingRef.current = true
          setIsPlaying(true)
          audio.play().catch(() => {})
        }
      }
    }

    document.addEventListener('click', unlockAudio)
    document.addEventListener('touchstart', unlockAudio)
    window.addEventListener('scroll', onScroll, { passive: true })

    return () => {
      document.removeEventListener('click', unlockAudio)
      document.removeEventListener('touchstart', unlockAudio)
      window.removeEventListener('scroll', onScroll)
      audio.pause()
    }
  }, [])

  useEffect(() => {
    let timer: number | undefined
    const runLadi = () => {
      if (
        typeof window.LadiPageScript === 'undefined' ||
        typeof window.ladi === 'undefined' ||
        window.ladi === undefined
      ) {
        timer = window.setTimeout(runLadi, 100)
        return
      }
      window.LadiPageApp = window.LadiPageApp || new window.LadiPageAppV2()
      window.LadiPageScript.runtime.ladipage_id = '69c961f80e631000123fd94c'
      window.LadiPageScript.runtime.publish_platform = 'LADIPAGEDNS'
      window.LadiPageScript.runtime.is_mobile_only = true
      window.LadiPageScript.runtime.version = '1785836459363'
      window.LadiPageScript.runtime.cdn_url = 'https://w.ladicdn.com/v5/source/'
      window.LadiPageScript.runtime.DOMAIN_SET_COOKIE = ['lamiwedding.com']
      window.LadiPageScript.runtime.DOMAIN_FREE = ['preview.ldpdemo.com', 'ldp.page']
      window.LadiPageScript.runtime.bodyFontSize = 12
      window.LadiPageScript.runtime.store_id = '69b247cf4f6ddc0012f0ce55'
      window.LadiPageScript.runtime.store_ladiuid = '69b247cc5bd3ad001fb142c4'
      window.LadiPageScript.runtime.time_zone = 7
      window.LadiPageScript.runtime.currency = 'VND'
      window.LadiPageScript.runtime.convert_replace_str = true
      window.LadiPageScript.runtime.desktop_width = 960
      window.LadiPageScript.runtime.mobile_width = 420
      window.LadiPageScript.runtime.formdata = true
      window.LadiPageScript.runtime.tracking_button_click = true
      window.LadiPageScript.runtime.publish_time = 1785866417117
      window.LadiPageScript.runtime.lang = 'vi'
      window.LadiPageScript.run(true)
      window.LadiPageScript.runEventScroll()
    }
    runLadi()
    return () => {
      if (timer) clearTimeout(timer)
    }
  }, [])

  const toggleMusic = () => {
    const audio = audioRef.current
    if (!audio) return
    if (isPlayingRef.current) {
      isPlayingRef.current = false
      setIsPlaying(false)
      audio.pause()
    } else {
      isPlayingRef.current = true
      setIsPlaying(true)
      audio.play().catch(() => {})
    }
  }

  return (
    <>
      <button
        className={`music-btn${isPlaying ? ' playing' : ''}`}
        id="musicBtn"
        aria-label="Nhạc nền"
        onClick={toggleMusic}
      >
        <svg
          className="icon-muted"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <line x1="23" y1="9" x2="17" y2="15" />
          <line x1="17" y1="9" x2="23" y2="15" />
        </svg>
        <svg
          className="icon-playing"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      </button>

      <div className="ladi-wraper">
        {/* SECTION 1: Hero, Envelope, Save the Date & Countdown */}
        <div id="SECTION1" className="ladi-section ladi-animation-hidden">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE97" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE20" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE72" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE6" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="GROUP59" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="IMAGE75" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="HEADLINE103" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.brideInitial} <br />
                  </h3>
                </div>
                <div id="HEADLINE104" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.groomInitial} <br />
                  </h3>
                </div>
              </div>
            </div>
            <div id="BOX29" className="ladi-element ladi-animation-hidden">
              <div className="ladi-box" />
            </div>
            <div id="HEADLINE112" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{WEDDING_DATA.groomShort}</h3>
            </div>
            <div id="HEADLINE113" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">&amp;</h3>
            </div>
            <div id="HEADLINE114" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{WEDDING_DATA.brideShort}</h3>
            </div>
            <div id="IMAGE76" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE77" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE78" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE79" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE80" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE81" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE82" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE83" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE84" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="BOX30" className="ladi-element ladi-animation-hidden">
              <div className="ladi-box ladi-transition" />
            </div>
            <div id="IMAGE88" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="GROUP3" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="IMAGE9" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="IMAGE13" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
              </div>
            </div>
            <div id="GROUP66" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="IMAGE92" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="IMAGE91" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
              </div>
            </div>
            <div id="GROUP2" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="IMAGE10" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="IMAGE12" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
              </div>
            </div>
            <div id="IMAGE90" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="BOX28" className="ladi-element ladi-animation-hidden">
              <div className="ladi-box ladi-transition" />
            </div>
            <div id="HEADLINE108" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{WEDDING_DATA.timeText}</h3>
            </div>
            <div id="HEADLINE109" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{venueShortText}</h3>
            </div>
            <div id="HEADLINE105" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                {WEDDING_DATA.monthText} <br />
              </h3>
            </div>
            <div id="HEADLINE106" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                {WEDDING_DATA.day} <br />
              </h3>
            </div>
            <div id="HEADLINE107" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                {WEDDING_DATA.year} <br />
              </h3>
            </div>
            <div id="IMAGE74" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE85" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="GROUP63" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="GROUP88" className="ladi-element">
                  <div className="ladi-group">
                    <div id="HEADLINE115" className="ladi-element">
                      <h3 className="ladi-headline">SAVE</h3>
                    </div>
                    <div id="HEADLINE116" className="ladi-element">
                      <h3 className="ladi-headline">THE DATE</h3>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div id="HEADLINE110" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">PLEASE JOIN US FOR</h3>
            </div>
            <div id="HEADLINE111" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">THE WEDDING OF</h3>
            </div>
            <div id="GROUP97" className="ladi-element">
              <div className="ladi-group">
                <div id="IMAGE87" className="ladi-element ladi-animation-hidden">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="GROUP96" className="ladi-element">
                  <div className="ladi-group">
                    <div id="GROUP98" className="ladi-element">
                      <div className="ladi-group">
                        <div id="GROUP94" className="ladi-element">
                          <div className="ladi-group">
                            <div id="GROUP95" className="ladi-element">
                              <div className="ladi-group">
                                <div id="COUNTDOWN2" className="ladi-element">
                                  <div className="ladi-countdown">
                                    <div id="COUNTDOWN_ITEM5" className="ladi-element">
                                      <div className="ladi-countdown-background" />
                                      <div className="ladi-countdown-text">
                                        <span>00</span>
                                      </div>
                                    </div>
                                    <div id="COUNTDOWN_ITEM6" className="ladi-element">
                                      <div className="ladi-countdown-background" />
                                      <div className="ladi-countdown-text">
                                        <span>00</span>
                                      </div>
                                    </div>
                                    <div id="COUNTDOWN_ITEM7" className="ladi-element">
                                      <div className="ladi-countdown-background" />
                                      <div className="ladi-countdown-text">
                                        <span>00</span>
                                      </div>
                                    </div>
                                    <div id="COUNTDOWN_ITEM8" className="ladi-element">
                                      <div className="ladi-countdown-background" />
                                      <div className="ladi-countdown-text">
                                        <span>00</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                                <div id="HEADLINE167" className="ladi-element">
                                  <h3 className="ladi-headline">
                                    : <br />
                                  </h3>
                                </div>
                              </div>
                            </div>
                            <div id="HEADLINE170" className="ladi-element">
                              <h3 className="ladi-headline">ĐẾM NGƯỢC</h3>
                            </div>
                          </div>
                        </div>
                        <div id="HEADLINE173" className="ladi-element">
                          <h3 className="ladi-headline">
                            : <br />
                          </h3>
                        </div>
                        <div id="HEADLINE174" className="ladi-element">
                          <h3 className="ladi-headline">
                            : <br />
                          </h3>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div id="GROUP64" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="IMAGE89" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="HEADLINE117" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.brideInitial} <br />
                  </h3>
                </div>
                <div id="HEADLINE118" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.groomInitial} <br />
                  </h3>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 5: Banner Photo */}
        <div id="SECTION5" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="BOX34" className="ladi-element">
              <div className="ladi-box" />
            </div>
            <div id="BOX45" className="ladi-element">
              <div className="ladi-box" />
            </div>
            <div id="GROUP92" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE164" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline" >
                    &amp; <br />
                  </h3>
                </div>
                <div id="GROUP91" className="ladi-element">
                  <div className="ladi-group">
                    <div id="HEADLINE165" className="ladi-element ladi-animation-hidden">
                      <p className="ladi-headline name-in-image" style={{bottom: 25}}>
                        {WEDDING_DATA.groomShort.toUpperCase()}
                        <br />
                      </p>
                    </div>
                    <div id="HEADLINE166" className="ladi-element ladi-animation-hidden">
                      <h3 className="ladi-headline name-in-image" style={{top: 25}}>
                        {WEDDING_DATA.brideShort.toUpperCase()} <br />
                      </h3>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 15: Bride & Groom Intro */}
        <div id="SECTION15" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE93" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE94" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="HEADLINE126" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                KÍNH MỜI THAM DỰ <br />
                LỄ THÀNH HÔN CỦA CHÚNG TÔi <br />
              </h3>
            </div>
            <div id="BOX31" className="ladi-element ladi-animation-hidden">
              <div className="ladi-box" />
            </div>
            <div id="BOX32" className="ladi-element ladi-animation-hidden">
              <div className="ladi-box" />
            </div>
            <div id="GROUP74" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE139" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline">
                    Cô dâu <br />
                  </h3>
                </div>
                <div id="HEADLINE140" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.brideShort} <br />
                  </h3>
                </div>
              </div>
            </div>
            <div id="GROUP75" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE141" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline">
                    Chú rể <br />
                  </h3>
                </div>
                <div id="HEADLINE142" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.groomShort} <br />
                  </h3>
                </div>
              </div>
            </div>
            <div id="HEADLINE144" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                Có những cuộc gặp gỡ tưởng chừng như một cơn gió thoảng, nhưng hoá ra lại là định
                mệnh neo đậu cả một đời người. Tình yêu của chúng tôi bắt đầu như thế - lặng lẽ, dần
                lớn lên và bền bỉ qua từng nhịp đập của thời gian. <br />
                <br />
                Chúng tôi đã cùng nhau trưởng thành, gìn giữ và nuôi dưỡng một tình yêu trọn vẹn, để
                hôm nay, trang nghiêm bước vào dấu mốc thiêng liêng của cuộc đời mình. <br />
              </h3>
            </div>
          </div>
        </div>

        {/* SECTION 2: Family Photo */}
        <div id="SECTION2" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE23" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 3: Main Invitation Details */}
        <div id="SECTION3" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE24" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="IMAGE25" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
            <div id="GROUP7" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE5" className="ladi-element">
                  <h3 className="ladi-headline">
                    Nhà trai <br />
                  </h3>
                </div>
                <div id="HEADLINE6" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.groomParents.father} <br />
                    {WEDDING_DATA.groomParents.mother} <br />
                    <span
                      style={{
                        fontSize: '11px',
                        lineHeight: 1.5,
                        display: 'inline-block',
                        marginTop: '2px',
                      }}
                    >
                      {WEDDING_DATA.groomParents.address}
                    </span>
                  </h3>
                </div>
              </div>
            </div>
            <div id="HEADLINE9" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                TRÂN TRỌNG KÍNH MỜI <br />
                <b
                  ref={guestNameRef}
                  className="bold"
                  style={{
                    fontSize: `${guestFontSize}px`,
                    whiteSpace: 'nowrap',
                    display: 'inline-block',
                    maxWidth: '100%',
                    minWidth: '220px',
                    padding: '0 8px 1px',
                    margin: '2px 0 6px',
                    lineHeight: 1.35,
                    borderBottom: '1.5px dotted rgba(109, 123, 64, 0.75)',
                  }}
                >
                  {guestName}
                </b>{' '}
                <br />
                TỚI DỰ BỮA CƠM THÂN MẬT CHUNG VUI CÙNG GIA ĐÌNH CHÚNG TÔI
              </h3>
            </div>
            <div id="HEADLINE10" className="ladi-element ladi-animation-hidden">
              <p className="ladi-headline">{WEDDING_DATA.groomShort.toUpperCase()}</p>
            </div>
            <div id="HEADLINE11" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{WEDDING_DATA.brideShort.toUpperCase()}</h3>
            </div>
            <div id="HEADLINE12" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">&amp;</h3>
            </div>
            <div id="GROUP12" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE13" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.dayWithTime} <br />
                  </h3>
                </div>
                <div id="GROUP11" className="ladi-element">
                  <div className="ladi-group">
                    <div id="GROUP9" className="ladi-element">
                      <div className="ladi-group">
                        <div id="LINE1" className="ladi-element">
                          <div className="ladi-line">
                            <div className="ladi-line-container" />
                          </div>
                        </div>
                        <div id="LINE2" className="ladi-element">
                          <div className="ladi-line">
                            <div className="ladi-line-container" />
                          </div>
                        </div>
                        <div id="HEADLINE14" className="ladi-element">
                          <h3 className="ladi-headline">
                            {WEDDING_DATA.monthLower} <br />
                          </h3>
                        </div>
                      </div>
                    </div>
                    <div id="GROUP10" className="ladi-element">
                      <div className="ladi-group">
                        <div id="LINE3" className="ladi-element">
                          <div className="ladi-line">
                            <div className="ladi-line-container" />
                          </div>
                        </div>
                        <div id="LINE4" className="ladi-element">
                          <div className="ladi-line">
                            <div className="ladi-line-container" />
                          </div>
                        </div>
                        <div id="HEADLINE15" className="ladi-element">
                          <h3 className="ladi-headline">
                            {WEDDING_DATA.yearText} <br />
                          </h3>
                        </div>
                      </div>
                    </div>
                    <div id="HEADLINE16" className="ladi-element">
                      <h3 className="ladi-headline">
                        {WEDDING_DATA.day} <br />
                      </h3>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div id="HEADLINE17" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                {WEDDING_DATA.lunarDate} <br />
              </h3>
            </div>
            <div id="HEADLINE18" className="ladi-element">
              <h3 className="ladi-headline">
                Tổ chức tại <br />
              </h3>
            </div>
            <div id="HEADLINE19" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">{venueTitleText}</h3>
            </div>
            <div id="HEADLINE20" className="ladi-element">
              <h3 className="ladi-headline">
                {venueAddressText} <br />
              </h3>
            </div>
            <a
              href={venueMapsUrl}
              target="_blank"
              rel="noreferrer"
              id="GROUP13"
              className="ladi-element ladi-animation-hidden"
            >
              <div className="ladi-group">
                <div id="IMAGE26" className="ladi-element">
                  <div className="ladi-image">
                    <div className="ladi-image-background" />
                  </div>
                </div>
                <div id="HEADLINE21" className="ladi-element">
                  <h3 className="ladi-headline">
                    Chỉ đường <br />
                  </h3>
                </div>
              </div>
            </a>
            <div id="GROUP6" className="ladi-element ladi-animation-hidden">
              <div className="ladi-group">
                <div id="HEADLINE7" className="ladi-element">
                  <h3 className="ladi-headline">
                    Nhà gái <br />
                  </h3>
                </div>
                <div id="HEADLINE8" className="ladi-element">
                  <h3 className="ladi-headline">
                    {WEDDING_DATA.brideParents.father} <br />
                    {WEDDING_DATA.brideParents.mother} <br />
                    <span
                      style={{
                        fontSize: '11px',
                        lineHeight: 1.5,
                        display: 'inline-block',
                        marginTop: '2px',
                      }}
                    >
                      {WEDDING_DATA.brideParents.address}
                    </span>
                  </h3>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 7: December 2026 Calendar */}
        <div id="SECTION7" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="BOX43" className="ladi-element">
              <div className="ladi-box" />
            </div>
            <div id="GROUP32" className="ladi-element">
              <div className="ladi-group">
                <div id="HEADLINE32" className="ladi-element ladi-animation-hidden">
                  <h3 className="ladi-headline" style={{ whiteSpace: 'nowrap' }}>
                    Tháng 12
                  </h3>
                </div>
                <div id="GROUP22" className="ladi-element">
                  <div className="ladi-group">
                    <div id="HEADLINE33" className="ladi-element">
                      <h3 className="ladi-headline">T2</h3>
                    </div>
                    <div id="HEADLINE34" className="ladi-element">
                      <h3 className="ladi-headline">T3</h3>
                    </div>
                    <div id="HEADLINE35" className="ladi-element">
                      <h3 className="ladi-headline">T4</h3>
                    </div>
                    <div id="HEADLINE36" className="ladi-element">
                      <h3 className="ladi-headline">T5</h3>
                    </div>
                    <div id="HEADLINE37" className="ladi-element">
                      <h3 className="ladi-headline">T6</h3>
                    </div>
                    <div id="HEADLINE38" className="ladi-element">
                      <h3 className="ladi-headline">T7</h3>
                    </div>
                    <div id="HEADLINE39" className="ladi-element">
                      <h1 className="ladi-headline">CN</h1>
                    </div>
                  </div>
                </div>
                {CALENDAR_ROWS.map((row) => (
                  <div key={row.groupId} id={row.groupId} className="ladi-element">
                    <div className="ladi-group">
                      {row.days.map((item) => {
                        const Tag = item.tag as 'h1' | 'h3'
                        return (
                          <div key={item.id} id={item.id} className="ladi-element">
                            <Tag className="ladi-headline">{item.day}</Tag>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div id="IMAGE99" className="ladi-element ladi-animation-hidden">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 8: Paper Background Spacer */}
        <div id="SECTION8" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE52" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 17: Photo Gallery */}
        <div id="SECTION17" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="GALLERY3" className="ladi-element">
              <div className="ladi-gallery ladi-gallery-bottom">
                <div className="ladi-gallery-view">
                  <div className="ladi-gallery-view-arrow ladi-gallery-view-arrow-left opacity-0" />
                  <div className="ladi-gallery-view-arrow ladi-gallery-view-arrow-right opacity-0" />
                  {GALLERY_INDICES.map((idx) => (
                    <div
                      key={idx}
                      className={`ladi-gallery-view-item${idx === 0 ? ' selected' : ''}`}
                      data-index={idx}
                    />
                  ))}
                </div>
                <div className="ladi-gallery-control">
                  <div className="ladi-gallery-control-box">
                    {GALLERY_INDICES.map((idx) => (
                      <div
                        key={idx}
                        className={`ladi-gallery-control-item${idx === 0 ? ' selected' : ''}`}
                        data-index={idx}
                      />
                    ))}
                  </div>
                  <div className="ladi-gallery-control-arrow ladi-gallery-control-arrow-left opacity-0" />
                  <div className="ladi-gallery-control-arrow ladi-gallery-control-arrow-right opacity-0" />
                </div>
              </div>
            </div>
            <div id="BOX2" className="ladi-element">
              <div className="ladi-box" />
            </div>
          </div>
        </div>

        {/* SECTION 19: Paper Background Spacer */}
        <div id="SECTION19" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="IMAGE121" className="ladi-element">
              <div className="ladi-image">
                <div className="ladi-image-background" />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 18: Thank You Footer */}
        <div id="SECTION18" className="ladi-section">
          <div className="ladi-section-background" />
          <div className="ladi-container">
            <div id="BOX26" className="ladi-element">
              <div className="ladi-box ladi-transition" />
            </div>
            <div id="HEADLINE92" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">
                Cảm ơn bạn đã dành tình cảm cho chúng mình! <br />
                Sự hiện diện của bạn chính là món quà ý nghĩa nhất, <br />
                và chúng mình vô cùng trân quý khi được cùng bạn chia sẻ <br />
                niềm hạnh phúc trong ngày trọng đại này. <br />
              </h3>
            </div>
            <div id="HEADLINE94" className="ladi-element ladi-animation-hidden">
              <h3 className="ladi-headline">Thank you</h3>
            </div>
          </div>
        </div>
      </div>

      <div id="backdrop-popup" className="backdrop-popup" />
      <div id="backdrop-dropbox" className="backdrop-dropbox" />
      <div id="lightbox-screen" className="lightbox-screen" />
    </>
  )
}
