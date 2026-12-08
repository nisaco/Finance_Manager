import React, { useState, useEffect } from 'react';
import { WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useAuth } from '../../context/AuthContext';
import { useLedger } from '../../context/LedgerContext';

export const NetworkStatusBanner: React.FC = () => {
  const { user } = useAuth();
  const { refreshData } = useLedger();
  const { isOnline, pendingCount, isSyncing, setIsSyncing } = useNetworkStatus(user?.id);
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    if (isOnline) {
      setJustReconnected(true);
      const timer = setTimeout(() => {
        setJustReconnected(false);
      }, 4000);
      return () => clearTimeout(timer);
    } else {
      setJustReconnected(false);
    }
  }, [isOnline]);

  const handleManualSync = async () => {
    if (!isOnline || isSyncing) return;
    setIsSyncing(true);
    try {
      await refreshData();
    } finally {
      setIsSyncing(false);
    }
  };

  // If online, fully synced, and not recently reconnected: hide completely to keep UI clean
  if (isOnline && pendingCount === 0 && !justReconnected && !isSyncing) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-sunken border-b border-line px-3 sm:px-6 py-2 transition-all duration-300 z-30"
    >
      <div className="lg-page flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 font-medium">
          {!isOnline ? (
            <div className="flex items-center gap-2 text-ink-2">
              <WifiOff className="w-3.5 h-3.5 text-warn shrink-0" strokeWidth={1.7} />
              <span>
                <strong className="font-semibold text-ink">Offline Mode</strong> · Core ledgers active
              </span>
              {pendingCount > 0 && (
                <span className="lg-tag lg-tag-warn num">
                  {pendingCount} queued
                </span>
              )}
            </div>
          ) : isSyncing || pendingCount > 0 ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-accent animate-spin shrink-0" strokeWidth={1.7} />
              <span className="text-ink-2">
                Reconnected · Syncing <span className="num font-semibold text-ink">{pendingCount}</span> record{pendingCount === 1 ? '' : 's'} to cloud...
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-pos shrink-0" strokeWidth={1.7} />
              <span className="text-ink-2">
                Back online · All local records synchronized
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOnline ? (
            <span className="text-xs text-ink-3 hidden sm:inline">
              Transactions recorded now will sync automatically upon reconnection
            </span>
          ) : (
            <button
              onClick={handleManualSync}
              disabled={isSyncing}
              className="lg-btn lg-btn-quiet lg-btn-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} strokeWidth={1.7} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

