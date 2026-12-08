import React, { useState } from 'react';
import { Plus, Edit2, Trash2, ShieldAlert, AlertCircle, CheckCircle, Flame, X } from 'lucide-react';
import { useLedger } from '../context/LedgerContext';
import { Budget } from '../types';
import { formatCurrency } from '../design/tokens';
import { api } from '../api/client';
import { calculateBudgetVelocity, calculateOverallVelocity } from '../services/budgetVelocity';
import { HoldToConfirmButton } from '../components/common/TactileControls';

interface BudgetsPageProps {
  onOpenNewBudget: () => void;
  onEditBudget: (budget: Budget) => void;
}

/**
 * Budgets.
 */
export const BudgetsPage: React.FC<BudgetsPageProps> = ({ onOpenNewBudget, onEditBudget }) => {
  const { activeProfile, budgets, refreshData, notify } = useLedger();
  const [deleteBudgetId, setDeleteBudgetId] = useState<string | null>(null);
  const [isDeletingBudget, setIsDeletingBudget] = useState(false);
  const currency = activeProfile?.displayCurrency || 'GHS';

  const totalBudgetLimit = budgets.reduce((sum, b) => sum + b.limit, 0);
  const totalBudgetSpent = budgets.reduce((sum, b) => sum + (b.spent || 0), 0);
  const overallPercentage =
    totalBudgetLimit > 0 ? Math.round((totalBudgetSpent / totalBudgetLimit) * 100) : 0;

  const handleDelete = (id: string) => {
    setDeleteBudgetId(id);
  };

  const confirmDeleteBudget = async () => {
    if (!deleteBudgetId) return;
    setIsDeletingBudget(true);
    try {
      await api.deleteBudget(deleteBudgetId);
      notify('Budget removed');
      setDeleteBudgetId(null);
      await refreshData();
    } catch (err: any) {
      notify(err.message || 'Failed to remove budget', 'error');
    } finally {
      setIsDeletingBudget(false);
    }
  };

  const remainingOverall = Math.max(0, totalBudgetLimit - totalBudgetSpent);
  const overallTone =
    overallPercentage >= 100 ? 'neg' : overallPercentage >= 80 ? 'warn' : 'ink';
  const overallVelocity = calculateOverallVelocity(budgets);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* ---- Page header ---- */}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="t-title">Budgets</h1>
          <p className="t-meta mt-1">
            Monthly limits by category
            {activeProfile?.name ? ` · ${activeProfile.name}` : ''}
          </p>
        </div>

        <button onClick={onOpenNewBudget} className="lg-btn lg-btn-solid shrink-0">
          <Plus className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
          New budget
        </button>
      </header>

      {/* ---- The month in one card ---- */}
      <section className="lg-card p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <p className="t-eyebrow">This month across all budgets</p>
          {overallVelocity.isBurningFast && overallPercentage < 100 && (
            <span className="lg-tag lg-tag-warn">
              <Flame className="w-3 h-3 mr-1" strokeWidth={1.7} />
              Pacing {overallVelocity.burnVelocityRatio}x calendar
            </span>
          )}
        </div>

        <div className="mt-2 flex items-baseline gap-2 flex-wrap">
          <span className="num text-[clamp(1.5rem,5vw,2rem)] font-bold tracking-[-0.02em]">
            {formatCurrency(totalBudgetSpent, currency)}
          </span>
          <span className="num t-body text-ink-3">
            of {formatCurrency(totalBudgetLimit, currency)}
          </span>
        </div>

        <div className="mt-4 pt-4 border-t border-line grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <p className="t-eyebrow">Still available</p>
            <p className="num mt-1.5 text-[1.0625rem] font-bold">
              {formatCurrency(remainingOverall, currency)}
            </p>
          </div>
          <div>
            <p className="t-eyebrow">Safe to spend</p>
            <p className="num mt-1.5 text-[1.0625rem] font-bold text-ink">
              {formatCurrency(overallVelocity.dailySafeTotal, currency)}
              <span className="text-xs text-ink-3 font-normal"> / day</span>
            </p>
          </div>
          <div>
            <p className="t-eyebrow">Used</p>
            <p
              className="num mt-1.5 text-[1.0625rem] font-bold"
              style={{
                color:
                  overallTone === 'neg'
                    ? 'var(--lg-neg)'
                    : overallTone === 'warn'
                      ? 'var(--lg-warn)'
                      : 'var(--lg-ink)',
              }}
            >
              {overallPercentage}%
            </p>
          </div>
        </div>
      </section>

      {/* ---- The budgets ---- */}
      {budgets.length === 0 ? (
        <section className="lg-card p-8 sm:p-12 text-center">
          <p className="t-card">No budgets yet</p>
          <p className="t-meta mt-1.5 max-w-sm mx-auto">
            A budget is what turns spending into a limit. Set one for the category you
            overspend most.
          </p>
          <button onClick={onOpenNewBudget} className="lg-btn lg-btn-accent mt-5">
            <Plus className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
            Set your first budget
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {budgets.map((b) => {
            const spent = b.spent || 0;
            const pct = b.percentage || 0;
            const isFrozen = b.status === 'exceeded_locked' || b.isExceeded;
            const isOver = pct >= 100 || isFrozen;
            const isNear = pct >= 80 && !isOver;

            const tone = isOver ? 'neg' : isNear ? 'warn' : 'ink';
            const toneColor =
              tone === 'neg'
                ? 'var(--lg-neg)'
                : tone === 'warn'
                  ? 'var(--lg-warn)'
                  : 'var(--lg-ink)';

            const remaining = b.limit - spent;
            const vel = calculateBudgetVelocity(b);

            return (
              <article key={b.id} className="lg-card lg-card-interactive p-4 sm:p-5 flex flex-col">
                {/* Name and controls */}
                <div className="flex items-start justify-between gap-2">
                  <h2 className="t-card min-w-0 truncate">{b.category}</h2>

                  <div className="flex items-center gap-0.5 shrink-0 -mt-1.5 -mr-1.5">
                    <button
                      onClick={() => onEditBudget(b)}
                      className="lg-iconbtn"
                      title="Edit budget"
                      aria-label={`Edit the ${b.category} budget`}
                    >
                      <Edit2 className="w-[17px] h-[17px]" strokeWidth={1.7} />
                    </button>
                    <button
                      onClick={() => handleDelete(b.id)}
                      className="lg-iconbtn hover:text-neg"
                      title="Delete budget"
                      aria-label={`Delete the ${b.category} budget`}
                    >
                      <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.7} />
                    </button>
                  </div>
                </div>

                {/* Status, in words as well as colour */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {isFrozen ? (
                    <span
                      className="lg-tag"
                      style={{
                        background: 'var(--lg-neg-soft)',
                        borderColor: 'transparent',
                        color: 'var(--lg-neg)',
                      }}
                    >
                      <ShieldAlert className="w-3 h-3 mr-1" strokeWidth={1.8} aria-hidden="true" />
                      Frozen at 105%
                    </span>
                  ) : isOver ? (
                    <span
                      className="lg-tag"
                      style={{
                        background: 'var(--lg-neg-soft)',
                        borderColor: 'transparent',
                        color: 'var(--lg-neg)',
                      }}
                    >
                      <ShieldAlert className="w-3 h-3 mr-1" strokeWidth={1.8} aria-hidden="true" />
                      Over the limit
                    </span>
                  ) : isNear ? (
                    <span
                      className="lg-tag"
                      style={{
                        background: 'var(--lg-warn-soft)',
                        borderColor: 'transparent',
                        color: 'var(--lg-warn)',
                      }}
                    >
                      <AlertCircle className="w-3 h-3 mr-1" strokeWidth={1.8} aria-hidden="true" />
                      80% Alert ({pct}%)
                    </span>
                  ) : (
                    <span className="lg-tag lg-tag-pos">
                      <CheckCircle className="w-3 h-3 mr-1" strokeWidth={1.8} aria-hidden="true" />
                      Within limit
                    </span>
                  )}

                  {vel.isBurningFast && !isOver && (
                    <span className="lg-tag lg-tag-warn">
                      <Flame className="w-3 h-3 mr-1" strokeWidth={1.7} aria-hidden="true" />
                      Pacing fast ({vel.burnVelocityRatio}x)
                    </span>
                  )}
                </div>

                {/* The number you act on */}
                <div className="mt-4">
                  <p className="t-eyebrow">{isOver ? 'Over by' : 'Left to spend'}</p>
                  <p
                    className="num mt-1 text-[clamp(1.25rem,4vw,1.5rem)] font-bold tracking-[-0.02em]"
                    style={{ color: isOver ? 'var(--lg-neg)' : 'var(--lg-ink)' }}
                  >
                    {formatCurrency(Math.abs(remaining), b.currency)}
                  </p>
                </div>

                {/* The supporting figures */}
                <dl className="mt-4 pt-3.5 border-t border-line space-y-2 text-[0.8125rem]">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-3">{isFrozen ? 'Spent, capped' : 'Spent'}</dt>
                    <dd className="num font-bold">{formatCurrency(spent, b.currency)}</dd>
                  </div>

                  {isFrozen && b.rawSpent && b.rawSpent > spent && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-ink-4">Actual outflow</dt>
                      <dd className="num text-ink-4 line-through">
                        {formatCurrency(b.rawSpent, b.currency)}
                      </dd>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-3">Limit</dt>
                    <dd className="num text-ink-3">{formatCurrency(b.limit, b.currency)}</dd>
                  </div>

                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-ink-3">Used</dt>
                    <dd className="num font-bold" style={{ color: toneColor }}>
                      {pct}%
                    </dd>
                  </div>

                  <div className="flex items-baseline justify-between gap-3 pt-1 border-t border-line/60">
                    <dt className="text-ink-3">Safe daily pace</dt>
                    <dd className="num font-semibold text-ink">
                      {formatCurrency(vel.safeDailyRemaining, b.currency)}/day
                    </dd>
                  </div>
                </dl>

                {vel.projectedExhaustionDay && vel.projectedExhaustionDay <= vel.daysInMonth && !isOver && (
                  <p
                    className="t-meta mt-3 rounded-lg px-3 py-2 text-xs flex items-center gap-1.5"
                    style={{
                      background: 'var(--lg-warn-soft)',
                      color: 'var(--lg-warn)',
                    }}
                  >
                    <Flame className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} />
                    <span>Current burn pace projects limit exhaustion around day {vel.projectedExhaustionDay}.</span>
                  </p>
                )}

                {isFrozen && (
                  <p className="t-meta mt-3.5 rounded-lg bg-neg-soft px-3 py-2.5 text-xs" style={{ color: 'var(--lg-neg)' }}>
                    Further spending in {b.category} is excluded from this budget's totals.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {deleteBudgetId && (
        <div
          className="lg-scrim z-50 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          onClick={() => !isDeletingBudget && setDeleteBudgetId(null)}
        >
          <div
            className="lg-sheet max-w-md p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="lg-sheet-grip" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="t-card text-ink">Delete Budget Limit?</h3>
                <p className="t-meta mt-1">
                  This will remove the monthly spending cap for this category. Past transactions remain untouched.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteBudgetId(null)}
                disabled={isDeletingBudget}
                className="lg-iconbtn shrink-0"
                aria-label="Cancel deletion"
              >
                <X className="w-4 h-4" strokeWidth={1.7} />
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteBudgetId(null)}
                disabled={isDeletingBudget}
                className="lg-btn lg-btn-quiet lg-btn-sm"
              >
                Cancel
              </button>
              <HoldToConfirmButton
                onConfirm={confirmDeleteBudget}
                isLoading={isDeletingBudget}
                label="Hold to Delete Budget"
                holdingLabel="Keep holding..."
                loadingLabel="Removing..."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
