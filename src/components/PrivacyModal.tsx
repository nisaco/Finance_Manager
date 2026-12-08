import React from 'react';
import { X, Lock, ShieldCheck, CheckCircle2 } from 'lucide-react';

interface PrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  isAccepted?: boolean;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({
  isOpen,
  onClose,
  onAccept,
  isAccepted = false,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="lg-scrim z-50 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
    >
      <div
        className="lg-sheet max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="lg-sheet-grip mb-1" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-line bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sunken border border-line flex items-center justify-center text-ink">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2 id="privacy-modal-title" className="t-card">
                Privacy Policy
              </h2>
              <p className="t-meta">
                Data Protection &amp; Confidentiality Standards • Fimara
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg-iconbtn"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-sm text-ink-2 leading-relaxed">
          <section className="space-y-2">
            <h3 className="font-semibold text-ink flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-pos shrink-0" /> 1. Information We Collect
            </h3>
            <p className="text-xs leading-5">
              When creating an account on Fimara, we collect your chosen username, email address, cryptographically salted password hash, and the exact timestamp of your legal terms acceptance. When you track finances, your profile configurations, financial records, budget allocations, savings goals, and debts are stored securely in dedicated, isolated collections.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-ink">
              2. Purpose of Email Collection &amp; Paystack Integration
            </h3>
            <p className="text-xs leading-5">
              Your email is specifically designated for:
            </p>
            <ul className="list-disc pl-5 text-xs space-y-1 text-ink-3">
              <li>Providing transaction references and instant electronic payment receipts for Paystack transactions.</li>
              <li>Account security verification, password recovery, and critical security notices.</li>
              <li>Audit log transparency and settlement reconciliations.</li>
            </ul>
            <p className="text-xs leading-5 mt-1">
              We never sell, rent, or lease your email address or financial records to third-party advertisers.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-ink">
              3. Data Security &amp; Cryptographic Hashing
            </h3>
            <p className="text-xs leading-5">
              Passwords and profile PINs are never stored in plaintext; they are secured using industry-standard bcrypt hashing algorithms. Sensitive session credentials are transmitted exclusively over encrypted HTTPS/TLS channels with HTTP-only cookies and Bearer tokens.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-ink">
              4. Multi-Profile Isolation
            </h3>
            <p className="text-xs leading-5">
              Each user’s workspace strictly isolates profiles and monetary records from other registered users. Within your account, profile locking adds a zero-knowledge PIN layer to safeguard discrete budgets or business ledgers from unauthorized casual viewing.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-ink">
              5. Data Retention &amp; User Rights
            </h3>
            <p className="text-xs leading-5">
              You retain full ownership of your financial data. You may export your transaction ledgers in standardized CSV formats at any time, edit profiles, lock sensitive categories, or delete records directly through your dashboard.
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-line bg-sunken shrink-0">
          <div className="t-meta">
            Strict privacy and end-to-end data isolation.
          </div>
          <div className="flex items-center gap-2">
            {onAccept && !isAccepted && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="lg-btn lg-btn-solid lg-btn-sm"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Agree &amp; Confirm</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="lg-btn lg-btn-quiet lg-btn-sm"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
