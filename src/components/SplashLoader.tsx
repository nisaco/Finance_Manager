import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { LedgerLogo } from './LedgerLogo';

interface SplashLoaderProps {
  onComplete: () => void;
  minDurationMs?: number;
}

export const SplashLoader: React.FC<SplashLoaderProps> = ({
  onComplete,
  minDurationMs = 1150,
}) => {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFadingOut(true);
      const exitTimer = setTimeout(() => {
        onComplete();
      }, 400); // 400ms silky exit fade
      return () => clearTimeout(exitTimer);
    }, minDurationMs);

    return () => clearTimeout(timer);
  }, [minDurationMs, onComplete]);

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-canvas text-ink transition-all duration-400 ease-out select-none ${
        fadingOut ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <div className="relative z-10 flex flex-col items-center space-y-6">
        <div className="relative group">
          <motion.div
            animate={{
              rotate: [-14, 14, -14],
              scale: [1, 1.04, 1],
            }}
            transition={{
              rotate: {
                repeat: Infinity,
                duration: 2.4,
                ease: 'easeInOut',
              },
              scale: {
                repeat: Infinity,
                duration: 2.4,
                ease: 'easeInOut',
              },
            }}
            className="will-change-transform drop-shadow-xl"
          >
            <LedgerLogo size={80} />
          </motion.div>
        </div>

        <div className="text-center space-y-1.5">
          <div className="text-sm font-bold tracking-[0.25em] uppercase text-ink">
            Fimara
          </div>
          <div className="t-eyebrow text-ink-3">
            Financial OS
          </div>
        </div>

        <div className="w-32 h-[3px] rounded-full bg-line overflow-hidden relative mt-2">
          <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-transparent via-ink to-transparent w-full rounded-full animate-shimmer" />
        </div>
      </div>

      <div className="absolute bottom-8 t-eyebrow text-ink-3">
        End-to-End Encrypted
      </div>
    </div>
  );
};
