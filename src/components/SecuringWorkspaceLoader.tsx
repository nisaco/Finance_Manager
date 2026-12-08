import React from 'react';
import { motion } from 'motion/react';
import { LedgerLogo } from './LedgerLogo';

interface SecuringWorkspaceLoaderProps {
  message?: string;
  subtext?: string;
}

export const SecuringWorkspaceLoader: React.FC<SecuringWorkspaceLoaderProps> = ({
  message = 'Securing Workspace',
  subtext = 'Verifying Secure Session',
}) => {
  return (
    <div
      id="securing-workspace-loader"
      className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4 select-none relative overflow-hidden"
    >
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative mb-5 flex items-center justify-center">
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
            className="relative will-change-transform drop-shadow-xl"
            aria-label="Fimara Logo Loading Animation"
          >
            <LedgerLogo size={56} />
          </motion.div>
        </div>

        <div className="flex items-center text-xs font-mono tracking-[0.2em] text-ink-3 uppercase select-none">
          <span>{message}</span>
          <span className="inline-flex tracking-normal ml-0.5 text-xs font-bold leading-none select-none">
            <motion.span
              animate={{ opacity: [0.15, 1, 0.15] }}
              transition={{
                repeat: Infinity,
                duration: 1.4,
                delay: 0,
                ease: 'easeInOut',
              }}
            >
              .
            </motion.span>
            <motion.span
              animate={{ opacity: [0.15, 1, 0.15] }}
              transition={{
                repeat: Infinity,
                duration: 1.4,
                delay: 0.28,
                ease: 'easeInOut',
              }}
            >
              .
            </motion.span>
            <motion.span
              animate={{ opacity: [0.15, 1, 0.15] }}
              transition={{
                repeat: Infinity,
                duration: 1.4,
                delay: 0.56,
                ease: 'easeInOut',
              }}
            >
              .
            </motion.span>
          </span>
        </div>

        {subtext && (
          <div className="mt-4 t-eyebrow text-ink-3">
            {subtext}
          </div>
        )}
      </div>
    </div>
  );
};
