import React, { useState, useEffect, useRef } from 'react';
import { Lock, ShieldAlert, KeyRound, ArrowRight, Delete, Fingerprint } from 'lucide-react';
import { verifyOfflinePin, getOfflineLockoutStatus } from '../../services/offlinePinAuth';
import { isBiometricsSupported, isBiometricsConfigured, verifyBiometrics } from '../../services/biometrics';

interface OfflineUnlockModalProps {
  isOpen: boolean;
  user: {
    id: string;
    username: string;
    email: string;
  };
  onUnlockSuccess: () => void;
  title?: string;
  subtitle?: string;
  isOfflineMode?: boolean;
  onLogout?: () => void;
}

export const OfflineUnlockModal: React.FC<OfflineUnlockModalProps> = ({
  isOpen,
  user,
  onUnlockSuccess,
  title,
  subtitle,
  isOfflineMode = true,
  onLogout,
}) => {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [lockout, setLockout] = useState(() => getOfflineLockoutStatus(user.id));
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!errorMsg) return;
    setIsShaking(false);
    const raf = requestAnimationFrame(() => setIsShaking(true));
    const timer = setTimeout(() => setIsShaking(false), 380);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [errorMsg]);

  // Check if biometrics configured for this user
  useEffect(() => {
    isBiometricsSupported().then((supported) => {
      if (supported && isBiometricsConfigured(user.id)) {
        setHasBiometrics(true);
      }
    });
  }, [user.id]);

  // Keep lockout status updated
  useEffect(() => {
    const interval = setInterval(() => {
      setLockout(getOfflineLockoutStatus(user.id));
    }, 15000);
    return () => clearInterval(interval);
  }, [user.id]);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setErrorMsg(null);
      setLockout(getOfflineLockoutStatus(user.id));
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, user.id]);

  const triggerBiometrics = async () => {
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const res = await verifyBiometrics(user.id);
      if (res.success) {
        onUnlockSuccess();
      } else {
        setErrorMsg(res.error || 'Biometric verification failed.');
      }
    } catch {
      setErrorMsg('Failed to verify biometrics. Please use your PIN.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (lockout.isLocked || pin.length >= 4 || isVerifying) return;
    const nextPin = pin + digit;
    setPin(nextPin);
    setErrorMsg(null);
    if (nextPin.length === 4) {
      triggerVerification(nextPin);
    }
  };

  const handleBackspace = () => {
    if (lockout.isLocked || isVerifying) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMsg(null);
  };

  const triggerVerification = async (pinToVerify: string) => {
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const result = await verifyOfflinePin(user.id, pinToVerify);
      if (result.success) {
        onUnlockSuccess();
      } else {
        setErrorMsg(result.error || 'Invalid Offline PIN');
        setPin('');
        setLockout(getOfflineLockoutStatus(user.id));
      }
    } catch {
      setErrorMsg('Failed to verify PIN. Please try again.');
      setPin('');
    } finally {
      setIsVerifying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-canvas/90 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-unlock-title"
    >
      <div className="lg-card w-full max-w-sm p-6 sm:p-7 text-center space-y-5 border border-line bg-surface shadow-2xl rounded-2xl">
        {/* User Identity Header */}
        <div className="flex flex-col items-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-sunken border border-line flex items-center justify-center text-ink shadow-xs">
            <Lock className="w-5 h-5 text-accent" strokeWidth={2} />
          </div>
          <div>
            {isOfflineMode ? (
              <span className="lg-tag lg-tag-warn mb-1.5">
                Offline Mode
              </span>
            ) : (
              <span className="lg-tag lg-tag-accent mb-1.5">
                Session Protected
              </span>
            )}
            <h2 id="offline-unlock-title" className="text-base font-bold text-ink font-display">
              {title || 'Unlock Local Ledger'}
            </h2>
            <p className="text-xs text-ink-3 mt-0.5">
              {subtitle || (
                <>
                  Logged in as <strong className="text-ink">@{user.username}</strong>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Hidden physical input for keyboard support */}
        <input
          ref={inputRef}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          value={pin}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, '').slice(0, 4);
            setPin(val);
            if (val.length === 4) {
              triggerVerification(val);
            }
          }}
          disabled={lockout.isLocked || isVerifying}
          className="sr-only"
          autoFocus
        />

        {/* PIN Dot Indicators */}
        <div
          onClick={() => inputRef.current?.focus()}
          className={`flex justify-center items-center gap-4 py-2 cursor-pointer ${isShaking ? 'lg-shake' : ''}`}
        >
          {[0, 1, 2, 3].map((index) => {
            const isFilled = index < pin.length;
            return (
              <div
                key={index}
                className={`w-3.5 h-3.5 rounded-full border transition-all duration-200 ${
                  isFilled
                    ? 'bg-solid border-line-strong scale-110'
                    : 'bg-sunken border-line scale-100'
                }`}
              />
            );
          })}
        </div>

        {/* Error / Lockout Messages */}
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-neg-soft border border-line text-neg text-xs flex items-center justify-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="font-medium">{errorMsg}</span>
          </div>
        )}

        {lockout.isLocked && (
          <div className="p-3 rounded-xl bg-warn-soft border border-line text-warn text-xs space-y-1">
            <div className="font-semibold">Security Lockout Active</div>
            <p className="text-xs leading-relaxed">
              Too many failed attempts. Locked for{' '}
              <strong className="num">{lockout.lockRemainingMinutes}</strong> min to prevent unauthorized access.
            </p>
          </div>
        )}

        {/* Numeric Keypad for Mobile & Touch */}
        <div className="grid grid-cols-3 gap-2 pt-1 max-w-[240px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              disabled={lockout.isLocked || isVerifying}
              className="h-12 rounded-xl text-sm font-semibold text-ink bg-sunken hover:bg-surface border border-line active:scale-95 transition-all num disabled:opacity-40"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setPin('');
              setErrorMsg(null);
            }}
            disabled={pin.length === 0 || isVerifying}
            className="h-12 rounded-xl text-xs font-medium text-ink-3 hover:text-ink bg-transparent transition-colors disabled:opacity-30"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={lockout.isLocked || isVerifying}
            className="h-12 rounded-xl text-sm font-semibold text-ink bg-sunken hover:bg-surface border border-line active:scale-95 transition-all num disabled:opacity-40"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={pin.length === 0 || isVerifying}
            className="h-12 rounded-xl flex items-center justify-center text-ink-3 hover:text-ink bg-transparent transition-colors disabled:opacity-30"
            aria-label="Backspace"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>

        {/* Biometrics Quick Unlock */}
        {hasBiometrics && (
          <div className="pt-1 max-w-[240px] mx-auto w-full">
            <button
              type="button"
              onClick={triggerBiometrics}
              disabled={lockout.isLocked || isVerifying}
              className="w-full h-11 rounded-xl text-xs font-semibold text-accent bg-accent-soft hover:bg-surface border border-line-strong flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40"
            >
              <Fingerprint className="w-4 h-4 text-accent" strokeWidth={2} />
              <span>Unlock with Fingerprint / Face ID</span>
            </button>
          </div>
        )}

        {/* Informational Footer */}
        <div className="pt-2 border-t border-line text-xs text-ink-3 leading-relaxed space-y-2">
          <span className="block">
            {isOfflineMode
              ? 'Offline security protects your locally stored records. When connected to the internet, sign in using your standard account password.'
              : 'Your session remains safe while locked. Enter your 4-digit PIN or scan biometrics to resume.'}
          </span>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="text-xs font-semibold text-neg hover:underline"
            >
              Sign out instead
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

