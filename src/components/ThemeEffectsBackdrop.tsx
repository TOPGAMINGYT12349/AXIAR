import React from 'react';
import type { QualityTier, ThemeId } from '../types/music';
import type { BackdropIntensity } from '../utils/themeCustomization';

interface ThemeEffectsBackdropProps {
  theme: ThemeId;
  qualityTier?: QualityTier;
  enabled?: boolean;
  intensity?: BackdropIntensity;
}

const UPSIDE_DOWN_SPORES = [
  { left: '8%', top: '76%', size: 4, dur: '11s', delay: '0s' },
  { left: '19%', top: '88%', size: 3, dur: '14s', delay: '2s' },
  { left: '31%', top: '70%', size: 5, dur: '13s', delay: '1.2s' },
  { left: '44%', top: '85%', size: 3, dur: '15s', delay: '3.4s' },
  { left: '58%', top: '74%', size: 4, dur: '12s', delay: '0.8s' },
  { left: '69%', top: '90%', size: 3, dur: '16s', delay: '4.1s' },
  { left: '81%', top: '78%', size: 5, dur: '12.5s', delay: '2.2s' },
  { left: '91%', top: '66%', size: 3, dur: '14.5s', delay: '1.7s' },
];

export const ThemeEffectsBackdrop: React.FC<ThemeEffectsBackdropProps> = React.memo(({
  theme,
  qualityTier = 'high',
  enabled = true,
  intensity = 'subtle',
}) => {
  if (
    !enabled ||
    qualityTier === 'low' ||
    theme === 'amoled-dark' ||
    theme === 'nothing-ui' ||
    theme === 'modern-light' ||
    theme === 'liquid-glass'
  ) {
    return null;
  }

  // Tasteful, restrained opacity ("little not more") so text stays razor-sharp
  const charOpacity =
    intensity === 'vivid' ? 0.28 : intensity === 'balanced' ? 0.19 : 0.12;

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Clear Glass — Refractive floating crystal caustics */}
      {theme === 'clear-glass' && qualityTier !== 'medium' && (
        <>
          <div className="absolute -top-28 -left-24 w-[440px] h-[440px] rounded-full bg-sky-300/20 blur-3xl axiar-glass-drift" />
          <div
            className="absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full bg-indigo-300/18 blur-3xl axiar-glass-drift"
            style={{ animationDelay: '-5s' }}
          />
        </>
      )}

      {/* THOR STORMBREAKER & ODINFORCE — Subtle Asgardian silhouette + Stormbreaker + Bifrost lightning */}
      {theme === 'thor-odinforce' && (
        <>
          <div className="absolute -top-24 right-10 w-[420px] h-[420px] rounded-full bg-sky-400/16 blur-3xl" />
          <div className="absolute bottom-8 left-1/4 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" />
          <svg
            viewBox="0 0 360 360"
            className="absolute right-4 top-10 w-[340px] h-[340px] md:w-[400px] md:h-[400px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            {/* Odinforce Runic Ring */}
            <circle cx="210" cy="150" r="118" stroke="#facc15" strokeWidth="1.2" strokeDasharray="8 10" />
            <circle cx="210" cy="150" r="92" stroke="#38bdf8" strokeWidth="1" strokeOpacity="0.7" />
            {/* Tasteful Thor Cape + Winged Helm Silhouette */}
            <path
              d="M196 112 L182 94 L194 102 L210 92 L226 102 L238 94 L224 112 C232 122 232 138 224 148 L244 166 L264 295 L154 295 L176 166 L196 148 C188 138 188 122 196 112 Z"
              fill="#38bdf8"
              fillOpacity="0.48"
            />
            {/* Stormbreaker raised diagonally */}
            <path d="M134 238 L272 86" stroke="#facc15" strokeWidth="5" strokeLinecap="round" />
            <path d="M254 62 C276 54 300 66 304 92 C288 102 270 105 256 96 L246 84 Z" fill="#e0f2fe" />
            <path d="M248 92 L228 72 L240 60 L260 80 Z" fill="#94a3b8" />
            {/* Crackling Bifrost Lightning */}
            <path
              d="M90 110 L132 130 L118 158 L164 176"
              stroke="#7dd3fc"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="axiar-lightning-flicker"
            />
            <path
              d="M276 154 L310 176 L292 204 L330 228"
              stroke="#facc15"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="axiar-lightning-flicker"
            />
          </svg>
        </>
      )}

      {/* BATMAN · THE DARK KNIGHT — Subtle Gotham Bat-Signal beam & Dark Knight rooftop silhouette */}
      {theme === 'batman' && (
        <>
          <div className="absolute -top-16 right-8 w-[380px] h-[380px] rounded-full bg-[#f5b700]/14 blur-3xl" />
          <svg
            viewBox="0 0 380 340"
            className="absolute right-6 top-8 w-[340px] h-[300px] md:w-[400px] md:h-[360px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            {/* Bat-Signal spotlight cone */}
            <ellipse cx="220" cy="118" rx="92" ry="70" fill="#f5b700" fillOpacity="0.32" />
            {/* Iconic Bat emblem inside signal */}
            <path
              d="M150 118 Q174 96 196 114 Q205 104 210 92 L214 106 L220 103 L226 106 L230 92 Q235 104 244 114 Q266 96 290 118 Q265 130 250 144 Q236 130 220 148 Q204 130 190 144 Q175 130 150 118 Z"
              fill="#050609"
            />
            {/* Minimalist Batman Cowl & Cape Rooftop Silhouette */}
            <path
              d="M192 222 L196 186 L208 206 L220 208 L232 206 L244 186 L248 222 C266 232 288 260 304 328 L136 328 C152 260 174 232 192 222 Z"
              fill="#94a3b8"
              fillOpacity="0.4"
            />
            <path d="M206 218 L216 221 L208 223 Z M234 218 L224 221 L232 223 Z" fill="#f8fafc" />
          </svg>
        </>
      )}

      {/* DC UNIVERSE · JUSTICE LEAGUE — Cosmic Watchtower horizon & emblem */}
      {theme === 'dc-universe' && (
        <>
          <div className="absolute -top-24 right-12 w-96 h-96 rounded-full bg-blue-500/18 blur-3xl" />
          <svg
            viewBox="0 0 360 360"
            className="absolute right-4 top-8 w-[330px] h-[330px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            <circle cx="205" cy="155" r="115" stroke="#38bdf8" strokeWidth="1.6" />
            <circle cx="205" cy="155" r="95" stroke="#eab308" strokeWidth="1.2" strokeDasharray="10 8" />
            {/* Heroic Diamond Crest */}
            <polygon
              points="205,78 265,126 205,232 145,126"
              stroke="#38bdf8"
              strokeWidth="2.4"
              fill="#1d4ed8"
              fillOpacity="0.24"
            />
            <polygon
              points="205,98 248,132 205,208 162,132"
              stroke="#eab308"
              strokeWidth="1.6"
              fill="none"
            />
          </svg>
        </>
      )}

      {/* MARVEL STUDIOS — Cinema Spotlight & Avengers Geometric Crest */}
      {theme === 'marvel-studios' && (
        <>
          <div className="absolute -top-24 right-10 w-96 h-96 rounded-full bg-[#e23636]/18 blur-3xl" />
          <svg
            viewBox="0 0 360 360"
            className="absolute right-4 top-8 w-[330px] h-[330px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            <circle cx="205" cy="155" r="108" stroke="#e23636" strokeWidth="2.2" />
            <circle cx="205" cy="155" r="92" stroke="#fbbf24" strokeWidth="1.1" strokeDasharray="6 6" />
            <path d="M160 228 L205 84 L240 202 M176 178 L248 164" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </>
      )}

      {/* WEDNESDAY · NEVERMORE — Stained-glass gothic rose window & perched raven silhouette */}
      {theme === 'wednesday' && (
        <>
          <div className="absolute -top-20 right-10 w-96 h-96 rounded-full bg-purple-600/16 blur-3xl" />
          <svg
            viewBox="0 0 360 360"
            className="absolute right-4 top-8 w-[340px] h-[340px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            {/* Ophelia Hall Circular Stained-Glass Window */}
            <circle cx="205" cy="155" r="112" stroke="#c084fc" strokeWidth="1.8" />
            <circle cx="205" cy="155" r="82" stroke="#e2e8f0" strokeWidth="1.1" strokeOpacity="0.65" />
            <line x1="205" y1="43" x2="205" y2="267" stroke="#c084fc" strokeWidth="1.2" />
            <line x1="93" y1="155" x2="317" y2="155" stroke="#c084fc" strokeWidth="1.2" />
            <line x1="126" y1="76" x2="284" y2="234" stroke="#94a3b8" strokeWidth="0.9" />
            <line x1="284" y1="76" x2="126" y2="234" stroke="#94a3b8" strokeWidth="0.9" />
            {/* Subtle Braided Silhouette + Perched Raven */}
            <path
              d="M185 206 C185 184 194 174 205 174 C216 174 225 184 225 206 L232 254 L224 256 L220 220 L236 286 L174 286 L190 220 L186 256 L178 254 Z"
              fill="#e2e8f0"
              fillOpacity="0.45"
            />
            <path
              d="M254 118 C264 112 276 116 280 124 L290 126 L280 130 C276 142 264 150 246 154 L236 164 L240 148 C240 134 246 123 254 118 Z"
              fill="#c084fc"
              fillOpacity="0.72"
            />
          </svg>
        </>
      )}

      {/* KING · SRK EDITION — Golden Cinema Spotlight, Royal Crown & Iconic Arms-Wide Silhouette */}
      {theme === 'king-srk' && (
        <>
          <div className="absolute -top-24 right-10 w-[420px] h-[420px] rounded-full bg-yellow-500/16 blur-3xl" />
          <div className="absolute -bottom-24 left-1/4 w-96 h-80 rounded-full bg-red-600/14 blur-3xl" />
          <svg
            viewBox="0 0 380 360"
            className="absolute right-4 top-8 w-[350px] h-[330px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            {/* Cinema Spotlight Cone */}
            <polygon points="210,12 340,330 80,330" fill="#eab308" fillOpacity="0.16" />
            {/* Royal Crown Crest */}
            <path
              d="M156 106 L146 66 L184 86 L210 52 L236 86 L274 66 L264 106 Z"
              stroke="#facc15"
              strokeWidth="2.4"
              fill="#eab308"
              fillOpacity="0.22"
            />
            {/* Iconic Arms-Wide King Silhouette */}
            <circle cx="210" cy="148" r="14" fill="#fef08a" fillOpacity="0.65" />
            <path
              d="M112 184 L178 172 L196 168 L224 168 L242 172 L308 184 L305 196 L236 188 L234 298 L186 298 L184 188 L115 196 Z"
              fill="#fef08a"
              fillOpacity="0.45"
            />
          </svg>
        </>
      )}

      {/* DUNE · ARRAKIS SPICE — Twin Moons, Desert Horizon & Sandworm Eclipse Ring */}
      {theme === 'dune' && (
        <>
          <div className="absolute -top-24 right-12 w-[420px] h-[420px] rounded-full bg-amber-600/16 blur-3xl" />
          <div className="absolute bottom-4 left-1/4 w-80 h-64 rounded-full bg-sky-400/10 blur-3xl" />
          <svg
            viewBox="0 0 380 340"
            className="absolute right-4 top-10 w-[350px] h-[310px]"
            style={{ opacity: charOpacity }}
            fill="none"
          >
            {/* Arrakis Giant Orange Sun & Twin Moons */}
            <circle cx="230" cy="128" r="78" fill="#d97706" fillOpacity="0.34" />
            <circle cx="230" cy="128" r="98" stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="10 8" />
            <circle cx="144" cy="84" r="14" fill="#38bdf8" fillOpacity="0.58" />
            {/* Sweeping Arrakis Dunes + Lone Fremen Cloaked Silhouette */}
            <path d="M20 278 Q130 202 246 244 T380 226 L380 340 L20 340 Z" fill="#92400e" fillOpacity="0.48" />
            <path d="M188 232 C192 204 198 188 206 186 C214 188 220 204 224 232 Z" fill="#0b0704" />
            {/* Subtle glowing Fremen Blue Eyes */}
            <circle cx="203" cy="196" r="1.6" fill="#38bdf8" />
            <circle cx="209" cy="196" r="1.6" fill="#38bdf8" />
          </svg>
        </>
      )}

      {/* Iron Man — Glowing Arc Reactor corner pulse */}
      {theme === 'marvel-ironman' && (
        <div className="absolute -top-24 right-12 w-72 h-72 rounded-full axiar-arc-pulse bg-cyan-400/12 border border-cyan-300/25 blur-2xl" />
      )}

      {/* Captain America — Concentric Vibranium shield halo */}
      {theme === 'marvel-captain' && (
        <div className="absolute -top-28 -right-24 w-[420px] h-[420px] flex items-center justify-center opacity-25">
          <div className="w-full h-full rounded-full border-[18px] border-rose-600/40 flex items-center justify-center">
            <div className="w-[74%] h-[74%] rounded-full border-[16px] border-slate-200/35 flex items-center justify-center">
              <div className="w-[68%] h-[68%] rounded-full border-[14px] border-rose-600/40 flex items-center justify-center">
                <div className="w-[62%] h-[62%] rounded-full bg-blue-600/35 blur-[2px]" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Doctor Strange — Slowly rotating Eldritch Sling Ring mandala */}
      {theme === 'marvel-strange' && (
        <>
          <div className="absolute -top-20 -right-20 w-[380px] h-[380px] opacity-25 axiar-mandala-spin">
            <svg viewBox="0 0 240 240" className="w-full h-full text-amber-400" fill="none">
              <circle cx="120" cy="120" r="106" stroke="currentColor" strokeWidth="1.8" strokeDasharray="6 6" />
              <circle cx="120" cy="120" r="88" stroke="currentColor" strokeWidth="1.5" />
              <rect x="58" y="58" width="124" height="124" stroke="currentColor" strokeWidth="1.4" transform="rotate(45 120 120)" />
              <rect x="58" y="58" width="124" height="124" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="120" cy="120" r="54" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 5" />
            </svg>
          </div>
          <div className="absolute -bottom-24 left-1/4 w-96 h-96 rounded-full bg-purple-600/14 blur-3xl" />
        </>
      )}

      {theme === 'marvel-doom' && (
        <div className="absolute -bottom-24 right-8 w-80 h-80 rounded-full bg-emerald-500/14 blur-3xl" />
      )}

      {theme === 'marvel-spiderman' && (
        <div className="absolute -top-20 left-1/3 w-72 h-72 rounded-full bg-rose-600/12 blur-3xl" />
      )}

      {theme === 'stranger-hawkins' && (
        <>
          <div className="absolute -top-24 left-1/4 w-[460px] h-64 rounded-full bg-rose-500/18 blur-3xl axiar-arc-pulse" />
          <div
            className="absolute bottom-0 left-0 right-0 h-56 opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to top, rgba(244, 63, 94, 0.28) 1px, transparent 1px), linear-gradient(to right, rgba(56, 189, 248, 0.22) 1px, transparent 1px)',
              backgroundSize: '44px 28px',
              maskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
              WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)',
            }}
          />
        </>
      )}

      {theme === 'stranger-upsidedown' && (
        <>
          <div className="absolute -top-24 right-1/4 w-[440px] h-72 rounded-full bg-red-600/18 blur-3xl axiar-arc-pulse" />
          {UPSIDE_DOWN_SPORES.map((spore, idx) => (
            <span
              key={idx}
              className="axiar-spore absolute rounded-full bg-slate-300/70 blur-[0.5px]"
              style={
                {
                  left: spore.left,
                  top: spore.top,
                  width: `${spore.size}px`,
                  height: `${spore.size}px`,
                  '--spore-dur': spore.dur,
                  '--spore-delay': spore.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}
    </div>
  );
});
