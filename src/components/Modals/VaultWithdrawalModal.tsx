import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  Building2,
  ShieldAlert,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Goal } from '../../types';
import { api } from '../../api/client';
import { useLedger } from '../../context/LedgerContext';
import { SlideToConfirm } from '../common/TactileControls';

interface VaultWithdrawalModalProps {
  isOpen: boolean;
  onClose: () => void;
  goal: Goal | null;
  onSuccess?: () => void;
}

interface BankItem {
  name: string;
  code: string;
  type: 'mobile_money' | 'bank';
}

const DEFAULT_PROVIDERS: BankItem[] = [
  { name: 'MTN Mobile Money', code: 'MTN', type: 'mobile_money' },
  { name: 'Telecel Cash (Vodafone)', code: 'VOD', type: 'mobile_money' },
  { name: 'AirtelTigo Money', code: 'ATL', type: 'mobile_money' },
  { name: 'GCB Bank Limited', code: '040100', type: 'bank' },
  { name: 'Ecobank Ghana', code: '130100', type: 'bank' },
  { name: 'Absa Bank Ghana', code: '030100', type: 'bank' },
  { name: 'Stanbic Bank Ghana', code: '190100', type: 'bank' },
  { name: 'Fidelity Bank Ghana', code: '240100', type: 'bank' },
  { name: 'Zenith Bank Ghana', code: '120100', type: 'bank' },
  { name: 'CalBank Limited', code: '140100', type: 'bank' },
  { name: 'Access Bank Ghana', code: '280100', type: 'bank' },
  { name: 'Standard Chartered Bank', code: '020100', type: 'bank' },
];

export const VaultWithdrawalModal: React.FC<VaultWithdrawalModalProps> = ({
  isOpen,
  onClose,
  goal,
  onSuccess,
}) => {
  const { showNotification, loadData } = useLedger();

  const [providers, setProviders] = useState<BankItem[]>(DEFAULT_PROVIDERS);
  const [selectedBankCode, setSelectedBankCode] = useState('MTN');
  const [bankOrProvider, setBankOrProvider] = useState('MTN Mobile Money');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState<string>('');
  const [isResolving, setIsResolving] = useState(false);
  const [isResolved, setIsResolved] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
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
    if (!isOpen) return;
    let isMounted = true;
    api.getPaystackBanks('ghana')
      .then((banks) => {
        if (!isMounted || !Array.isArray(banks) || banks.length === 0) return;
        const codeSet = new Set<string>();
        const merged: BankItem[] = [];
        for (const p of DEFAULT_PROVIDERS) {
          if (!codeSet.has(p.code)) {
            codeSet.add(p.code);
            merged.push(p);
          }
        }
        for (const b of banks) {
          if (!codeSet.has(b.code)) {
            codeSet.add(b.code);
            merged.push({
              name: b.name,
              code: b.code,
              type: b.type === 'mobile_money' ? 'mobile_money' : 'bank',
            });
          }
        }
        setProviders(merged);
      })
      .catch((e) => console.warn('Could not fetch live banks list:', e));

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !goal) return;
    setSubmitStatus('idle');
    setError(null);
    setIsShaking(false);
    const currentBal = Number(goal.current || 0);
    setWithdrawAmount(currentBal > 0 ? String(currentBal) : '');

    const dest = goal.paystackDestination;
    if (dest && dest.type === 'paystack_recipient' && dest.accountNumber) {
      if (dest.bankCode) setSelectedBankCode(dest.bankCode);
      if (dest.bankName) setBankOrProvider(dest.bankName);
      setAccountNumber(dest.accountNumber);
      if (dest.accountName) {
        setAccountName(dest.accountName);
        setIsResolved(true);
      }
    } else {
      setSelectedBankCode('MTN');
      setBankOrProvider('MTN Mobile Money');
      setAccountNumber('');
      setAccountName('');
      setIsResolved(false);
      setResolveError(null);
    }
  }, [isOpen, goal]);

  useEffect(() => {
    const cleanNum = accountNumber.replace(/\s+/g, '');
    if (cleanNum.length < 9) {
      setIsResolved(false);
      setResolveError(null);
      return;
    }

    let isCurrent = true;
    const timer = setTimeout(async () => {
      setIsResolving(true);
      setResolveError(null);
      try {
        const res = await api.resolveAccount(cleanNum, selectedBankCode);
        if (isCurrent) {
          setAccountName(res.accountName);
          setIsResolved(true);
          setResolveError(null);
        }
      } catch (err: any) {
        if (isCurrent) {
          console.warn('Account resolution error:', err);
          setIsResolved(false);
          setResolveError(err?.message || 'Could not auto-verify account name');
        }
      } finally {
        if (isCurrent) {
          setIsResolving(false);
        }
      }
    }, 450);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [accountNumber, selectedBankCode]);

  const handleBankChange = (code: string) => {
    setSelectedBankCode(code);
    const found = providers.find((p) => p.code === code);
    if (found) {
      setBankOrProvider(found.name);
    }
    setIsResolved(false);
  };

  const handleManualResolve = async () => {
    const cleanNum = accountNumber.replace(/\s+/g, '');
    if (cleanNum.length < 9) {
      setResolveError('Please enter at least 9 or 10 digits');
      return;
    }
    setIsResolving(true);
    setResolveError(null);
    try {
      const res = await api.resolveAccount(cleanNum, selectedBankCode);
      setAccountName(res.accountName);
      setIsResolved(true);
      setResolveError(null);
    } catch (err: any) {
      setIsResolved(false);
      setResolveError(err?.message || 'Could not resolve account name');
    } finally {
      setIsResolving(false);
    }
  };

  if (!isOpen || !goal) return null;

  const currency = goal.currency || 'GHS';
  const availableBalance = Number(goal.current || 0);
  const parsedWithdrawAmount = parseFloat(withdrawAmount);
  const numericAmount = isNaN(parsedWithdrawAmount) ? 0 : parsedWithdrawAmount;

  const now = new Date();
  const deadline = goal.deadline ? new Date(goal.deadline) : null;
  const isEarly = Boolean(deadline && now < deadline);

  const standardFeePercent = 2;
  const earlyPenaltyPercent = isEarly ? 10 : 0;
  const totalFeePercent = standardFeePercent + earlyPenaltyPercent;

  const standardFeeAmount = Number(((numericAmount * standardFeePercent) / 100).toFixed(2));
  const earlyPenaltyAmount = Number(((numericAmount * earlyPenaltyPercent) / 100).toFixed(2));
  const totalFeeAmount = Number((standardFeeAmount + earlyPenaltyAmount).toFixed(2));
  const netPayoutAmount = Number(Math.max(0, numericAmount - totalFeeAmount).toFixed(2));
  const remainingVaultBalance = Number(Math.max(0, availableBalance - numericAmount).toFixed(2));

  const isAmountExceeded = numericAmount > availableBalance;
  const isAmountInvalid = numericAmount <= 0;
  const isPartialWithdrawal = numericAmount > 0 && numericAmount < availableBalance;

  const handleQuickPercent = (pct: number) => {
    if (availableBalance <= 0) return;
    if (pct === 100) {
      setWithdrawAmount(String(availableBalance));
    } else {
      const val = Number(((availableBalance * pct) / 100).toFixed(2));
      setWithdrawAmount(String(val));
    }
    setError(null);
  };

  const disabledReason =
    availableBalance <= 0
      ? 'This vault has no funds available to withdraw'
      : isAmountInvalid
        ? 'Enter a withdrawal amount greater than 0'
        : isAmountExceeded
          ? `Amount exceeds available ${currency} ${availableBalance.toLocaleString()}`
          : !accountNumber.trim()
            ? 'Enter your payout account or mobile money number'
            : !accountName.trim()
              ? 'Enter the account holder full name'
              : undefined;

  const executeWithdrawal = async () => {
    if (availableBalance <= 0) {
      setError('This savings vault has no funds available to withdraw');
      return;
    }

    if (isAmountInvalid) {
      setError('Please enter a valid withdrawal amount greater than 0');
      return;
    }

    if (isAmountExceeded) {
      setError(`Withdrawal amount cannot exceed your available vault balance of ${currency} ${availableBalance.toLocaleString()}`);
      return;
    }

    if (!accountNumber.trim() || !accountName.trim()) {
      setError('Please provide your payout account number and account holder name');
      return;
    }

    setSubmitStatus('loading');
    setError(null);

    try {
      await api.requestVaultWithdrawal(goal.id, {
        amount: numericAmount,
        bankOrProvider,
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
      });

      setSubmitStatus('success');
      showNotification(
        `Withdrawal request submitted! Net payout of ${currency} ${netPayoutAmount.toLocaleString()} queued for approval.${
          isPartialWithdrawal ? ` Remaining in vault: ${currency} ${remainingVaultBalance.toLocaleString()}` : ''
        }`,
        'success'
      );
      await loadData();
      if (onSuccess) onSuccess();
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err: any) {
      console.error('Withdrawal failed:', err);
      setSubmitStatus('idle');
      setError(err?.response?.data?.error || err.message || 'Failed to submit withdrawal request');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeWithdrawal();
  };

  return (
    <div
      className="lg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Savings Vault Withdrawal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`lg-sheet relative max-w-lg p-0 overflow-hidden max-h-[92vh] flex flex-col ${isShaking ? 'lg-shake' : ''}`}>
        <div className="lg-sheet-grip sm:hidden" aria-hidden="true" />
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-line shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0 pr-2">
            <div className="w-8 h-8 rounded-xl bg-pos-soft flex items-center justify-center text-pos border border-line shrink-0">
              <Building2 className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base text-ink">Savings Vault Withdrawal</h2>
              <p className="text-xs text-ink-3 truncate">
                {goal.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lg-iconbtn shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form content */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-neg-soft border border-line flex items-start space-x-2.5 text-xs text-neg">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-neg" />
              <span>{error}</span>
            </div>
          )}

          {/* Maturity Status Alert */}
          {isEarly ? (
            <div className="p-3.5 rounded-xl bg-warn-soft border border-line space-y-1.5">
              <div className="flex items-center space-x-2 text-warn font-semibold text-xs">
                <ShieldAlert className="w-4 h-4 text-warn shrink-0" />
                <span>Early Withdrawal Notice ({totalFeePercent}% Deduction)</span>
              </div>
              <p className="text-xs text-ink-3 leading-relaxed">
                This vault maturity date is set for <strong className="font-mono-num num text-ink">{deadline?.toLocaleDateString()}</strong>. A <strong className="text-ink">10% early break penalty</strong> plus the standard <strong className="text-ink">2% processing fee</strong> applies.
              </p>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-pos-soft border border-line space-y-1">
              <div className="flex items-center space-x-2 text-pos font-semibold text-xs">
                <CheckCircle2 className="w-4 h-4 text-pos shrink-0" />
                <span>Matured Savings Vault (2% Standard Processing Fee)</span>
              </div>
              <p className="text-xs text-ink-3 leading-relaxed">
                Target maturity date reached. Only the standard 2% administrative transfer fee applies.
              </p>
            </div>
          )}

          {/* Amount to Withdraw Card */}
          <div className="lg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label htmlFor="vault-withdraw-amount" className="lg-label text-ink">
                Amount to Withdraw
              </label>
              <div className="text-xs text-ink-3">
                Available:{' '}
                <span className="font-mono-num num font-bold text-pos whitespace-nowrap">
                  {currency} {availableBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-xs font-bold text-ink-3 pointer-events-none font-mono-num">
                {currency}
              </span>
              <input
                id="vault-withdraw-amount"
                type="number"
                step="any"
                min="0.01"
                max={availableBalance}
                required
                value={withdrawAmount}
                onChange={(e) => {
                  setWithdrawAmount(e.target.value);
                  setError(null);
                }}
                placeholder="0.00"
                className={`w-full pl-14 pr-16 lg-input text-sm font-mono-num num font-bold ${
                  isAmountExceeded ? 'border-neg text-neg' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => handleQuickPercent(100)}
                className="absolute right-2 px-2.5 py-1 text-xs font-bold rounded-lg bg-sunken border border-line text-ink hover:border-line-strong transition-colors"
              >
                ALL
              </button>
            </div>

            {/* Quick Percentage Presets */}
            <div className="grid grid-cols-4 gap-2">
              {[25, 50, 75, 100].map((pct) => {
                const targetVal = pct === 100 ? availableBalance : Number(((availableBalance * pct) / 100).toFixed(2));
                const isSelected = Math.abs(numericAmount - targetVal) < 0.01 && numericAmount > 0;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleQuickPercent(pct)}
                    className={`py-2 rounded-lg text-xs font-semibold transition-all border ${
                      isSelected
                        ? 'bg-solid text-on-solid border-transparent shadow-xs'
                        : 'bg-sunken text-ink-3 border-line hover:text-ink'
                    }`}
                  >
                    {pct === 100 ? '100%' : `${pct}%`}
                  </button>
                );
              })}
            </div>

            {isPartialWithdrawal && !isAmountExceeded && (
              <div className="p-2.5 rounded-xl bg-sunken border border-line flex items-center justify-between gap-2 text-xs text-ink-3">
                <span>Partial withdrawal</span>
                <span className="font-mono-num num whitespace-nowrap">
                  Remaining: <strong className="font-bold text-ink">{currency} {remainingVaultBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Fee & Exact Payout Breakdown */}
          <div className="p-4 rounded-xl bg-sunken border border-line space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 text-ink-3">
              <span>Requested Withdrawal Amount:</span>
              <span className="font-mono-num num font-semibold text-ink whitespace-nowrap">
                {currency} {numericAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-ink-3">
              <span>Standard Processing Fee ({standardFeePercent}%):</span>
              <span className="font-mono-num num text-neg whitespace-nowrap">
                -{currency} {standardFeeAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            {isEarly && (
              <div className="flex items-center justify-between gap-2 text-warn">
                <span>Early Break Penalty ({earlyPenaltyPercent}%):</span>
                <span className="font-mono-num num whitespace-nowrap">
                  -{currency} {earlyPenaltyAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-line flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider block text-ink">
                  Exact Payout To Receive:
                </span>
                <span className="text-xs text-ink-3">
                  Directly credited to your account
                </span>
              </div>
              <span className="text-base font-bold font-mono-num num text-pos whitespace-nowrap">
                {currency} {netPayoutAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="pt-2 border-t border-line flex items-center gap-1.5 text-xs text-ink-3">
              <ShieldCheck className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>Payouts are processed &amp; dispatched on the <strong className="text-ink">next working day (T+1)</strong>.</span>
            </div>
          </div>

          {/* Account Details */}
          <div className="space-y-3 pt-1">
            <h3 className="lg-label text-ink-3">
              Payout Destination Information
            </h3>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Bank / Mobile Money Provider
              </label>
              <select
                value={selectedBankCode}
                onChange={(e) => handleBankChange(e.target.value)}
                className="w-full lg-select text-xs"
              >
                <optgroup label="Mobile Money Networks (Ghana)">
                  {providers
                    .filter((p) => p.type === 'mobile_money')
                    .map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Commercial Banking Institutions">
                  {providers
                    .filter((p) => p.type !== 'mobile_money')
                    .map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Account / Mobile Money Number
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  required
                  placeholder="e.g. 0244123456 or Account No."
                  value={accountNumber}
                  onChange={(e) => {
                    setAccountNumber(e.target.value);
                    setIsResolved(false);
                  }}
                  className="w-full lg-input text-xs font-mono-num num pr-28"
                />

                <div className="absolute right-2 flex items-center space-x-1">
                  {isResolving ? (
                    <span className="text-xs text-ink-3 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin text-accent" strokeWidth={1.75} />
                      Fetching...
                    </span>
                  ) : isResolved ? (
                    <span className="lg-tag lg-tag-pos">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified
                    </span>
                  ) : accountNumber.replace(/\s+/g, '').length >= 9 ? (
                    <button
                      type="button"
                      onClick={handleManualResolve}
                      className="lg-btn lg-btn-quiet lg-btn-sm text-xs"
                    >
                      Verify
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Account Holder Full Name
              </label>
              <input
                type="text"
                required
                placeholder={isResolving ? 'Resolving account holder name...' : 'Full name on account'}
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="w-full lg-input text-xs"
              />

              {resolveError && !isResolved && (
                <p className="mt-1 text-xs text-warn flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{resolveError}. You can type your name manually.</span>
                </p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-start gap-2.5 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              disabled={submitStatus === 'loading'}
              className="lg-btn lg-btn-quiet text-xs sm:min-h-[50px]"
            >
              Cancel
            </button>
            <div className="flex-1 min-w-0">
              <SlideToConfirm
                label={`Slide to request ${currency} ${netPayoutAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} payout`}
                disabled={Boolean(disabledReason)}
                disabledReason={disabledReason}
                status={submitStatus}
                onConfirm={executeWithdrawal}
              />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
