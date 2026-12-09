import React from 'react';
import { CREATOR_LINKS } from '../utils/languageConfig';
import { CreatorSocialBar } from './CreatorSocialBar';
import { NomusLogo } from './NomusLogo';

const TECH_CREDITS = [
  {
    name: 'Global Music Search & Streaming Engine',
    role: 'Instant Spotify-grade global track search combining AXIAR library, Spotify API, official catalogs, and seamless playback.',
  },
  {
    name: 'Spotify & YouTube Music Auto-Sync',
    role: 'Connect Spotify via OAuth2 or auto-detect public Spotify & YouTube Music profiles and playlists directly into your default feed.',
  },
  {
    name: 'Dolby Atmos, 3D/8D Audio & 145% Clean Boost',
    role: 'Real-time Web Audio DSP with 10-band EQ, 8D Concert Orbit, transparent soft-clipper & mastering limiter up to 145% with zero distortion.',
  },
  {
    name: 'Language-Smart Recommendations & Alerts',
    role: 'Personalized suggestions and world albums tailored to your chosen music languages, with live notifications for new drops.',
  },
  {
    name: 'Real-Time Lounge, Private Host Chat & Telemetry',
    role: 'Live WebSocket Public Lounge, private 1-on-1 Host DM threads, feedback wall, and Discord Rich Presence v7.0.',
  },
  {
    name: '12 Adaptive Themes, Low–Peak Modes & PC .exe',
    role: 'Clear Glass, Marvel Multiverse, Stranger Things, AMOLED Dark, 128k–Peak modes, offline downloads, and native Windows desktop app.',
  },
];

export const AboutView: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      {/* Hero Brand Lockup Card */}
      <section className="rounded-3xl bg-black border border-white/12 px-6 py-10 sm:py-12 text-center text-white space-y-5">
        <div className="flex justify-center">
          <NomusLogo variant="icon" size="xl" className="shadow-[0_0_32px_rgba(212,175,90,0.22)]" />
        </div>

        <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-[0.38em] pl-[0.38em] text-white">
          AXIAR
        </h2>

        <p className="text-base sm:text-lg text-white/80 max-w-xl mx-auto leading-relaxed">
          &ldquo;A modern music experience, designed for simplicity and sound.&rdquo;
        </p>

        <p className="text-sm sm:text-base font-semibold text-white">
          Made with love and published by {CREATOR_LINKS.creatorName} ({CREATOR_LINKS.brandName}).
        </p>

        {/* Creator Brand Banner & Social Links */}
        <div className="max-w-sm mx-auto rounded-2xl overflow-hidden border border-white/15 bg-white shadow-xl">
          <img
            src={CREATOR_LINKS.brandBannerPath}
            alt="NO NEED official creator banner"
            className="w-full h-36 object-cover"
          />
        </div>

        <div className="flex justify-center pt-1">
          <CreatorSocialBar />
        </div>

        <p className="font-mono-tabular text-xs text-amber-300/80">
          Version 7.0.0 · Windows PC (.exe), Android &amp; iOS · 60 / 120 FPS Engine
        </p>
      </section>

      {/* Developer & Product Details */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="rounded-2xl nomus-surface border p-6 space-y-3">
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            About AXIAR v7.0
          </h3>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            AXIAR v7.0 brings Spotify &amp; YouTube Music auto-sync, Spotify-grade global search for any song or album, language-personalized recommendations, 145% studio-limited volume boost, Dolby Atmos / 3D / 8D audio, live public &amp; private Host chat, and 12 dynamic themes in one ultra-smooth player.
          </p>
        </article>

        <article className="rounded-2xl nomus-surface border p-6 space-y-3">
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Developer &amp; Community
          </h3>
          <dl className="space-y-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-muted)]">Creator</dt>
              <dd className="font-medium text-[var(--text-primary)]">
                {CREATOR_LINKS.creatorName} ({CREATOR_LINKS.brandName})
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-muted)]">Discord ID</dt>
              <dd className="font-mono-tabular font-semibold text-[var(--accent)]">
                {CREATOR_LINKS.discordId}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
              <dt className="text-[var(--text-muted)]">YouTube</dt>
              <dd>
                <a
                  href={CREATOR_LINKS.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  {CREATOR_LINKS.youtubeHandle}
                </a>
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-[var(--text-muted)]">Discord Server</dt>
              <dd>
                <a
                  href={CREATOR_LINKS.discordServerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  discord.gg/Ad8JkVQf6e
                </a>
              </dd>
            </div>
          </dl>
        </article>
      </section>

      {/* APIs & Technology Credits */}
      <section className="rounded-2xl nomus-surface border p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            What&apos;s Inside AXIAR 7.0
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Built with real-time web standards, open APIs, and hardware-accelerated visuals.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {TECH_CREDITS.map((credit) => (
            <div
              key={credit.name}
              className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">{credit.name}</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                {credit.role}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
