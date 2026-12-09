import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AxiarEmblem } from './NomusLogo';

interface SplashScreenProps {
  onFinish: () => void;
}

/**
 * Pure black AXIAR launch splash screen featuring the black-and-gold AXIAR emblem
 * and clean geometric AXIAR typography underneath.
 */
export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 920);
    const doneTimer = window.setTimeout(() => onFinish(), 1320);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <motion.div
      role="status"
      aria-label="Loading AXIAR"
      onClick={onFinish}
      initial={{ opacity: 1 }}
      animate={{ opacity: fading ? 0 : 1 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center cursor-pointer ${
        fading ? 'pointer-events-none' : ''
      }`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88, y: 10 }}
        animate={{ opacity: 1, scale: fading ? 0.96 : 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col items-center"
      >
        <div className="relative">
          <div className="absolute -inset-4 rounded-[30%] bg-[#d4af5a]/15 blur-2xl pointer-events-none" />
          <AxiarEmblem className="relative w-28 h-28 sm:w-32 sm:h-32 shadow-[0_0_40px_rgba(212,175,90,0.18)]" />
        </div>
        <motion.p
          initial={{ opacity: 0, letterSpacing: '0.28em' }}
          animate={{ opacity: 1, letterSpacing: '0.44em' }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="mt-6 font-display text-3xl sm:text-4xl font-medium pl-[0.44em] text-white"
        >
          AXIAR
        </motion.p>
        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 0.65, y: 0 }}
          transition={{ duration: 0.45, delay: 0.24 }}
          className="mt-2 font-mono-tabular text-[11px] tracking-[0.28em] text-[#d4af5a]"
        >
          VERSION 7.0
        </motion.p>
      </motion.div>
    </motion.div>
  );
};
