import React, { useState, useEffect } from 'react';
import { Lock, ArrowRight, Delete, X, ShieldAlert } from 'lucide-react';
import { Profile } from '../../types';
import { useLedger } from '../../context/LedgerContext';
import { WhyDisabledButton } from '../common/TactileControls';

interface ProfileLockModalProps {
  profile: Profile | null;
  isOpen: boolean;
  onClose: () => void;
  onUnlockSuccess?: () => void;
}

export const ProfileLockModal: React.FC<ProfileLockModalProps> = ({
  profile,
  isOpen,
  onClose,
  onUnlockSuccess,
}) => {
  const { unlockProfile } = useLedger();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isShaking, setIsShaking] = useState(false);

  useEffect(() => {
    if (!error) return;
    setIsShaking(false);
    const raf = requestAnimationFrame(() => setIsShaking(true));
    const timer = setTimeout(() => setIsShaking(false), 380);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [error]);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
      setIsSubmitting(false);
      setIsShaking(false);
    }
  }, [isOpen, profile]);

  if (!isOpen || !profile) return null;

  const handleDigit = (digit: string) => {
    if (pin.length < 6) {
      setError('');
      setPin((prev) => prev + digit);
    }
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setError('');
    setPin('');
  };

  const handleSubmit = async (pinToSubmit = pin) => {
    if (pinToSubmit.length < 4 || isSubmitting) return;
    setIsSubmitting(true);
    setError('');

    try {
      const success = await unlockProfile(profile.id, pinToSubmit);
      if (success) {
        onUnlockSuccess?.();
        onClose();
      } else {
        setError('Incorrect PIN for this profile');
        setPin('');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to verify PIN');
      setPin('');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Allow physical keyboard typing
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key >= '0' && e.key <= '9') {
      handleDigit(e.key);
    } else if (e.key === 'Backspace') {
      handleBackspace();
    } else if (e.key === 'Enter') {
      handleSubmit();
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div
      className="lg-scrim z-[110] focus:outline-none animate-in fade-in duration-150"
      onKeyDown={handleKeyDown}
      onClick={onClose}
      tabIndex={0}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-lock-title"
    >
      <div
        className="lg-sheet max-w-sm shadow-2xl p-5 sm:p-6 text-center relative"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="lg-sheet-grip mb-3" aria-hidden="true" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="lg-iconbtn absolute top-4 right-4"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Profile Avatar Icon */}
        <div
          className="w-12 h-12 rounded-xl text-white flex items-center justify-center mx-auto mb-3 shadow-sm"
          style={{ backgroundColor: profile.color || 'var(--lg-ink)' }}
        >
          <Lock className="w-6 h-6 stroke-[2.2]" />
        </div>

        <h2 id="profile-lock-title" className="t-title">
          Unlock {profile.name}
        </h2>
        <p className="t-meta mt-1">
          Enter the security PIN to access this private profile
        </p>

        {/* PIN Indicators */}
        <div className={`flex justify-center gap-3 my-5 ${isShaking ? 'lg-shake' : ''}`}>
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-3.5 h-3.5 rounded-full border transition-all ${
                pin.length > idx
                  ? 'bg-solid border-line-strong scale-110 shadow-xs'
                  : 'bg-sunken border-line'
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="mb-4 p-2.5 bg-neg-soft border border-line rounded-xl text-xs text-neg font-medium flex items-center justify-center gap-1.5 animate-in fade-in">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2 max-w-[240px] mx-auto mb-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num.toString())}
              className="h-12 rounded-xl bg-sunken hover:bg-surface text-ink text-lg num font-bold border border-line transition-all active:scale-95 flex items-center justify-center shadow-xs cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="h-12 rounded-xl bg-sunken hover:bg-surface text-ink-3 text-xs font-semibold border border-line flex items-center justify-center cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl bg-sunken hover:bg-surface text-ink text-lg num font-bold border border-line transition-all active:scale-95 flex items-center justify-center shadow-xs cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-12 rounded-xl bg-sunken hover:bg-surface text-ink-3 border border-line flex items-center justify-center cursor-pointer"
            aria-label="Backspace"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>

        {/* Submit & Cancel */}
        <div className="space-y-2 max-w-[240px] mx-auto">
          <WhyDisabledButton
            onClick={() => handleSubmit()}
            disabled={isSubmitting || pin.length < 4}
            reason={isSubmitting ? 'Verifying PIN...' : 'Enter at least 4 digits to unlock'}
            className="w-full py-2.5 lg-btn lg-btn-solid justify-center"
          >
            <span>{isSubmitting ? 'Verifying...' : 'Unlock Profile'}</span>
            <ArrowRight className="w-4 h-4 ml-1" strokeWidth={1.75} />
          </WhyDisabledButton>
          <button
            type="button"
            onClick={onClose}
            className="lg-btn lg-btn-ghost lg-btn-sm w-full justify-center"
          >
            Cancel
          </button>
        </div>

      </div>
    </div>
  );
};
