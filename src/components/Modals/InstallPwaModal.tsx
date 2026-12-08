import React, { useState, useEffect } from 'react';
import { Download, Share, PlusSquare, Smartphone, Monitor, CheckCircle2, X } from 'lucide-react';

const PWA_INSTALLED_KEY = 'ledger_pwa_installed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        if (localStorage.getItem(PWA_INSTALLED_KEY) === 'true') return true;
        const isStandalone =
          window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as any).standalone === true;
        return isStandalone;
      }
    } catch {}
    return false;
  });
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Check if already in standalone mode
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;

    if (isStandalone) {
      setIsInstalled(true);
      try {
        localStorage.setItem(PWA_INSTALLED_KEY, 'true');
      } catch {}
    }

    // Check for iOS Safari
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      try {
        localStorage.setItem(PWA_INSTALLED_KEY, 'true');
      } catch {}
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const markAsInstalled = () => {
    setIsInstalled(true);
    try {
      localStorage.setItem(PWA_INSTALLED_KEY, 'true');
    } catch {}
  };

  const triggerInstall = async () => {
    if (!deferredPrompt) {
      markAsInstalled();
      return true;
    }
    try {
      await deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        markAsInstalled();
        setDeferredPrompt(null);
        return true;
      } else {
        // Even if dismissed or cancelled, mark user intent so it stops nagging
        markAsInstalled();
        return true;
      }
    } catch (err) {
      console.error('PWA install prompt error:', err);
      markAsInstalled();
    }
    return false;
  };

  return {
    canInstall: !isInstalled && (!!deferredPrompt || isIOS),
    isInstalled,
    isIOS,
    hasNativePrompt: !!deferredPrompt,
    triggerInstall,
    markAsInstalled,
  };
}

interface InstallPwaModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InstallPwaModal: React.FC<InstallPwaModalProps> = ({ isOpen, onClose }) => {
  const { hasNativePrompt, isIOS, isInstalled, triggerInstall, markAsInstalled } = usePwaInstall();
  const [isInstalling, setIsInstalling] = useState(false);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    if (hasNativePrompt) {
      setIsInstalling(true);
      await triggerInstall();
      setIsInstalling(false);
      onClose();
    } else {
      markAsInstalled();
      onClose();
    }
  };

  const handleIosDone = () => {
    markAsInstalled();
    onClose();
  };

  return (
    <div
      className="lg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Install Fimara App"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="lg-sheet relative max-w-md p-6 text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lg-sheet-grip sm:hidden" aria-hidden="true" />
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="lg-iconbtn absolute top-4 right-4"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-center gap-3.5 mb-4 pr-8">
          <div className="w-12 h-12 rounded-xl bg-accent-soft border border-line flex items-center justify-center shrink-0">
            <img src="/ledger-icon.svg" alt="Fimara" className="w-8 h-8 rounded-lg" />
          </div>
          <div>
            <h3 className="text-base font-bold font-display tracking-tight text-ink">
              Install Fimara App
            </h3>
            <p className="text-xs text-ink-3">
              Fast, offline-ready &amp; standalone experience
            </p>
          </div>
        </div>

        {/* Status or Instructions */}
        {isInstalled ? (
          <div className="p-4 rounded-xl bg-pos-soft border border-line text-pos flex items-center gap-3 my-4">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <p className="text-xs sm:text-sm font-medium">
              Fimara is installed on this device! You can launch it directly from your Home Screen or Applications.
            </p>
          </div>
        ) : isIOS && !hasNativePrompt ? (
          <div className="space-y-3 my-4 text-xs sm:text-sm text-ink-2">
            <p className="font-semibold text-ink">
              To install on iPhone or iPad Safari:
            </p>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-sunken border border-line">
              <div className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0 text-ink font-bold text-xs font-mono-num">
                1
              </div>
              <div className="flex-1">
                Tap the <strong className="text-accent inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline" /></strong> button in Safari&apos;s bottom toolbar.
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-xl bg-sunken border border-line">
              <div className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0 text-ink font-bold text-xs font-mono-num">
                2
              </div>
              <div className="flex-1">
                Scroll down and select <strong className="text-ink inline-flex items-center gap-1">Add to Home Screen <PlusSquare className="w-3.5 h-3.5 inline" /></strong>.
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-xl bg-sunken border border-line">
              <div className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0 text-ink font-bold text-xs font-mono-num">
                3
              </div>
              <div className="flex-1">
                Tap <strong className="text-ink">Add</strong> in the top-right corner to launch Fimara natively anytime.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 my-4">
            <p className="text-xs sm:text-sm text-ink-2 leading-relaxed">
              Install Fimara directly to your home screen or desktop. Enjoy instant loading, dedicated app window, and full offline caching.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-sunken border border-line flex items-center gap-2 text-ink">
                <Smartphone className="w-4 h-4 text-accent shrink-0" />
                <span>Mobile &amp; Tablet</span>
              </div>
              <div className="p-3 rounded-xl bg-sunken border border-line flex items-center gap-2 text-ink">
                <Monitor className="w-4 h-4 text-accent shrink-0" />
                <span>Desktop App</span>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-6 pt-3 border-t border-line flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="lg-btn lg-btn-quiet text-xs"
          >
            {isInstalled ? 'Close' : 'Not Now'}
          </button>

          {!isInstalled && isIOS && !hasNativePrompt && (
            <button
              type="button"
              onClick={handleIosDone}
              className="lg-btn lg-btn-solid text-xs flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              I&apos;ve Added It
            </button>
          )}

          {!isInstalled && hasNativePrompt && (
            <button
              type="button"
              onClick={handleInstallClick}
              disabled={isInstalling}
              className="lg-btn lg-btn-solid text-xs flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              {isInstalling ? 'Installing...' : 'Install Now'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

