import React, { useState } from 'react';
import { WEDDING_DATA, type WishItem } from '../data/weddingData';
import { QrPlaceholderSvg } from './BotanicalDecor';

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '♥';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const QUICK_EMOJIS = ['💐', '❤️', '🥂', '💍', '✨', '🎉', '🌸', '🥰'];

interface WishesModalProps {
  open: boolean;
  onClose: () => void;
  wishes: WishItem[];
  onAddWish: (name: string, message: string) => void;
}

export const WishesModal: React.FC<WishesModalProps> = ({
  open,
  onClose,
  wishes,
  onAddWish,
}) => {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) {
      setError('Vui lòng nhập tên và lời chúc của bạn nhé!');
      return;
    }
    onAddWish(name.trim(), message.trim());
    setName('');
    setMessage('');
    setError('');
    setShowSuggestions(false);
    setShowEmojis(false);
  };

  return (
    <div
      className="modal-backdrop wishes-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Sổ lưu bút lời chúc"
      onClick={onClose}
    >
      <div className="wishes-shell" onClick={(e) => e.stopPropagation()}>
        {/* Scrollable feed of guest wishes */}
        <div className="wishes-feed">
          {wishes.map((w) => (
            <div key={w.id} className="wish-card">
              <div
                className="wish-avatar"
                style={{ backgroundColor: w.avatarColor }}
              >
                {getInitials(w.name)}
              </div>
              <div className="wish-body">
                <div className="wish-meta">
                  <span className="wish-author">{w.name}</span>
                  <span className="wish-time">{formatRelativeTime(w.createdAt)}</span>
                </div>
                <p className="wish-text">{w.message}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Docked bottom sheet form */}
        <form className="wishes-sheet" onSubmit={handleSubmit}>
          <div className="wishes-sheet-header">
            <div className="wishes-sheet-title">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="#7B1E2B" aria-hidden="true">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
              <span>Gửi lời chúc</span>
            </div>
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="Đóng"
            >
              ×
            </button>
          </div>

          <input
            id="wish-guest-name"
            name="wishGuestName"
            type="text"
            className="sheet-input"
            placeholder="Tên của bạn"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
          />

          <div className="sheet-textarea-wrap">
            <textarea
              id="wish-guest-message"
              name="wishGuestMessage"
              className="sheet-textarea"
              rows={3}
              placeholder="Lời chúc của bạn"
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError('');
              }}
            />
            <div className="sheet-textarea-tools">
              <button
                type="button"
                className={`tool-icon-btn ${showSuggestions ? 'active' : ''}`}
                title="Gợi ý lời chúc"
                onClick={() => {
                  setShowSuggestions((v) => !v);
                  setShowEmojis(false);
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.74V16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-1.26A7 7 0 0 0 12 2z" />
                </svg>
              </button>
              <button
                type="button"
                className={`tool-icon-btn ${showEmojis ? 'active' : ''}`}
                title="Chèn biểu tượng cảm xúc"
                onClick={() => {
                  setShowEmojis((v) => !v);
                  setShowSuggestions(false);
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                  <line x1="9" y1="9" x2="9.01" y2="9" strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="15" y1="9" x2="15.01" y2="9" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>

          {showSuggestions && (
            <div className="quick-suggestions">
              {WEDDING_DATA.quickWishes.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => {
                    setMessage(q);
                    setShowSuggestions(false);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {showEmojis && (
            <div className="emoji-picker-row">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className="emoji-btn"
                  onClick={() => setMessage((prev) => `${prev}${em}`)}
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {error && <p className="sheet-error">{error}</p>}

          <button type="submit" className="burgundy-submit-btn full-width">
            Gửi Lời Chúc
          </button>
        </form>
      </div>
    </div>
  );
};

interface NavMenuModalProps {
  open: boolean;
  onClose: () => void;
  activeSection: string;
  onSelectSection: (id: string) => void;
}

export const NavMenuModal: React.FC<NavMenuModalProps> = ({
  open,
  onClose,
  activeSection,
  onSelectSection,
}) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop nav-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Điều hướng các mục"
      onClick={onClose}
    >
      <div className="nav-menu-card" onClick={(e) => e.stopPropagation()}>
        <ul className="nav-menu-list">
          {WEDDING_DATA.sections.map((sec) => (
            <li key={sec.id}>
              <button
                type="button"
                className={`nav-menu-item ${activeSection === sec.id ? 'active' : ''}`}
                onClick={() => {
                  onSelectSection(sec.id);
                  onClose();
                }}
              >
                {sec.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

interface GiftModalProps {
  open: boolean;
  onClose: () => void;
}

export const GiftModal: React.FC<GiftModalProps> = ({ open, onClose }) => {
  const [copiedAcc, setCopiedAcc] = useState<string | null>(null);

  if (!open) return null;

  const handleCopy = async (acc: string) => {
    try {
      await navigator.clipboard.writeText(acc);
      setCopiedAcc(acc);
      window.setTimeout(() => setCopiedAcc(null), 2200);
    } catch {
      setCopiedAcc(acc);
      window.setTimeout(() => setCopiedAcc(null), 2200);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Mừng cưới"
      onClick={onClose}
    >
      <div className="gift-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="gift-modal-header">
          <h3>Mừng Cưới</h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            ×
          </button>
        </div>
        <p className="gift-modal-sub">
          Cảm ơn tình cảm và những lời chúc tốt đẹp của bạn dành cho chúng mình!
        </p>

        <div className="gift-accounts-grid">
          {WEDDING_DATA.bankAccounts.map((acc, idx) => (
            <div key={acc.accountNumber} className="gift-account-card">
              <span className="gift-role-tag">{acc.role}</span>
              <div className="gift-qr-wrap">
                <QrPlaceholderSvg seed={idx + 1} />
              </div>
              <p className="gift-owner">{acc.owner}</p>
              <p className="gift-bank">
                {acc.bankName} · {acc.branch}
              </p>
              <p className="gift-number">{acc.accountNumber}</p>
              <button
                type="button"
                className="copy-acc-btn"
                onClick={() => void handleCopy(acc.accountNumber)}
              >
                {copiedAcc === acc.accountNumber ? 'Đã sao chép ✓' : 'Sao chép STK'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface LightboxModalProps {
  index: number | null;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  index,
  onClose,
  onChangeIndex,
}) => {
  if (index === null) return null;
  const photos = WEDDING_DATA.photos.album;
  const current = photos[index];
  if (!current) return null;

  const goPrev = () => onChangeIndex((index - 1 + photos.length) % photos.length);
  const goNext = () => onChangeIndex((index + 1) % photos.length);

  return (
    <div
      className="modal-backdrop lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh album"
      onClick={onClose}
    >
      <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="lightbox-close"
          onClick={onClose}
          aria-label="Đóng"
        >
          ×
        </button>
        <img src={current.src} alt={current.alt} className="lightbox-img" />
        <div className="lightbox-controls">
          <button type="button" onClick={goPrev} aria-label="Ảnh trước">
            ‹
          </button>
          <span>
            {index + 1} / {photos.length}
          </span>
          <button type="button" onClick={goNext} aria-label="Ảnh tiếp theo">
            ›
          </button>
        </div>
      </div>
    </div>
  );
};
