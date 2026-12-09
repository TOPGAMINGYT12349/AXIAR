import React, { useEffect, useState } from 'react';
import type { ThemeId } from '../types/music';
import { normalizeThemeId } from '../utils/themeConfig';

interface AxiarLogoProps {
  variant?: 'icon' | 'lockup';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  previewTheme?: ThemeId;
}

const basePrefix =
  typeof import.meta !== 'undefined' && typeof import.meta.env?.BASE_URL === 'string'
    ? import.meta.env.BASE_URL.replace(/\/+$/, '')
    : '';

export const AXIAR_LOGO_SRC = `${basePrefix}/assets/aistudio/image_9e1e0d89.png`.replace(/^\.\//, './');

function readDomThemeAndFx(): { theme: ThemeId; logoFx: boolean } {
  if (typeof document === 'undefined') {
    return { theme: 'liquid-glass', logoFx: true };
  }
  const root = document.documentElement;
  return {
    theme: normalizeThemeId(root.getAttribute('data-theme')),
    logoFx: root.dataset.logoFx !== 'off',
  };
}

function useActiveThemeFx(previewTheme?: ThemeId): { theme: ThemeId; logoFx: boolean } {
  const [state, setState] = useState<{ theme: ThemeId; logoFx: boolean }>(() =>
    previewTheme ? { theme: previewTheme, logoFx: true } : readDomThemeAndFx()
  );

  useEffect(() => {
    if (previewTheme) {
      setState({ theme: previewTheme, logoFx: true });
      return;
    }
    const sync = () => setState(readDomThemeAndFx());
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-logo-fx'],
    });
    return () => obs.disconnect();
  }, [previewTheme]);

  return state;
}

function getLogoRingClass(theme: ThemeId, logoFx: boolean): string {
  if (!logoFx) {
    return 'ring-1 ring-amber-400/35 shadow-[0_4px_18px_rgba(216,179,94,0.22)]';
  }
  switch (theme) {
    case 'thor-odinforce':
      return 'ring-2 ring-sky-400/80 shadow-[0_0_20px_rgba(56,189,248,0.55),0_0_10px_rgba(250,204,21,0.35)]';
    case 'batman':
      return 'ring-2 ring-[#f5b700]/75 shadow-[0_0_18px_rgba(245,183,0,0.38)]';
    case 'dc-universe':
      return 'ring-2 ring-sky-400/75 shadow-[0_0_18px_rgba(37,99,235,0.5)]';
    case 'marvel-studios':
      return 'ring-2 ring-[#e23636]/80 shadow-[0_0_18px_rgba(226,54,54,0.5)]';
    case 'marvel-ironman':
      return 'ring-2 ring-sky-400/80 shadow-[0_0_18px_rgba(56,189,248,0.55)]';
    case 'marvel-captain':
      return 'ring-2 ring-rose-500/80 shadow-[0_0_16px_rgba(59,130,246,0.45)]';
    case 'marvel-strange':
      return 'ring-2 ring-amber-400/80 shadow-[0_0_18px_rgba(245,158,11,0.5)]';
    case 'marvel-doom':
      return 'ring-2 ring-emerald-400/80 shadow-[0_0_18px_rgba(16,185,129,0.5)]';
    case 'marvel-spiderman':
      return 'ring-2 ring-red-500/80 shadow-[0_0_18px_rgba(239,68,68,0.48)]';
    case 'wednesday':
      return 'ring-2 ring-purple-400/75 shadow-[0_0_18px_rgba(168,85,247,0.45)]';
    case 'king-srk':
      return 'ring-2 ring-yellow-400/85 shadow-[0_0_20px_rgba(234,179,8,0.52)]';
    case 'dune':
      return 'ring-2 ring-amber-500/80 shadow-[0_0_18px_rgba(217,119,6,0.45),0_0_10px_rgba(56,189,248,0.35)]';
    case 'stranger-hawkins':
      return 'ring-2 ring-rose-500/80 shadow-[0_0_18px_rgba(244,63,94,0.5)]';
    case 'stranger-upsidedown':
      return 'ring-2 ring-red-600/80 shadow-[0_0_18px_rgba(220,38,38,0.52)]';
    case 'liquid-glass':
    case 'clear-glass':
      return 'ring-1 ring-sky-300/55 shadow-[0_4px_18px_rgba(56,189,248,0.28)]';
    case 'nothing-ui':
      return 'ring-1 ring-red-600/70 shadow-[0_0_14px_rgba(215,25,33,0.3)]';
    default:
      return 'ring-1 ring-amber-400/35 shadow-[0_4px_18px_rgba(216,179,94,0.22)]';
  }
}

/**
 * Handcrafted theme-reactive emblem overlays (Batman Cowl Mask, Thor Stormbreaker + Lightning,
 * King SRK Royal Crown, Wednesday Nevermore Arch & Raven, Dune Eclipse, DC Justice Crest, Marvel FX).
 */
const ThemeLogoOverlay: React.FC<{ theme: ThemeId }> = ({ theme }) => {
  switch (theme) {
    case 'thor-odinforce':
      return (
        <>
          {/* Stormbreaker Axe & Crackling Bifrost Lightning */}
          <svg
            viewBox="0 0 64 64"
            className="pointer-events-none absolute -inset-[18%] w-[136%] h-[136%] z-20 overflow-visible"
            fill="none"
            aria-hidden="true"
          >
            {/* Stormbreaker Groot-wood handle diagonal */}
            <path
              d="M14 54 L49 16"
              stroke="#92623a"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M16 52 L48 17"
              stroke="#d4a373"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeDasharray="3 4"
            />
            {/* Forged Uru Stormbreaker Axe Blade + Hammer Back */}
            <path
              d="M42 9 C50 6 58 10 59 19 C54 22 48 24 44 21 L41 18 Z"
              fill="#cbd5e1"
              stroke="#38bdf8"
              strokeWidth="1.4"
            />
            <path
              d="M43 19 L36 12 L40 8 L47 15 Z"
              fill="#94a3b8"
              stroke="#facc15"
              strokeWidth="1.1"
            />
            {/* Crackling Bifrost & Odinforce Lightning Arcs */}
            <path
              d="M9 22 L17 17 L14 25 L23 20"
              stroke="#38bdf8"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="axiar-lightning-flicker"
            />
            <path
              d="M44 45 L51 39 L48 47 L56 42"
              stroke="#facc15"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="axiar-lightning-flicker"
            />
          </svg>
        </>
      );

    case 'batman':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[16%] w-[132%] h-[132%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Pointed Batman Cowl Mask crowning the top of the AXIAR emblem */}
          <path
            d="M14 19 L17 2 L24 13 L32 15 L40 13 L47 2 L50 19 C45 23 39 24 32 24 C25 24 19 23 14 19 Z"
            fill="#0b0d13"
            stroke="#f5b700"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          {/* Piercing white Bat-Mask eyes */}
          <path d="M22 18 L28 20 L23 21 Z" fill="#f8fafc" />
          <path d="M42 18 L36 20 L41 21 Z" fill="#f8fafc" />
          {/* Sleek Bat-Wing emblem across bottom rim */}
          <path
            d="M10 50 Q20 45 26 52 Q32 47 38 52 Q44 45 54 50 Q45 57 32 59 Q19 57 10 50 Z"
            fill="#f5b700"
            fillOpacity="0.92"
            stroke="#050609"
            strokeWidth="1"
          />
        </svg>
      );

    case 'king-srk':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[18%] w-[136%] h-[136%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Regal Golden King Crown perched above the AXIAR emblem */}
          <g className="axiar-crown-float">
            <path
              d="M17 17 L14 6 L24 11 L32 2 L40 11 L50 6 L47 17 Z"
              fill="url(#srkCrownGold)"
              stroke="#fef08a"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <rect x="17" y="17" width="30" height="3.2" rx="1.4" fill="#ca8a04" stroke="#fef08a" strokeWidth="0.9" />
            <circle cx="32" cy="11.5" r="2.1" fill="#dc2626" />
            <circle cx="22.5" cy="13.2" r="1.4" fill="#fef9c3" />
            <circle cx="41.5" cy="13.2" r="1.4" fill="#fef9c3" />
          </g>
          <defs>
            <linearGradient id="srkCrownGold" x1="14" y1="2" x2="50" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="50%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#a16207" />
            </linearGradient>
          </defs>
        </svg>
      );

    case 'wednesday':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[16%] w-[132%] h-[132%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Nevermore Gothic Pointed Arch + Crescent Moon + Raven Wing */}
          <path
            d="M11 26 C11 14 21 7 32 3 C43 7 53 14 53 26"
            stroke="#c084fc"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Silver Gothic Crescent */}
          <path
            d="M32 4 A5 5 0 1 0 36 10 A3.7 3.7 0 1 1 32 4 Z"
            fill="#e2e8f0"
          />
          {/* Subtle Raven Wing Flourish at Bottom-Right */}
          <path
            d="M42 54 C48 53 55 48 58 41 C53 44 48 45 43 45 C49 48 47 52 42 54 Z"
            fill="#a855f7"
            fillOpacity="0.9"
          />
        </svg>
      );

    case 'dune':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[16%] w-[132%] h-[132%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Arrakis Solar Eclipse Ring */}
          <circle
            cx="32"
            cy="32"
            r="28.5"
            stroke="#d97706"
            strokeWidth="1.6"
            strokeDasharray="16 5 4 5"
          />
          {/* Twin Moons of Arrakis */}
          <circle cx="51" cy="12" r="4.5" fill="#f59e0b" stroke="#0b0704" strokeWidth="1.2" />
          <circle cx="43" cy="8" r="2.2" fill="#38bdf8" />
          {/* Fremen Spice-Blue Glint */}
          <path d="M13 51 L17 47 L21 51 L17 55 Z" fill="#38bdf8" />
        </svg>
      );

    case 'dc-universe':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[15%] w-[130%] h-[130%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Heroic Justice Metallic Ring & Star Crest */}
          <circle cx="32" cy="32" r="28" stroke="#38bdf8" strokeWidth="1.8" strokeDasharray="24 6" />
          <polygon
            points="32,1 34.4,6.2 40,6.8 35.8,10.5 37,16 32,13 27,16 28.2,10.5 24,6.8 29.6,6.2"
            fill="#eab308"
            stroke="#040b19"
            strokeWidth="1"
          />
        </svg>
      );

    case 'marvel-studios':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[12%] w-[124%] h-[124%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Bold Marvel Cinema Corner Brackets + Infinity Gold Spark */}
          <path d="M8 20 V9 H20" stroke="#e23636" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M56 20 V9 H44" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M8 44 V55 H20" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M56 44 V55 H44" stroke="#e23636" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'marvel-ironman':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[14%] w-[128%] h-[128%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="32"
            cy="32"
            r="28"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeDasharray="10 5"
            className="axiar-arc-pulse"
          />
          <circle cx="52" cy="12" r="3.4" fill="#38bdf8" stroke="#fef7e5" strokeWidth="1.2" />
        </svg>
      );

    case 'marvel-captain':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[14%] w-[128%] h-[128%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="32" cy="32" r="28.5" stroke="#e11d48" strokeWidth="2.2" />
          <circle cx="32" cy="32" r="25.5" stroke="#e2e8f0" strokeWidth="1.2" strokeOpacity="0.7" />
        </svg>
      );

    case 'marvel-strange':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[18%] w-[136%] h-[136%] z-20 overflow-visible axiar-mandala-spin"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="32" cy="32" r="28" stroke="#f59e0b" strokeWidth="1.4" strokeDasharray="4 4" />
          <rect x="13" y="13" width="38" height="38" stroke="#fbbf24" strokeWidth="1" strokeOpacity="0.65" transform="rotate(45 32 32)" />
        </svg>
      );

    case 'marvel-doom':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[13%] w-[126%] h-[126%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <polygon points="32,3 56,17 56,47 32,61 8,47 8,17" stroke="#10b981" strokeWidth="1.7" strokeOpacity="0.85" />
        </svg>
      );

    case 'marvel-spiderman':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[12%] w-[124%] h-[124%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <path d="M8 8 L22 22 M8 18 Q15 16 18 8 M56 56 L42 42 M56 46 Q49 48 46 56" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case 'stranger-upsidedown':
      return (
        <svg
          viewBox="0 0 64 64"
          className="pointer-events-none absolute -inset-[12%] w-[124%] h-[124%] z-20 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          <path d="M51 8 L46 18 L52 24 L48 33" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    default:
      return null;
  }
};

/**
 * Official AXIAR Brand Emblem with live theme-reactive vector effects
 * (Stormbreaker for Thor, Batman Cowl Mask for Batman, Golden Crown for King SRK,
 * Nevermore Gothic Arch for Wednesday, Arrakis Eclipse for Dune, DC Justice Crest, Marvel FX).
 */
export const AxiarEmblem: React.FC<{ className?: string; previewTheme?: ThemeId; disableFx?: boolean }> = ({
  className = 'w-9 h-9',
  previewTheme,
  disableFx = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const { theme, logoFx } = useActiveThemeFx(previewTheme);
  const showFx = !disableFx && logoFx;
  const ringClass = getLogoRingClass(theme, showFx);

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}>
      <span
        className={`relative inline-flex w-full h-full items-center justify-center overflow-hidden rounded-[23%] bg-black transition-shadow duration-300 ${ringClass}`}
      >
        {imgFailed ? (
          <svg
            viewBox="0 0 64 64"
            className="w-[74%] h-[74%]"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M32 10L50 52H42.5L32 27L21.5 52H14L32 10Z"
              stroke="#d4af5a"
              strokeWidth="3.6"
              strokeLinejoin="round"
            />
            <rect x="26" y="39" width="2.4" height="9" rx="1.2" fill="#e5c77c" />
            <rect x="30.8" y="34" width="2.4" height="14" rx="1.2" fill="#f3d88e" />
            <rect x="35.6" y="39" width="2.4" height="9" rx="1.2" fill="#e5c77c" />
          </svg>
        ) : (
          <img
            src={AXIAR_LOGO_SRC}
            alt=""
            aria-hidden="true"
            draggable={false}
            loading="eager"
            decoding="sync"
            onError={() => setImgFailed(true)}
            className="absolute max-w-none w-[186%] h-auto left-[-46.2%] top-[-22.8%] pointer-events-none select-none"
          />
        )}
      </span>
      {showFx && <ThemeLogoOverlay theme={theme} />}
    </span>
  );
};

export const NomusHammerGlyph = AxiarEmblem;

export const AxiarLogo: React.FC<AxiarLogoProps> = ({
  variant = 'icon',
  size = 'md',
  className = '',
  previewTheme,
}) => {
  if (variant === 'icon') {
    const boxSize =
      size === 'sm'
        ? 'w-9 h-9'
        : size === 'lg'
          ? 'w-14 h-14'
          : size === 'xl'
            ? 'w-20 h-20'
            : 'w-10 h-10';

    return (
      <div
        className={`inline-flex items-center justify-center shrink-0 select-none ${boxSize} ${className}`}
        aria-label="AXIAR"
      >
        <AxiarEmblem className="w-full h-full" previewTheme={previewTheme} />
      </div>
    );
  }

  const emblemSize =
    size === 'sm'
      ? 'w-12 h-12'
      : size === 'lg'
        ? 'w-20 h-20'
        : size === 'xl'
          ? 'w-28 h-28'
          : 'w-16 h-16';

  const textSize =
    size === 'sm'
      ? 'text-xs tracking-[0.38em] pl-[0.38em] mt-2.5'
      : size === 'lg'
        ? 'text-2xl tracking-[0.42em] pl-[0.42em] mt-4'
        : size === 'xl'
          ? 'text-3xl tracking-[0.44em] pl-[0.44em] mt-5'
          : 'text-base tracking-[0.4em] pl-[0.4em] mt-3';

  return (
    <div
      className={`inline-flex flex-col items-center justify-center bg-black text-white select-none rounded-2xl border border-amber-400/20 px-7 py-5 shadow-[0_12px_40px_rgba(0,0,0,0.6)] ${className}`}
      aria-label="AXIAR"
    >
      <AxiarEmblem className={emblemSize} previewTheme={previewTheme} />
      <span className={`font-display font-semibold text-white leading-none ${textSize}`}>
        AXIAR
      </span>
    </div>
  );
};

export const NomusLogo = AxiarLogo;
