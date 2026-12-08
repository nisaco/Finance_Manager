import React from 'react';
import { X, Shield, FileText, CheckCircle2 } from 'lucide-react';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  isAccepted?: boolean;
}

export const TermsModal: React.FC<TermsModalProps> = ({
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
      aria-labelledby="terms-modal-title"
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
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 id="terms-modal-title" className="t-card">
                Terms and Conditions
              </h2>
              <p className="t-meta">
                Last updated: January 2026 • Fimara Financial Platform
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
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 text-sm text-ink-2 leading-relaxed">

          {/* Prominent Legal Disclaimer Callout */}
          <div className="p-4 rounded-xl bg-warn-soft border border-line text-ink space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-warn">
              <Shield className="w-4 h-4 shrink-0" />
              <span>IMPORTANT LEGAL NOTICE &amp; NON-BANK STATUS</span>
            </div>
            <p className="leading-relaxed text-ink-2">
              Fimara is a financial management software tool and digital budgeting system. <strong className="text-ink">Fimara is NOT a bank, NOT a depository institution, NOT an investment fund, and does NOT generate income or pay interest.</strong> You cannot earn percentages or yields on savings goals. All features are self-directed budgeting mechanisms.
            </p>
          </div>

          <section className="space-y-2">
            <h3 className="font-bold text-ink flex items-center gap-1.5 text-sm">
              <Shield className="w-4 h-4 text-pos shrink-0" /> 1. Non-Banking &amp; Non-Yield Generating Principle
            </h3>
            <p className="text-xs leading-5">
              You explicitly acknowledge and agree that Fimara is solely a technology and ledger management platform. Fimara does not operate as a financial institution or investment advisor. <strong className="text-ink">Savings goals and vaults do NOT earn interest, percentages, capital gains, or yields.</strong> We are not an income generator. Any balance shown in a savings goal represents funds ring-fenced from your own deposits for your personal budgeting milestones.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              2. Payment Collection &amp; Licensed Custodial Rails
            </h3>
            <p className="text-xs leading-5">
              Fimara does not custody or hold customer funds directly on its own balance sheet. All deposit inflows and withdrawal disbursements are collected, routed, and processed via certified, licensed third-party Payment Service Providers (specifically <strong className="text-ink">Paystack Payments Limited</strong> and partner commercial banks and Mobile Money telecommunication operators including MTN MoMo, Telecel Cash, and AirtelTigo Money). Deposit receipts and transaction references are transmitted electronically to your registered email address.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              3. User Right to Withdraw Funds &amp; Next Working Day Payout Timeline
            </h3>
            <p className="text-xs leading-5">
              Users retain unalienable ownership of their deposited principal and are entitled to request the withdrawal of their available savings vault balances at any time via the platform’s <strong className="text-ink">Withdraw Funds / Request Payout</strong> interface. Outbound payouts are settled to the user's verified Mobile Money wallet or nominated commercial bank account.
            </p>
            <p className="text-xs leading-5">
              <strong className="text-ink">Disbursement Timeline:</strong> To safeguard user balances and maintain rigorous anti-fraud clearance, all approved withdrawals are dispatched to the recipient on the <strong className="text-ink">next working day (T+1 business day)</strong> from the date and time the withdrawal request was issued (excluding public holidays and non-banking weekends).
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              4. Standard Transaction &amp; Disbursement Fees (2.0%)
            </h3>
            <p className="text-xs leading-5">
              To cover third-party payment gateway transaction settlement costs, telecommunication network wallet transfer levies, clearing house charges, and technical system infrastructure operations, a non-negotiable <strong className="text-ink">2.0% protocol processing &amp; disbursement fee</strong> is automatically assessed and deducted from the gross requested withdrawal amount at the moment of payout.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              5. Time-Locked Discipline Vaults &amp; Early Liquidation Penalty (10.0%)
            </h3>
            <p className="text-xs leading-5">
              Users may voluntarily designate a savings goal as a <strong className="text-ink">Time-Locked Vault</strong> for fixed maturity terms (e.g., 30, 90, 180, or 365 days) as a personal self-discipline commitment against impulsive spending. By setting a locked vault, you explicitly agree to the following enforceable terms:
            </p>
            <ul className="text-xs leading-5 list-disc pl-5 space-y-1 text-ink-3">
              <li>
                <strong className="text-ink">Early Liquidation Penalty:</strong> If you elect to unlock, liquidate, or withdraw funds from a time-locked vault <em>prior to the agreed maturity date</em>, an <strong className="text-ink">Early Liquidation Penalty of 10.0%</strong> of the withdrawn amount shall be deducted from your payout, in addition to the standard 2.0% processing fee (total 12.0% deduction).
              </li>
              <li>
                <strong className="text-ink">Post-Maturity Withdrawals:</strong> If you withdraw funds on or after the scheduled lock maturity date, NO penalty is charged (only the standard 2.0% processing fee applies).
              </li>
              <li>
                <strong className="text-ink">Liquidated Damages Agreement:</strong> You acknowledge that this penalty is not punitive, but represents agreed-upon liquidated damages to enforce your voluntary commitment and offset administrative overheads.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              6. Security, Profile Locks &amp; User Liability
            </h3>
            <p className="text-xs leading-5">
              Fimara equips users with optional multi-profile PIN locks and session safeguards. You are solely responsible for maintaining the confidentiality of your credentials and PIN codes. Fimara will not be liable for any unauthorized transfers, data breaches, or compromised payouts resulting from device theft, shared credentials, or incorrect account/wallet numbers provided by the user.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              7. Absolute Limitation of Liability &amp; Hold Harmless
            </h3>
            <p className="text-xs leading-5">
              To the fullest extent permissible by applicable law, you agree to <strong className="text-ink">fully indemnify, defend, and hold harmless Fimara, its creators, operators, and affiliates</strong> from and against any claims, losses, damages, liabilities, regulatory inquiries, or expenses (including legal fees) arising out of your use of the platform, third-party payment gateway downtime (including Paystack or telecommunication network outages), inaccurate financial inputs, or delays in payout disbursement. You agree that Fimara’s total aggregate liability shall under no circumstances exceed the total fees collected directly from your account in the preceding 30 days.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-bold text-ink text-sm">
              8. Compliance with Financial Regulations &amp; Anti-Money Laundering (AML)
            </h3>
            <p className="text-xs leading-5">
              You agree not to utilize Fimara for any unlawful activity, money laundering, terrorist financing, or fraudulent transactions. Fimara and its payment partners reserve the right to freeze suspicious transfers, request proof of identity, or report unlawful conduct to relevant regulatory authorities without prior notice.
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-line bg-sunken shrink-0">
          <div className="t-meta">
            Mandatory acceptance required for registration.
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
