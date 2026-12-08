import React, { useState } from 'react';
import { Shield, Key, Eye, EyeOff, Loader2, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLedger } from '../../context/LedgerContext';
import { WhyDisabledButton } from '../common/TactileControls';

interface StealthAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const StealthAdminModal: React.FC<StealthAdminModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { adminLogin } = useAuth();
  const { notify } = useLedger();
  const [secretKey, setSecretKey] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);

  React.useEffect(() => {
    if (!error) return;
    setIsShaking(false);
    const raf = requestAnimationFrame(() => setIsShaking(true));
    const timer = setTimeout(() => setIsShaking(false), 380);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [error]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretKey.trim()) {
      setError('Please enter the Admin Secret Key.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await adminLogin(secretKey.trim());
      if (res.success) {
        notify('Stealth Admin clearance verified. Administrative privileges unlocked.', 'info');
        setSecretKey('');
        onClose();
        onSuccess();
      } else {
        setError(res.error || 'Authentication failed.');
      }
    } catch (err: any) {
      setError(err.message || 'Invalid admin secret key. Access denied.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="lg-scrim z-50 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stealth-admin-title"
    >
      <div
        className={`lg-sheet max-w-md text-ink shadow-2xl p-5 sm:p-6 relative overflow-hidden ${isShaking ? 'lg-shake' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="lg-sheet-grip mb-3" aria-hidden="true" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="lg-iconbtn absolute top-4 right-4"
          aria-label="Close stealth dialog"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4 pr-10">
          <div className="w-10 h-10 rounded-xl bg-solid text-on-solid flex items-center justify-center shadow-xs shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="stealth-admin-title" className="t-card">Stealth Security Clearance</h2>
              <span className="lg-tag lg-tag-warn">
                5-Tap Auth
              </span>
            </div>
            <p className="t-meta mt-0.5">Owner &amp; Admin Master Verification</p>
          </div>
        </div>

        <p className="t-meta leading-relaxed mb-4 bg-sunken p-3.5 rounded-xl border border-line">
          Enter the <code className="text-ink font-bold num">ADMIN_SECRET_KEY</code> defined in your platform environment to instantly unlock the Admin Portal and elevate your session.
        </p>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-neg-soft border border-line text-neg text-xs mb-4">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="lg-label block">
              Admin Secret Key
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-ink-3">
                <Key className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                placeholder="Enter ADMIN_SECRET_KEY..."
                autoFocus
                className="lg-input pl-9 pr-12 num"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink hover:bg-sunken transition-colors cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="lg-btn lg-btn-quiet lg-btn-sm"
            >
              Cancel
            </button>
            <div className="sm:w-auto">
              <WhyDisabledButton
                type="submit"
                disabled={isLoading || !secretKey.trim()}
                reason={isLoading ? 'Verifying admin key...' : 'Enter your admin secret key'}
                className="lg-btn lg-btn-solid lg-btn-sm flex items-center gap-1.5"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Unlock Admin Portal</span>
                  </>
                )}
              </WhyDisabledButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
