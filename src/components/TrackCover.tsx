import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface TrackCoverProps {
  src: string;
  alt: string;
  className?: string;
  iconSize?: number;
}

export const TrackCover: React.FC<TrackCoverProps> = React.memo(
  ({ src, alt, className = 'w-12 h-12 rounded-lg', iconSize = 20 }) => {
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      setFailed(false);
    }, [src]);

    if (!src || failed) {
      return (
        <div
          aria-label={alt}
          className={`${className} bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 overflow-hidden`}
        >
          <Disc3 size={iconSize} className="text-[var(--accent)] opacity-80" aria-hidden="true" />
        </div>
      );
    }

    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} object-cover bg-[var(--bg-elevated)] shrink-0`}
      />
    );
  }
);
TrackCover.displayName = 'TrackCover';
