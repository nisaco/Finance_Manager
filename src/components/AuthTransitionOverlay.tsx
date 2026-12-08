import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

interface AuthTransitionOverlayProps {
  mode: 'login' | 'register';
  usernameOrEmail?: string;
}

export const AuthTransitionOverlay: React.FC<AuthTransitionOverlayProps> = ({
  mode,
  usernameOrEmail,
}) => {
  const [stepIndex, setStepIndex] = useState(0);

  const steps =
    mode === 'login'
      ? [
          'Verifying encrypted credentials...',
          'Establishing secure cryptographic session...',
          'Decrypting ledger vaults & portfolios...',
        ]
      : [
          'Initializing multi-user vault architecture...',
          'Generating zero-knowledge profile security...',
          'Preparing your personal financial dashboard...',
        ];

  useEffect(() => {
    const interval = setInterval(() => {
      setStepIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 650);

    return () => clearInterval(interval);
  }, [steps.length]);

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="relative w-full max-w-sm rounded-3xl bg-surface border border-line shadow-2xl p-7 text-center flex flex-col items-center space-y-5 animate-in zoom-in-95 duration-250">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-[2.5px] border-line" />
          <div className="absolute inset-0 rounded-full border-[2.5px] border-transparent border-t-ink border-r-ink-3 animate-spin-smooth" />
          <div className="w-10 h-10 rounded-full border-[2px] border-transparent border-b-pos animate-[spin_1.5s_linear_infinite_reverse]" />
          <div className="absolute w-6 h-6 rounded-full bg-sunken border border-line flex items-center justify-center">
            {mode === 'login' ? (
              <Lock className="w-3 h-3 text-ink" strokeWidth={1.7} />
            ) : (
              <ShieldCheck className="w-3 h-3 text-pos" strokeWidth={1.7} />
            )}
          </div>
        </div>

        <div className="space-y-1.5 z-10">
          <h3 className="t-card">
            {mode === 'login' ? 'Authenticating Session' : 'Creating Account'}
          </h3>
          <p className="t-meta min-h-[18px] transition-all duration-300">
            {steps[stepIndex]}
          </p>
          {usernameOrEmail && (
            <div className="pt-1">
              <span className="lg-tag max-w-[220px] truncate">
                {usernameOrEmail}
              </span>
            </div>
          )}
        </div>

        <div className="w-40 h-[2px] rounded-full bg-line overflow-hidden relative">
          <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-transparent via-ink to-transparent w-full rounded-full animate-shimmer" />
        </div>
      </div>
    </div>
  );
};
