import { useEffect, useMemo, useState } from 'react';
import './App.css';
import { WEDDING_DATA, type WishItem } from './data/weddingData';
import {
  FloralSprig,
  FooterBotanicalSprig,
  HeartIcon,
  HorizontalFlourish,
} from './components/BotanicalDecor';
import {
  LightboxModal,
  WishesModal,
} from './components/Modals';

const WISHES_STORAGE_KEY = 'enduring-grace-wishes-v1';
const AVATAR_PALETTE = ['#DCE8DF', '#F3DFD6', '#E8E2D0', '#D9E4EC', '#EBDCE8'];

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function buildCalendarDays(year: number, monthIndex: number): (number | null)[] {
  const firstDay = new Date(year, monthIndex, 1).getDay(); // 0=Sun..6=Sat
  const mondayOffset = (firstDay + 6) % 7; // Convert to Mon=0..Sun=6
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < mondayOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function App() {
  const [wishes, setWishes] = useState<WishItem[]>(() => {
    try {
      const saved = localStorage.getItem(WISHES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WishItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to defaults
    }
    return WEDDING_DATA.initialWishes;
  });

  const [toastIndex, setToastIndex] = useState(0);
  const [wishesOpen, setWishesOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const calendarCells = useMemo(
    () => buildCalendarDays(WEDDING_DATA.calendar.year, WEDDING_DATA.calendar.monthIndex),
    []
  );

  // Rotate top floating wishes toast
  useEffect(() => {
    if (wishes.length <= 1) return;
    const id = window.setInterval(() => {
      setToastIndex((prev) => (prev + 1) % wishes.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [wishes.length]);

  // Close open modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWishesOpen(false);
        setLightboxIndex(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Scroll-reveal observer
  useEffect(() => {
    const revealEls = document.querySelectorAll('.reveal');
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => revealObserver.observe(el));

    return () => {
      revealObserver.disconnect();
    };
  }, []);

  const handleAddWish = (name: string, message: string) => {
    const nextWish: WishItem = {
      id: `w-${Date.now()}`,
      name,
      message,
      createdAt: Date.now(),
      avatarColor: AVATAR_PALETTE[wishes.length % AVATAR_PALETTE.length],
    };
    const updated = [nextWish, ...wishes];
    setWishes(updated);
    setToastIndex(0);
    try {
      localStorage.setItem(WISHES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  };

  const currentToast = wishes[toastIndex % wishes.length];
  const { groom, bride, ceremony, reception, photos } = WEDDING_DATA;

  return (
    <div className="invitation-viewport">
      <main className="invitation-card">
        {/* Top Floating Wishes Toast */}
        {currentToast && !wishesOpen && (
          <div
            key={currentToast.id}
            className="floating-wish-toast"
            role="button"
            tabIndex={0}
            onClick={() => setWishesOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setWishesOpen(true);
            }}
          >
            <HeartIcon fill="#7B1E2B" className="floating-wish-toast-heart" />
            <p className="floating-wish-toast-text">
              <strong>{currentToast.name}:</strong>
              {currentToast.message}
            </p>
          </div>
        )}

        {/* ================================================================
            SECTION 1: HERO (Home)
            ================================================================ */}
        <section id="home" className="hero-section">
          <div className="hero-dome">
            <div className="flanked-heading">
              <span className="hairline" />
              <span>ĐÁM CƯỚI CỦA</span>
              <span className="hairline" />
            </div>

            <div className="hero-names-row">
              <div className="hero-person">
                <span className="hero-role">Chú rể</span>
                <span className="hero-name">{groom.shortName}</span>
              </div>

              <div className="hero-emblem-oval" aria-label="Song Hỷ">
                囍
              </div>

              <div className="hero-person">
                <span className="hero-role">Cô dâu</span>
                <span className="hero-name">{bride.shortName}</span>
              </div>
            </div>
          </div>

          <div className="hero-photo-stage reveal is-visible">
            <FloralSprig className="hero-sprig-top-left" />

            <div className="hero-arch-frame">
              <img
                src={photos.hero}
                alt={`${groom.shortName} & ${bride.shortName}`}
                className="hero-arch-img"
              />
              <div className="hero-arch-scrim" />
              <p className="hero-script-overlay">
                Love
                <br />
                never fails
              </p>
            </div>

            <FloralSprig className="hero-sprig-bottom-right" flipX flipY />
          </div>
        </section>

        {/* ================================================================
            SECTION 2: FAMILY INFO & COUPLE ANNOUNCEMENT (Couple)
            ================================================================ */}
        <section id="couple" className="couple-section reveal">
          <div className="flanked-heading">
            <span className="hairline" />
            <span>THÔNG TIN LỄ CƯỚI</span>
            <span className="hairline" />
          </div>

          <div className="family-grid">
            <div className="family-col">
              <p className="family-label">{groom.parentsLabel}</p>
              <p className="family-parent">{groom.father}</p>
              <p className="family-parent">{groom.mother}</p>
              <p className="family-address">{groom.address}</p>
              <div className="family-child-block">
                <p className="family-child-role">Chú rể</p>
                <p className="family-child-name">{groom.fullName}</p>
              </div>
            </div>

            <div className="family-divider" aria-hidden="true" />

            <div className="family-col">
              <p className="family-label">{bride.parentsLabel}</p>
              <p className="family-parent">{bride.father}</p>
              <p className="family-parent">{bride.mother}</p>
              <p className="family-address">{bride.address}</p>
              <div className="family-child-block">
                <p className="family-child-role">Cô dâu</p>
                <p className="family-child-name">{bride.fullName}</p>
              </div>
            </div>
          </div>

          <HorizontalFlourish className="flourish-svg" />

          <p className="announcement-kicker">TRÂN TRỌNG THÔNG BÁO</p>
          <p className="announcement-sub">LỄ THÀNH HÔN CỦA HAI CHÚNG TÔI</p>

          <div className="couple-formal-stack">
            <h1 className="formal-name">{groom.fullName}</h1>
            <p className="formal-position">{groom.position}</p>
            <span className="formal-ampersand" aria-hidden="true">
              &amp;
            </span>
            <h1 className="formal-name">{bride.fullName}</h1>
            <p className="formal-position">{bride.position}</p>
          </div>
        </section>

        {/* ================================================================
            SECTION 3: CEREMONY & RECEPTION SCHEDULE (Schedule)
            ================================================================ */}
        <section id="schedule" className="schedule-section">
          {/* Part A: Lễ Thành Hôn */}
          <div className="schedule-block reveal">
            <p className="schedule-kicker">{ceremony.heading}</p>

            <div className="date-lockup">
              <span className="date-lockup-side">{ceremony.dayOfWeek}</span>
              <span className="date-lockup-pipe" />
              <span className="date-lockup-day">{ceremony.day}</span>
              <span className="date-lockup-pipe" />
              <span className="date-lockup-side">{ceremony.month}</span>
            </div>

            <p className="lunar-date">{ceremony.lunarDate}</p>

            <h3 className="venue-title">{ceremony.venueTitle}</h3>
            <p className="venue-address">{ceremony.venueAddress}</p>

            <a
              href={ceremony.mapUrl}
              target="_blank"
              rel="noreferrer"
              className="forest-pill-btn"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10z" />
                <circle cx="12" cy="11" r="2.2" />
              </svg>
              <span>Xem vị trí</span>
            </a>
          </div>

          {/* Full-width Deep Forest Green "Save the Date" Triptych Banner */}
          <div className="save-date-banner reveal">
            <div className="triptych-row">
              <div className="triptych-side">
                <img src={photos.triptychLeft} alt="Ảnh cưới 1" />
              </div>
              <div className="triptych-center">
                <img src={photos.triptychCenter} alt="Ảnh cưới chính" />
              </div>
              <div className="triptych-side">
                <img src={photos.triptychRight} alt="Ảnh cưới 3" />
              </div>
            </div>
            <p className="save-date-script">Save the Date</p>
          </div>

          {/* Part B: Tiệc Chúc Mừng */}
          <div className="schedule-block reveal">
            <p className="schedule-kicker">{reception.heading}</p>
            <p className="schedule-time">{reception.time}</p>

            <div className="date-lockup">
              <span className="date-lockup-side">{reception.dayOfWeek}</span>
              <span className="date-lockup-pipe" />
              <span className="date-lockup-day">{reception.day}</span>
              <span className="date-lockup-pipe" />
              <span className="date-lockup-side">{reception.month}</span>
            </div>

            <p className="lunar-date">{reception.lunarDate}</p>

            <h3 className="venue-title">{reception.venueTitle}</h3>
            <p className="venue-address">{reception.venueAddress}</p>

            <div className="map-frame-wrap">
              <iframe
                title="Bản đồ địa điểm tổ chức tiệc cưới"
                src={reception.mapEmbedUrl}
                className="map-iframe"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
            <a
              href={reception.mapUrl}
              target="_blank"
              rel="noreferrer"
              className="map-open-link"
            >
              Mở trong Maps ↗
            </a>
          </div>
        </section>

        {/* ================================================================
            SECTION 4: PHOTO GALLERY (Album)
            ================================================================ */}
        <section id="album">
          <div className="section-banner">
            <h2>ALBUM ẢNH</h2>
          </div>

          <div className="album-grid-wrap reveal">
            {/* Row block 1: Left 2 stacked, Right 1 tall */}
            <div className="album-block-1">
              <div className="album-left-stack">
                <button
                  type="button"
                  className="album-tile square"
                  onClick={() => setLightboxIndex(0)}
                >
                  <img src={photos.album[0].src} alt={photos.album[0].alt} />
                </button>
                <button
                  type="button"
                  className="album-tile square"
                  onClick={() => setLightboxIndex(1)}
                >
                  <img src={photos.album[1].src} alt={photos.album[1].alt} />
                </button>
              </div>
              <button
                type="button"
                className="album-tile tall"
                onClick={() => setLightboxIndex(2)}
              >
                <img src={photos.album[2].src} alt={photos.album[2].alt} />
              </button>
            </div>

            {/* Row block 2: Left landscape + portrait, Right tall portrait */}
            <div className="album-block-2">
              <div className="album-left-stack">
                <button
                  type="button"
                  className="album-tile square"
                  onClick={() => setLightboxIndex(3)}
                >
                  <img src={photos.album[3].src} alt={photos.album[3].alt} />
                </button>
                <button
                  type="button"
                  className="album-tile portrait"
                  onClick={() => setLightboxIndex(4)}
                >
                  <img src={photos.album[4].src} alt={photos.album[4].alt} />
                </button>
              </div>
              <button
                type="button"
                className="album-tile tall"
                onClick={() => setLightboxIndex(5)}
              >
                <img src={photos.album[5].src} alt={photos.album[5].alt} />
              </button>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 5: CALENDAR
            ================================================================ */}
        <section id="calendar">
          <div className="section-banner">
            <h2>CALENDAR</h2>
          </div>

          <div className="calendar-body reveal">
            <p className="calendar-intro">
              ĐỪNG QUÊN DÀNH THỜI GIAN ĐẾN CHUNG VUI CÙNG CHÚNG MÌNH NHÉ!
            </p>

            <div className="calendar-month-header">
              <p className="calendar-script-month">
                {WEDDING_DATA.calendar.monthScript}
              </p>
              <p className="calendar-month-sub">
                {WEDDING_DATA.calendar.monthSubtitle}
              </p>
            </div>

            <div className="calendar-grid">
              {WEEKDAYS.map((day) => (
                <div key={day} className="cal-weekday">
                  {day}
                </div>
              ))}

              {calendarCells.map((day, idx) => {
                const highlights =
                  WEDDING_DATA.calendar.highlightDays ??
                  (WEDDING_DATA.calendar.highlightDay
                    ? [WEDDING_DATA.calendar.highlightDay]
                    : [20]);
                const isWeddingDay = day !== null && highlights.includes(day);
                return (
                  <div
                    key={idx}
                    className={`cal-cell ${isWeddingDay ? 'is-highlight' : ''}`}
                  >
                    {isWeddingDay && (
                      <HeartIcon fill="#08230C" className="cal-heart-bg" />
                    )}
                    {day !== null && <span className="cal-day-num">{day}</span>}
                  </div>
                );
              })}
            </div>

            <FloralSprig className="calendar-sprig-br" flipX />
          </div>
        </section>

        {/* ================================================================
            SECTION 6: THANK YOU FOOTER
            ================================================================ */}
        <section id="thankyou">
          <div className="dresscode-body reveal">
            <HorizontalFlourish className="flourish-svg" />

            <p className="closing-names">
              {groom.shortName} &amp; {bride.shortName}
            </p>
            <p className="closing-thankyou">Thank you!</p>
            <p className="closing-message">
              SỰ HIỆN DIỆN CỦA QUÝ KHÁCH LÀ NIỀM VINH HẠNH CỦA GIA ĐÌNH CHÚNG TÔI!
            </p>

            <FooterBotanicalSprig className="footer-sprig-svg" />
          </div>

          <div className="footer-forest-band" aria-hidden="true" />
        </section>

        {/* Modals */}
        <WishesModal
          open={wishesOpen}
          onClose={() => setWishesOpen(false)}
          wishes={wishes}
          onAddWish={handleAddWish}
        />

        <LightboxModal
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={(next) => setLightboxIndex(next)}
        />
      </main>
    </div>
  );
}

export default App;
