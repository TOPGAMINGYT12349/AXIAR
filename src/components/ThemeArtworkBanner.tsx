import React from 'react';
import { Palette } from 'lucide-react';
import type { ThemeId } from '../types/music';
import { getThemeMeta } from '../utils/themeConfig';

interface ThemeArtworkBannerProps {
  theme: ThemeId;
  onOpenThemes?: () => void;
}

/**
 * Bespoke, lightweight, zero-bloat inline-SVG artwork card that adapts live to all 12 AXIAR themes.
 * Replaces removed AI images with crisp, theme-authentic graphic art.
 */
export const ThemeArtworkBanner: React.FC<ThemeArtworkBannerProps> = React.memo(
  ({ theme, onOpenThemes }) => {
    const meta = getThemeMeta(theme);

    const renderScene = () => {
      switch (theme) {
        case 'thor-odinforce':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="bifrostGlow" cx="55%" cy="48%" r="55%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
                  <stop offset="55%" stopColor="#1d4ed8" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#030814" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#040916" />
              <circle cx="190" cy="68" r="76" fill="url(#bifrostGlow)" />
              <circle cx="190" cy="68" r="52" stroke="#facc15" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="6 6" fill="none" />
              <path d="M126 116 L224 28" stroke="#92623a" strokeWidth="5.5" strokeLinecap="round" />
              <path d="M206 16 C228 10 246 22 248 44 C236 52 222 54 210 46 L202 36 Z" fill="#e2e8f0" stroke="#38bdf8" strokeWidth="1.8" />
              <path d="M204 42 L188 26 L198 16 L214 32 Z" fill="#94a3b8" stroke="#facc15" strokeWidth="1.4" />
              <path d="M62 42 L106 58 L94 74 L138 92" stroke="#7dd3fc" strokeWidth="2.4" fill="none" strokeLinecap="round" />
              <path d="M262 60 L296 74 L282 92 L318 108" stroke="#facc15" strokeWidth="2" fill="none" strokeLinecap="round" />
            </svg>
          );

        case 'marvel-studios':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#140306" />
              <radialGradient id="mcuGlow" cx="50%" cy="50%" r="55%">
                <stop offset="0%" stopColor="#e23636" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#140306" stopOpacity="0" />
              </radialGradient>
              <rect width="360" height="140" fill="url(#mcuGlow)" />
              <rect x="48" y="30" width="264" height="80" rx="10" stroke="#fbbf24" strokeOpacity="0.55" strokeWidth="1.8" fill="rgba(226,54,54,0.22)" />
              <path d="M150 100 L180 38 L208 100 M162 80 L214 72" stroke="#fef2f2" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          );

        case 'batman':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="batSignal" cx="50%" cy="50%" r="48%">
                  <stop offset="0%" stopColor="#f5b700" stopOpacity="0.92" />
                  <stop offset="65%" stopColor="#ca8a04" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#050609" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#06070b" />
              <ellipse cx="180" cy="70" rx="92" ry="54" fill="url(#batSignal)" />
              <path
                d="M118 70 Q140 50 160 66 Q168 58 172 48 L175 60 L180 57 L185 60 L188 48 Q192 58 200 66 Q220 50 242 70 Q219 80 206 94 Q194 80 180 96 Q166 80 154 94 Q141 80 118 70 Z"
                fill="#06070b"
              />
            </svg>
          );

        case 'dc-universe':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#040b19" />
              <circle cx="180" cy="70" r="56" stroke="#38bdf8" strokeWidth="2.2" fill="rgba(37,99,235,0.22)" />
              <circle cx="180" cy="70" r="46" stroke="#eab308" strokeWidth="1.4" strokeDasharray="7 5" fill="none" />
              <polygon points="180,26 222,56 180,112 138,56" stroke="#7dd3fc" strokeWidth="2.2" fill="rgba(56,189,248,0.2)" />
              <polygon points="180,44 185,58 200,59 188,68 192,82 180,74 168,82 172,68 160,59 175,58" fill="#eab308" />
            </svg>
          );

        case 'wednesday':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#07050c" />
              <circle cx="180" cy="70" r="54" stroke="#a855f7" strokeWidth="2" fill="rgba(88,28,135,0.24)" />
              <circle cx="180" cy="70" r="36" stroke="#e2e8f0" strokeOpacity="0.6" strokeWidth="1.2" fill="none" />
              <line x1="180" y1="16" x2="180" y2="124" stroke="#c084fc" strokeWidth="1.2" />
              <line x1="126" y1="70" x2="234" y2="70" stroke="#c084fc" strokeWidth="1.2" />
              <line x1="142" y1="32" x2="218" y2="108" stroke="#94a3b8" strokeOpacity="0.5" strokeWidth="1" />
              <line x1="218" y1="32" x2="142" y2="108" stroke="#94a3b8" strokeOpacity="0.5" strokeWidth="1" />
              <path d="M180 54 A14 14 0 1 0 192 78 A10 10 0 1 1 180 54 Z" fill="#f5f3ff" />
            </svg>
          );

        case 'king-srk':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="kingSpot" cx="50%" cy="42%" r="58%">
                  <stop offset="0%" stopColor="#eab308" stopOpacity="0.62" />
                  <stop offset="65%" stopColor="#991b1b" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#090504" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#0a0504" />
              <rect width="360" height="140" fill="url(#kingSpot)" />
              <path d="M136 92 L126 42 L160 64 L180 28 L200 64 L234 42 L224 92 Z" fill="rgba(234,179,8,0.28)" stroke="#facc15" strokeWidth="2.4" strokeLinejoin="round" />
              <rect x="136" y="96" width="88" height="8" rx="4" fill="#eab308" />
              <circle cx="180" cy="68" r="5.5" fill="#dc2626" stroke="#fef08a" strokeWidth="1.4" />
            </svg>
          );

        case 'dune':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="duneSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0d0805" />
                  <stop offset="65%" stopColor="#451a03" />
                  <stop offset="100%" stopColor="#1c1008" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#duneSky)" />
              <circle cx="180" cy="64" r="38" fill="#d97706" opacity="0.88" />
              <circle cx="180" cy="64" r="46" stroke="#f59e0b" strokeOpacity="0.5" strokeWidth="1.2" fill="none" />
              <circle cx="242" cy="36" r="9" fill="#38bdf8" opacity="0.85" />
              <path d="M0 108 Q96 68 184 96 T360 88 L360 140 L0 140 Z" fill="#1c0f07" />
              <path d="M0 122 Q120 88 240 112 T360 104 L360 140 L0 140 Z" fill="#0b0704" />
            </svg>
          );

        case 'marvel-ironman':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="arcGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
                  <stop offset="48%" stopColor="#0284c7" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="starkArmor" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#450a0a" />
                  <stop offset="60%" stopColor="#1c0a0a" />
                  <stop offset="100%" stopColor="#7f1d1d" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#starkArmor)" />
              <path d="M0 110 L90 70 L270 70 L360 110" stroke="#f59e0b" strokeOpacity="0.32" strokeWidth="1.5" fill="none" />
              <path d="M0 30 L75 56 L285 56 L360 30" stroke="#f59e0b" strokeOpacity="0.22" strokeWidth="1" fill="none" />
              <circle cx="180" cy="70" r="64" fill="url(#arcGlow)" />
              <circle cx="180" cy="70" r="42" stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="10 6" fill="none" />
              <circle cx="180" cy="70" r="30" stroke="#bae6fd" strokeWidth="2" fill="rgba(14,165,233,0.18)" />
              <polygon points="180,44 203,85 157,85" stroke="#e0f2fe" strokeWidth="2.2" fill="rgba(56,189,248,0.4)" />
              <circle cx="180" cy="72" r="7" fill="#f0f9ff" />
            </svg>
          );

        case 'marvel-captain':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="capBg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#0c1d3d" />
                  <stop offset="100%" stopColor="#1e1b4b" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#capBg)" />
              <circle cx="180" cy="70" r="56" fill="#dc2626" opacity="0.92" />
              <circle cx="180" cy="70" r="44" fill="#e2e8f0" opacity="0.92" />
              <circle cx="180" cy="70" r="32" fill="#dc2626" opacity="0.92" />
              <circle cx="180" cy="70" r="20" fill="#1d4ed8" />
              <polygon
                points="180,53 184.5,64.5 197,65 187,72.5 190.5,84.5 180,77.5 169.5,84.5 173,72.5 163,65 175.5,64.5"
                fill="#f8fafc"
              />
            </svg>
          );

        case 'marvel-strange':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="mysticGlow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.6" />
                  <stop offset="60%" stopColor="#7c2d12" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#0f0720" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#140826" />
              <circle cx="180" cy="70" r="68" fill="url(#mysticGlow)" />
              <circle cx="180" cy="70" r="52" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="5 5" fill="none" />
              <circle cx="180" cy="70" r="40" stroke="#fbbf24" strokeWidth="1.4" fill="none" />
              <rect x="150" y="40" width="60" height="60" stroke="#fcd34d" strokeWidth="1.4" fill="none" />
              <rect x="150" y="40" width="60" height="60" stroke="#f59e0b" strokeWidth="1.4" fill="none" transform="rotate(45 180 70)" />
              <circle cx="180" cy="70" r="14" stroke="#fef3c7" strokeWidth="1.6" fill="rgba(245,158,11,0.25)" />
            </svg>
          );

        case 'marvel-doom':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="doomGlow" cx="50%" cy="48%" r="55%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#05130f" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#071510" />
              <circle cx="180" cy="70" r="70" fill="url(#doomGlow)" />
              <polygon points="180,16 232,46 232,94 180,124 128,94 128,46" stroke="#34d399" strokeWidth="2" fill="rgba(16,185,129,0.12)" />
              <polygon points="180,30 218,52 218,88 180,110 142,88 142,52" stroke="#cbd5e1" strokeWidth="1.4" fill="none" />
              <path d="M158 64 L174 70 L158 76 Z M202 64 L186 70 L202 76 Z" fill="#6ee7b7" />
            </svg>
          );

        case 'marvel-spiderman':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#160a14" />
              <g stroke="#ef4444" strokeOpacity="0.45" strokeWidth="1.2" fill="none">
                <line x1="180" y1="70" x2="0" y2="0" />
                <line x1="180" y1="70" x2="180" y2="0" />
                <line x1="180" y1="70" x2="360" y2="0" />
                <line x1="180" y1="70" x2="360" y2="70" />
                <line x1="180" y1="70" x2="360" y2="140" />
                <line x1="180" y1="70" x2="180" y2="140" />
                <line x1="180" y1="70" x2="0" y2="140" />
                <line x1="180" y1="70" x2="0" y2="70" />
                <circle cx="180" cy="70" r="24" />
                <circle cx="180" cy="70" r="46" />
                <circle cx="180" cy="70" r="72" />
              </g>
              <circle cx="180" cy="70" r="10" fill="#ef4444" />
              <circle cx="180" cy="70" r="4" fill="#3b82f6" />
            </svg>
          );

        case 'stranger-hawkins':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="hawkinsSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14071a" />
                  <stop offset="55%" stopColor="#3b0a2a" />
                  <stop offset="100%" stopColor="#090714" />
                </linearGradient>
                <linearGradient id="retroSun" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fb7185" />
                  <stop offset="100%" stopColor="#f43f5e" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#hawkinsSky)" />
              <circle cx="180" cy="68" r="34" fill="url(#retroSun)" opacity="0.9" />
              <rect x="140" y="64" width="80" height="3" fill="#220820" />
              <rect x="140" y="72" width="80" height="4" fill="#220820" />
              <rect x="140" y="81" width="80" height="5" fill="#18071a" />
              <g stroke="#38bdf8" strokeOpacity="0.4" strokeWidth="1">
                <line x1="0" y1="90" x2="360" y2="90" />
                <line x1="0" y1="104" x2="360" y2="104" />
                <line x1="0" y1="122" x2="360" y2="122" />
                <line x1="180" y1="90" x2="180" y2="140" />
                <line x1="140" y1="90" x2="60" y2="140" />
                <line x1="220" y1="90" x2="300" y2="140" />
                <line x1="100" y1="90" x2="0" y2="122" />
                <line x1="260" y1="90" x2="360" y2="122" />
              </g>
            </svg>
          );

        case 'stranger-upsidedown':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="riftGlow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#dc2626" stopOpacity="0.72" />
                  <stop offset="65%" stopColor="#450a0a" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#090b10" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="360" height="140" fill="#090b10" />
              <ellipse cx="180" cy="70" rx="110" ry="52" fill="url(#riftGlow)" />
              <path
                d="M174 14 Q188 46 172 70 Q192 98 176 126"
                stroke="#f87171"
                strokeWidth="3"
                fill="none"
              />
              <path
                d="M180 18 Q168 48 184 72 Q170 98 182 122"
                stroke="#fecaca"
                strokeWidth="1.2"
                fill="none"
              />
              <circle cx="72" cy="38" r="2" fill="#94a3b8" opacity="0.65" />
              <circle cx="288" cy="46" r="2.5" fill="#94a3b8" opacity="0.55" />
              <circle cx="114" cy="108" r="1.8" fill="#cbd5e1" opacity="0.5" />
              <circle cx="250" cy="102" r="2" fill="#94a3b8" opacity="0.6" />
            </svg>
          );

        case 'clear-glass':
        case 'liquid-glass':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="glassWave" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#0c4a6e" />
                  <stop offset="50%" stopColor="#312e81" />
                  <stop offset="100%" stopColor="#0f172a" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#glassWave)" />
              <path d="M0 95 Q90 35 180 78 T360 58 L360 140 L0 140 Z" fill="rgba(125,211,252,0.22)" />
              <path d="M0 112 Q110 58 210 92 T360 80 L360 140 L0 140 Z" fill="rgba(196,181,253,0.2)" />
              <circle cx="275" cy="44" r="28" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.35)" />
            </svg>
          );

        case 'modern-light':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <linearGradient id="lightStudio" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="100%" stopColor="#e2e8f0" />
                </linearGradient>
              </defs>
              <rect width="360" height="140" fill="url(#lightStudio)" />
              <g fill="#0f172a" opacity="0.14">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => {
                  const h = 22 + ((i * 29) % 58);
                  return <rect key={i} x={48 + i * 23} y={70 - h / 2} width="10" height={h} rx="5" />;
                })}
              </g>
              <circle cx="290" cy="42" r="26" fill="#0ea5e9" opacity="0.22" />
            </svg>
          );

        case 'nothing-ui':
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#09090b" />
              <g fill="#ffffff" opacity="0.24">
                {Array.from({ length: 16 }).map((_, col) =>
                  Array.from({ length: 5 }).map((__, row) => (
                    <circle key={`${col}-${row}`} cx={30 + col * 20} cy={28 + row * 21} r="2.2" />
                  ))
                )}
              </g>
              <circle cx="180" cy="70" r="34" stroke="#ef4444" strokeWidth="2.2" strokeDasharray="4 5" fill="none" />
              <circle cx="180" cy="70" r="8" fill="#ef4444" />
            </svg>
          );

        default:
          return (
            <svg viewBox="0 0 360 140" className="w-full h-full" aria-hidden="true">
              <rect width="360" height="140" fill="#050507" />
              <g fill="var(--accent)" opacity="0.72">
                {[24, 42, 68, 54, 86, 62, 92, 58, 76, 48, 34, 22].map((h, i) => (
                  <rect key={i} x={42 + i * 24} y={70 - h / 2} width="10" height={h} rx="5" />
                ))}
              </g>
            </svg>
          );
      }
    };

    return (
      <div className="relative rounded-2xl nomus-surface border overflow-hidden flex flex-col sm:flex-row items-stretch">
        <div className="sm:w-56 md:w-64 h-32 sm:h-auto shrink-0 overflow-hidden border-b sm:border-b-0 sm:border-r border-[var(--border-subtle)]">
          {renderScene()}
        </div>
        <div className="flex-1 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-[var(--accent)]">
              Active Studio Skin · {meta.badgeLabel || 'AXIAR'}
            </p>
            <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
              {meta.name}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] line-clamp-2 max-w-xl">
              {meta.tagline}
            </p>
          </div>
          {onOpenThemes && (
            <button
              type="button"
              onClick={onOpenThemes}
              className="axiar-press min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--accent)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-center"
            >
              <Palette size={13} className="text-[var(--accent)]" aria-hidden="true" />
              Switch Theme
            </button>
          )}
        </div>
      </div>
    );
  }
);
