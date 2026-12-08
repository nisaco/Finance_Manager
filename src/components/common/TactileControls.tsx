import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Heart, Info, Loader2 } from 'lucide-react';
import { haptic } from '../../utils/haptics';

/* ============================================================================
   1. BouncySwitch — accessible spring toggle for real boolean preferences
   ========================================================================== */
interface BouncySwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}

export const BouncySwitch: React.FC<BouncySwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        haptic.tap();
        onChange(!checked);
      }}
      className="lg-switch disabled:opacity-45 disabled:cursor-not-allowed"
    >
      <span className="lg-switch-thumb" aria-hidden="true" />
    </button>
  );
};

/* ============================================================================
   2. SpinnerCheckButton — spinner while in-flight, crisp checkmark on settle
   ========================================================================== */
interface SpinnerCheckButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  status: 'idle' | 'loading' | 'success';
  idleContent: React.ReactNode;
  loadingLabel?: string;
  successLabel?: string;
  disabledReason?: string;
}

export const SpinnerCheckButton: React.FC<SpinnerCheckButtonProps> = ({
  status,
  idleContent,
  loadingLabel = 'Saving...',
  successLabel = 'Done',
  disabled,
  disabledReason,
  className = 'lg-btn lg-btn-solid text-xs',
  onClick,
  type = 'button',
  ...rest
}) => {
  const [showWhy, setShowWhy] = useState(false);
  const isDisabled = Boolean(disabled || status === 'loading' || status === 'success');
  const showGreyReason = Boolean(disabled && disabledReason && status === 'idle');

  useEffect(() => {
    if (!disabled) setShowWhy(false);
  }, [disabled]);

  if (showGreyReason) {
    return (
      <div className="inline-flex flex-col items-end gap-1">
        <button
          type="button"
          aria-disabled="true"
          onClick={() => {
            haptic.warning();
            setShowWhy(true);
          }}
          title={disabledReason}
          className={`${className} opacity-50 cursor-not-allowed`}
        >
          {idleContent}
        </button>
        <span
          className={`text-xs flex items-center gap-1 transition-colors ${
            showWhy ? 'text-warn font-medium' : 'text-ink-3'
          }`}
        >
          <Info className="w-3 h-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{disabledReason}</span>
        </span>
      </div>
    );
  }

  return (
    <button
      type={type}
      disabled={isDisabled}
      onClick={onClick}
      className={`${className} ${
        status === 'success' ? '!bg-pos !text-white !border-transparent' : ''
      }`}
      {...rest}
    >
      {status === 'loading' ? (
        <>
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{loadingLabel}</span>
        </>
      ) : status === 'success' ? (
        <>
          <Check className="w-3.5 h-3.5 lg-check-pop shrink-0" strokeWidth={2.25} aria-hidden="true" />
          <span>{successLabel}</span>
        </>
      ) : (
        idleContent
      )}
    </button>
  );
};

/* ============================================================================
   3. HoldToConfirmButton — deliberate press-and-hold fill for destructive actions
   ========================================================================== */
interface HoldToConfirmButtonProps {
  onConfirm: () => void | Promise<void>;
  label: string;
  holdingLabel?: string;
  loadingLabel?: string;
  isLoading?: boolean;
  durationMs?: number;
  className?: string;
}

export const HoldToConfirmButton: React.FC<HoldToConfirmButtonProps> = ({
  onConfirm,
  label,
  holdingLabel = 'Keep holding...',
  loadingLabel = 'Working...',
  isLoading = false,
  durationMs = 1150,
  className = '',
}) => {
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const triggeredRef = useRef(false);

  const stopHold = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsHolding(false);
    if (!triggeredRef.current) {
      setProgress(0);
    }
  };

  const startHold = () => {
    if (isLoading) return;
    triggeredRef.current = false;
    setIsHolding(true);
    haptic.tap();
    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(1, elapsed / durationMs);
      setProgress(pct);

      if (pct >= 1) {
        triggeredRef.current = true;
        rafRef.current = null;
        setIsHolding(false);
        haptic.warning();
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isLoading) {
      triggeredRef.current = false;
      setProgress(0);
    }
  }, [isLoading]);

  return (
    <button
      type="button"
      disabled={isLoading}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        startHold();
      }}
      onPointerUp={stopHold}
      onPointerCancel={stopHold}
      onPointerLeave={stopHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          stopHold();
        }
      }}
      aria-label={`${label} (press and hold to confirm)`}
      className={`lg-btn lg-btn-danger lg-btn-sm relative overflow-hidden select-none touch-none ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-neg/25 origin-left pointer-events-none"
        style={{
          transform: `scaleX(${progress})`,
          transition: progress === 0 ? 'transform 160ms ease-out' : 'none',
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {isLoading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            <span>{loadingLabel}</span>
          </>
        ) : isHolding ? (
          <span>{holdingLabel}</span>
        ) : (
          <span>{label}</span>
        )}
      </span>
    </button>
  );
};

/* ============================================================================
   4. SlideToConfirm — tactile slider for irreversible money movement
   ========================================================================== */
interface SlideToConfirmProps {
  label: string;
  disabled?: boolean;
  disabledReason?: string;
  status?: 'idle' | 'loading' | 'success';
  onConfirm: () => void | Promise<void>;
}

export const SlideToConfirm: React.FC<SlideToConfirmProps> = ({
  label,
  disabled = false,
  disabledReason,
  status = 'idle',
  onConfirm,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragX, setDragX] = useState(0);
  const [maxX, setMaxX] = useState(220);
  const [isDragging, setIsDragging] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const startXRef = useRef(0);

  const THUMB_SIZE = 42;
  const PADDING = 4;

  useEffect(() => {
    const updateMax = () => {
      if (!trackRef.current) return;
      const w = trackRef.current.clientWidth;
      setMaxX(Math.max(100, w - THUMB_SIZE - PADDING * 2));
    };
    updateMax();
    window.addEventListener('resize', updateMax);
    return () => window.removeEventListener('resize', updateMax);
  }, []);

  useEffect(() => {
    if (status === 'idle' && !isDragging) {
      setDragX(0);
    }
  }, [status, isDragging]);

  useEffect(() => {
    if (!disabled) setShowWhy(false);
  }, [disabled]);

  const progress = maxX > 0 ? Math.min(1, dragX / maxX) : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || status !== 'idle') {
      if (disabled) {
        haptic.warning();
        setShowWhy(true);
      }
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    startXRef.current = e.clientX - dragX;
    haptic.tap();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || disabled || status !== 'idle') return;
    const raw = e.clientX - startXRef.current;
    const clamped = Math.max(0, Math.min(maxX, raw));
    setDragX(clamped);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (dragX >= maxX * 0.84) {
      setDragX(maxX);
      haptic.success();
      onConfirm();
    } else {
      setDragX(0);
    }
  };

  if (disabled && status === 'idle') {
    return (
      <div className="w-full space-y-1.5">
        <button
          type="button"
          aria-disabled="true"
          onClick={() => {
            haptic.warning();
            setShowWhy(true);
          }}
          className="w-full min-h-[50px] rounded-2xl bg-sunken border border-line text-ink-3 text-xs font-semibold flex items-center justify-center gap-2 px-4 cursor-not-allowed opacity-75"
        >
          <span>{label}</span>
        </button>
        {disabledReason && (
          <p
            className={`text-xs flex items-center gap-1.5 px-1 ${
              showWhy ? 'text-warn font-medium' : 'text-ink-3'
            }`}
          >
            <Info className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{disabledReason}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={status === 'idle' ? 0 : -1}
      aria-label={`${label}. Slide right or press Enter to confirm.`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onKeyDown={(e) => {
        if (status !== 'idle') return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setDragX(maxX);
          haptic.success();
          onConfirm();
        }
      }}
      className={`relative w-full h-[50px] rounded-2xl border select-none overflow-hidden flex items-center px-1 transition-colors ${
        status === 'success'
          ? 'bg-pos-soft border-pos/40'
          : 'bg-sunken border-line-strong'
      }`}
    >
      {/* Fill progress sweep */}
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 pointer-events-none ${
          status === 'success' ? 'bg-pos/20' : 'bg-accent-soft'
        }`}
        style={{
          width: `${Math.min(100, ((dragX + THUMB_SIZE + PADDING) / (maxX + THUMB_SIZE + PADDING * 2)) * 100)}%`,
          transition: isDragging ? 'none' : 'width 200ms ease-out',
        }}
      />

      {/* Centered prompt */}
      <div
        className="w-full text-center text-xs font-semibold text-ink pointer-events-none px-12 truncate"
        style={{ opacity: status === 'idle' ? Math.max(0.25, 1 - progress * 1.1) : 1 }}
      >
        {status === 'loading'
          ? 'Submitting payout...'
          : status === 'success'
            ? 'Payout queued'
            : label}
      </div>

      {/* Draggable Thumb */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute left-1 top-1 w-[42px] h-[42px] rounded-xl flex items-center justify-center shadow-sm touch-none ${
          status === 'success'
            ? 'bg-pos text-white'
            : 'bg-solid text-on-solid cursor-grab active:cursor-grabbing'
        }`}
        style={{
          transform: `translate3d(${status === 'loading' || status === 'success' ? maxX : dragX}px, 0, 0)`,
          transition: isDragging ? 'none' : 'transform 220ms var(--lg-ease-spring)',
        }}
      >
        {status === 'loading' ? (
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : status === 'success' ? (
          <Check className="w-4 h-4 lg-check-pop" strokeWidth={2.25} aria-hidden="true" />
        ) : (
          <ChevronRight className="w-4 h-4" strokeWidth={2.25} aria-hidden="true" />
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   5. HeartLikeButton — crisp spring heart pop for helpful advisor takeaways
   ========================================================================== */
interface HeartLikeButtonProps {
  liked: boolean;
  onToggle: () => void;
}

export const HeartLikeButton: React.FC<HeartLikeButtonProps> = ({ liked, onToggle }) => {
  const [popKey, setPopKey] = useState(0);

  return (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        if (!liked) setPopKey((k) => k + 1);
        onToggle();
      }}
      aria-pressed={liked}
      aria-label={liked ? 'Remove helpful mark' : 'Mark insight helpful'}
      title={liked ? 'Saved as helpful' : 'Helpful'}
      className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
        liked
          ? 'text-neg bg-neg-soft font-semibold'
          : 'text-ink-3 hover:text-ink hover:bg-sunken'
      }`}
    >
      <Heart
        key={popKey}
        className={`w-3.5 h-3.5 ${liked ? 'fill-current lg-heart-pop' : ''}`}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span>{liked ? 'Helpful' : 'Like'}</span>
    </button>
  );
};

/* ============================================================================
   6. WhyDisabledButton — grey button that explains why it cannot be clicked yet
   ========================================================================== */
interface WhyDisabledButtonProps {
  disabled: boolean;
  reason: string;
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  className?: string;
}

export const WhyDisabledButton: React.FC<WhyDisabledButtonProps> = ({
  disabled,
  reason,
  children,
  onClick,
  type = 'button',
  className = 'lg-btn lg-btn-solid text-xs',
}) => {
  const [nudged, setNudged] = useState(false);

  useEffect(() => {
    if (!disabled) setNudged(false);
  }, [disabled]);

  if (!disabled) {
    return (
      <button type={type} onClick={onClick} className={className}>
        {children}
      </button>
    );
  }

  return (
    <div className="space-y-1.5 w-full">
      <button
        type="button"
        aria-disabled="true"
        onClick={() => {
          haptic.warning();
          setNudged(true);
        }}
        title={reason}
        className={`${className} opacity-50 cursor-not-allowed`}
      >
        {children}
      </button>
      <p
        className={`text-xs flex items-center justify-center gap-1.5 transition-colors ${
          nudged ? 'text-warn font-medium' : 'text-ink-3'
        }`}
      >
        <Info className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>{reason}</span>
      </p>
    </div>
  );
};
