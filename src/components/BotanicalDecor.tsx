import React from 'react';

interface SprigProps {
  className?: string;
  flipX?: boolean;
  flipY?: boolean;
}

/**
 * Watercolor-inspired white 5-petal blossom & sage-leaf botanical sprig
 * matching the "Enduring Grace" template aesthetic.
 */
export const FloralSprig: React.FC<SprigProps> = ({
  className = '',
  flipX = false,
  flipY = false,
}) => {
  const transform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;
  return (
    <svg
      viewBox="0 0 180 170"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ transform }}
      aria-hidden="true"
    >
      {/* Soft sage watercolor leaves */}
      <g opacity="0.88">
        <path
          d="M28 148 C46 116, 78 86, 128 46"
          stroke="#6A8570"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M44 128 C20 112, 16 86, 36 74 C52 84, 54 110, 44 128Z"
          fill="#8FA995"
          fillOpacity="0.62"
        />
        <path
          d="M66 104 C44 82, 46 50, 72 42 C86 58, 84 86, 66 104Z"
          fill="#7A9580"
          fillOpacity="0.58"
        />
        <path
          d="M84 94 C112 90, 140 98, 152 118 C130 128, 100 118, 84 94Z"
          fill="#A3B8A6"
          fillOpacity="0.65"
        />
        <path
          d="M104 68 C118 42, 144 28, 164 38 C156 60, 130 74, 104 68Z"
          fill="#7A9580"
          fillOpacity="0.52"
        />
        <path
          d="M52 134 C76 128, 106 138, 118 156 C94 162, 66 152, 52 134Z"
          fill="#97B09C"
          fillOpacity="0.56"
        />
        {/* Delicate eucalyptus twigs */}
        <path
          d="M90 80 C94 52, 108 32, 124 18"
          stroke="#7A9580"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <ellipse cx="126" cy="20" rx="8" ry="5" transform="rotate(-35 126 20)" fill="#A3B8A6" fillOpacity="0.7" />
        <ellipse cx="108" cy="36" rx="7" ry="4.5" transform="rotate(-55 108 36)" fill="#8FA995" fillOpacity="0.65" />
      </g>

      {/* Main White 5-Petal Blossom */}
      <g transform="translate(78, 84)">
        {[0, 72, 144, 216, 288].map((deg) => (
          <ellipse
            key={deg}
            cx="0"
            cy="-16"
            rx="11"
            ry="15"
            transform={`rotate(${deg})`}
            fill="#FFFFFF"
            fillOpacity="0.95"
            stroke="#E7DFD2"
            strokeWidth="0.9"
          />
        ))}
        <circle cx="0" cy="0" r="6.2" fill="#F2C94C" />
        <circle cx="-1.5" cy="-1.5" r="2.2" fill="#FFE699" />
      </g>

      {/* Secondary Smaller White Blossom */}
      <g transform="translate(122, 56) scale(0.72)">
        {[18, 90, 162, 234, 306].map((deg) => (
          <ellipse
            key={deg}
            cx="0"
            cy="-15"
            rx="10"
            ry="14"
            transform={`rotate(${deg})`}
            fill="#FFFFFF"
            fillOpacity="0.92"
            stroke="#E7DFD2"
            strokeWidth="0.9"
          />
        ))}
        <circle cx="0" cy="0" r="5.5" fill="#F2C94C" />
      </g>

      {/* Small Bud */}
      <g transform="translate(46, 118) scale(0.5)">
        {[0, 72, 144, 216, 288].map((deg) => (
          <ellipse
            key={deg}
            cx="0"
            cy="-14"
            rx="9.5"
            ry="13"
            transform={`rotate(${deg})`}
            fill="#FFFDF9"
            fillOpacity="0.9"
            stroke="#E7DFD2"
            strokeWidth="1"
          />
        ))}
        <circle cx="0" cy="0" r="5" fill="#F2C94C" />
      </g>
    </svg>
  );
};

/**
 * Centered horizontal vintage botanical flourish divider
 */
export const HorizontalFlourish: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    viewBox="0 0 220 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <line x1="10" y1="14" x2="78" y2="14" stroke="#08230C" strokeWidth="0.8" strokeOpacity="0.55" />
    <line x1="142" y1="14" x2="210" y2="14" stroke="#08230C" strokeWidth="0.8" strokeOpacity="0.55" />
    <path
      d="M84 14 C92 7, 102 7, 110 14 C102 21, 92 21, 84 14Z"
      stroke="#08230C"
      strokeWidth="0.95"
      fill="#A3B8A6"
      fillOpacity="0.35"
    />
    <path
      d="M136 14 C128 7, 118 7, 110 14 C118 21, 128 21, 136 14Z"
      stroke="#08230C"
      strokeWidth="0.95"
      fill="#A3B8A6"
      fillOpacity="0.35"
    />
    <circle cx="110" cy="14" r="2.8" fill="#08230C" />
    <circle cx="78" cy="14" r="1.5" fill="#08230C" fillOpacity="0.6" />
    <circle cx="142" cy="14" r="1.5" fill="#08230C" fillOpacity="0.6" />
  </svg>
);

/**
 * Small horizontal botanical leaf sprig for the Thank You footer
 */
export const FooterBotanicalSprig: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    viewBox="0 0 180 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M22 26 C56 18, 124 18, 158 26"
      stroke="#6A8570"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
    <ellipse cx="48" cy="18" rx="11" ry="4.5" transform="rotate(-20 48 18)" fill="#8FA995" fillOpacity="0.65" />
    <ellipse cx="64" cy="30" rx="10" ry="4.2" transform="rotate(18 64 30)" fill="#A3B8A6" fillOpacity="0.65" />
    <ellipse cx="132" cy="18" rx="11" ry="4.5" transform="rotate(20 132 18)" fill="#8FA995" fillOpacity="0.65" />
    <ellipse cx="116" cy="30" rx="10" ry="4.2" transform="rotate(-18 116 30)" fill="#A3B8A6" fillOpacity="0.65" />
    <g transform="translate(90, 22) scale(0.55)">
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          cx="0"
          cy="-14"
          rx="9"
          ry="13"
          transform={`rotate(${deg})`}
          fill="#FFFFFF"
          stroke="#DED5C6"
          strokeWidth="1"
        />
      ))}
      <circle cx="0" cy="0" r="5" fill="#F2C94C" />
    </g>
  </svg>
);

/**
 * Solid classic heart icon used in Calendar highlight & Dress Code swatches
 */
export const HeartIcon: React.FC<{
  fill: string;
  stroke?: string;
  className?: string;
}> = ({ fill, stroke = 'none', className = '' }) => (
  <svg
    viewBox="0 0 36 34"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M18 31.2C18 31.2 3.5 22.1 3.5 11.4C3.5 6.4 7.3 2.8 11.8 2.8C14.7 2.8 16.9 4.4 18 6.4C19.1 4.4 21.3 2.8 24.2 2.8C28.7 2.8 32.5 6.4 32.5 11.4C32.5 22.1 18 31.2 18 31.2Z"
      fill={fill}
      stroke={stroke}
      strokeWidth={stroke !== 'none' ? '1.3' : '0'}
    />
  </svg>
);

/**
 * Illustrated pastel round wedding gift box with ribbon bow
 */
export const GiftBoxIllustration: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    viewBox="0 0 170 170"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Ground shadow */}
    <ellipse cx="85" cy="148" rx="52" ry="10" fill="#08230C" fillOpacity="0.1" />

    {/* Round gift box body */}
    <path
      d="M36 74 H134 V126 C134 139 112 146 85 146 C58 146 36 139 36 126 V74 Z"
      fill="#F7E8D8"
      stroke="#C9B39B"
      strokeWidth="1.5"
    />
    {/* Subtle shading */}
    <path
      d="M110 74 H134 V126 C134 136 121 142 104 145 V74 Z"
      fill="#EBD5BE"
      fillOpacity="0.45"
    />

    {/* Vertical ribbon on body */}
    <rect x="75" y="74" width="20" height="72" fill="#8EA894" />
    <rect x="82" y="74" width="6" height="72" fill="#A9C0AE" fillOpacity="0.6" />

    {/* Round lid */}
    <rect
      x="30"
      y="56"
      width="110"
      height="24"
      rx="10"
      fill="#FFF9F0"
      stroke="#C9B39B"
      strokeWidth="1.5"
    />
    <rect x="74" y="56" width="22" height="24" fill="#7A9580" />

    {/* Ribbon bow loops */}
    <path
      d="M85 56 C66 44, 46 36, 52 24 C58 14, 78 28, 85 52 Z"
      fill="#8EA894"
      stroke="#6B8571"
      strokeWidth="1.2"
    />
    <path
      d="M85 56 C104 44, 124 36, 118 24 C112 14, 92 28, 85 52 Z"
      fill="#8EA894"
      stroke="#6B8571"
      strokeWidth="1.2"
    />
    {/* Ribbon tails */}
    <path
      d="M78 58 L60 76 L69 78 L82 62 Z"
      fill="#7A9580"
    />
    <path
      d="M92 58 L110 76 L101 78 L88 62 Z"
      fill="#7A9580"
    />
    {/* Center bow knot */}
    <circle cx="85" cy="54" r="7" fill="#6B8571" />

    {/* Delicate sparkle stars */}
    <path d="M24 44 L26 38 L28 44 L34 46 L28 48 L26 54 L24 48 L18 46 Z" fill="#D5B263" />
    <path d="M142 36 L143.5 32 L145 36 L149 37.5 L145 39 L143.5 43 L142 39 L138 37.5 Z" fill="#D5B263" />
  </svg>
);

/**
 * Clean decorative QR code SVG for the Wedding Gift modal
 */
export const QrPlaceholderSvg: React.FC<{ seed?: number }> = ({ seed = 1 }) => {
  const cells: [number, number][] = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const inTopLeft = r < 4 && c < 4;
      const inTopRight = r < 4 && c > 6;
      const inBottomLeft = r > 6 && c < 4;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      if ((r * 7 + c * 13 + seed * 5) % 3 !== 0) {
        cells.push([c, r]);
      }
    }
  }

  return (
    <svg viewBox="0 0 130 130" className="gift-qr-svg" aria-label="Mã QR ngân hàng">
      <rect width="130" height="130" rx="8" fill="#FFFFFF" />
      {/* Finder patterns */}
      {[
        [10, 10],
        [86, 10],
        [10, 86],
      ].map(([x, y], i) => (
        <g key={i} transform={`translate(${x}, ${y})`}>
          <rect width="34" height="34" rx="4" fill="none" stroke="#08230C" strokeWidth="4" />
          <rect x="9" y="9" width="16" height="16" rx="2" fill="#08230C" />
        </g>
      ))}
      {/* Data modules */}
      {cells.map(([c, r]) => (
        <rect
          key={`${c}-${r}`}
          x={10 + c * 10}
          y={10 + r * 10}
          width="7.5"
          height="7.5"
          rx="1.5"
          fill="#08230C"
        />
      ))}
    </svg>
  );
};
