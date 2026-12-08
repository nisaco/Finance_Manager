import React, { useState, useEffect } from 'react';
import {
  Settings,
  Shield,
  Users,
  Coins,
  Download,
  Upload,
  CheckCircle2,
  RefreshCw,
  Plus,
  History,
  Sun,
  Moon,
  Monitor,
  Palette,
  Lock,
  Unlock,
  Edit3,
  UserPlus,
  Mail,
  LogOut,
  UserCheck,
  Crown,
  RotateCcw,
  Sliders,
  Smartphone,
  KeyRound,
  Fingerprint,
  Timer,
  Eye,
} from 'lucide-react';
import { useLedger } from '../context/LedgerContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { TermsModal } from '../components/TermsModal';
import { PrivacyModal } from '../components/PrivacyModal';
import { InstallPwaModal, usePwaInstall } from '../components/Modals/InstallPwaModal';
import { api } from '../api/client';
import { formatCurrency } from '../design/tokens';
import { saveOfflinePin, hasOfflinePin, cacheOfflineUser } from '../services/offlinePinAuth';
import { LOCK_TIMEOUT_OPTIONS, LockTimeoutOption } from '../services/sessionLock';
import {
  isBiometricsSupported,
  isBiometricsConfigured,
  registerBiometrics,
  disableBiometrics,
} from '../services/biometrics';
import {
  BouncySwitch,
  HoldToConfirmButton,
  SpinnerCheckButton,
  WhyDisabledButton,
} from '../components/common/TactileControls';

interface SettingsPageProps {
  onOpenAuditLogs: () => void;
  onOpenAdminModal?: () => void;
  onNavigateToHistory?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  onOpenAuditLogs,
  onOpenAdminModal,
  onNavigateToHistory,
}) => {
  const {
    user,
    logout,
    setUserRole,
    lockTimeoutOption,
    setLockTimeoutPreference,
    isPrivacyShieldSettingEnabled,
    setPrivacyShieldSetting,
    lockApp,
  } = useAuth();
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [showRestoreConfirmModal, setShowRestoreConfirmModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isResettingBalance, setIsResettingBalance] = useState(false);
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);
  const { isInstalled } = usePwaInstall();

  const {
    profiles,
    activeProfile,
    summary,
    refreshData,
    notify,
    selectProfile,
    isProfileLockedForUser,
    lockProfile,
    openCreateProfileModal,
    openEditProfileModal,
    fetchProfiles,
  } = useLedger();
  const { theme, setTheme, uiDensity, setUiDensity } = useTheme();

  const isOwner = user?.email?.toLowerCase() === 'jnkpappoe@gmail.com';
  const isAdmin = user?.role === 'admin' || isOwner;

  // Exchange rate local states
  const rates = activeProfile?.exchangeRates;
  const [usdRate, setUsdRate] = useState(rates?.USD?.toString() || '15.5');
  const [eurRate, setEurRate] = useState(rates?.EUR?.toString() || '16.8');
  const [gbpRate, setGbpRate] = useState(rates?.GBP?.toString() || '19.8');
  const [ngnRate, setNgnRate] = useState(rates?.NGN?.toString() || '0.01');
  const [isSavingRates, setIsSavingRates] = useState(false);
  const [ratesSaveStatus, setRatesSaveStatus] = useState<'idle' | 'loading' | 'success'>('idle');

  // Keep rate inputs in sync when active profile changes
  useEffect(() => {
    if (activeProfile?.exchangeRates) {
      setUsdRate(activeProfile.exchangeRates.USD?.toString() || '15.5');
      setEurRate(activeProfile.exchangeRates.EUR?.toString() || '16.8');
      setGbpRate(activeProfile.exchangeRates.GBP?.toString() || '19.8');
      setNgnRate(activeProfile.exchangeRates.NGN?.toString() || '0.01');
    }
  }, [activeProfile?.id]);

  // New Profile local state
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileType, setNewProfileType] = useState<'personal' | 'family' | 'business'>('personal');
  const [newProfileCurrency, setNewProfileCurrency] = useState('GHS');
  const [newProfileLock, setNewProfileLock] = useState(false);
  const [newProfilePin, setNewProfilePin] = useState('');
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);

  // Backup & restore
  const [restoreJson, setRestoreJson] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);

  // Offline PIN State
  const [offlinePinInput, setOfflinePinInput] = useState('');
  const [confirmOfflinePinInput, setConfirmOfflinePinInput] = useState('');
  const [isSavingOfflinePin, setIsSavingOfflinePin] = useState(false);
  const [pinSaveStatus, setPinSaveStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [hasConfiguredOfflinePin, setHasConfiguredOfflinePin] = useState(() => {
    return user?.id ? hasOfflinePin(user.id) || Boolean(user.hasOfflinePin) : false;
  });
  const [showChangePinForm, setShowChangePinForm] = useState(false);

  // Biometrics State
  const [isBioSupported, setIsBioSupported] = useState(false);
  const [isBioConfigured, setIsBioConfigured] = useState(false);
  const [isSettingUpBio, setIsSettingUpBio] = useState(false);

  useEffect(() => {
    if (user?.id) {
      isBiometricsSupported().then((supported) => {
        setIsBioSupported(supported);
        if (supported) {
          setIsBioConfigured(isBiometricsConfigured(user.id));
        }
      });
    }
  }, [user?.id]);

  const handleToggleBiometrics = async () => {
    if (!user) return;
    if (isBioConfigured) {
      disableBiometrics(user.id);
      setIsBioConfigured(false);
      notify('Biometric unlock disabled on this device', 'info');
    } else {
      setIsSettingUpBio(true);
      try {
        const res = await registerBiometrics(user);
        if (res.success) {
          cacheOfflineUser(user);
          setIsBioConfigured(true);
          notify('Biometrics configured successfully! You can now unlock with Fingerprint or Face ID.');
        } else {
          notify(res.error || 'Failed to setup biometrics', 'error');
        }
      } catch (err: any) {
        notify(err.message || 'Failed to setup biometrics', 'error');
      } finally {
        setIsSettingUpBio(false);
      }
    }
  };

  const handleSaveOfflinePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanPin = offlinePinInput.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      notify('PIN must be exactly 4 digits (e.g. 1234)', 'error');
      return;
    }
    if (cleanPin !== confirmOfflinePinInput.trim()) {
      notify('PIN entries do not match', 'error');
      return;
    }

    setIsSavingOfflinePin(true);
    setPinSaveStatus('loading');
    try {
      const hash = await saveOfflinePin(user.id, cleanPin);
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const res = await api.setOfflinePin(cleanPin, hash);
          notify(res.message || 'Offline PIN saved and confirmation sent to your email');
        } catch {
          notify('Offline PIN saved locally on this device', 'info');
        }
      } else {
        notify('Offline PIN saved locally on this device', 'info');
      }
      setPinSaveStatus('success');
      setTimeout(() => {
        setPinSaveStatus('idle');
        setHasConfiguredOfflinePin(true);
        setOfflinePinInput('');
        setConfirmOfflinePinInput('');
        setShowChangePinForm(false);
      }, 650);
    } catch (err: any) {
      setPinSaveStatus('idle');
      notify(err.message || 'Failed to save offline PIN', 'error');
    } finally {
      setIsSavingOfflinePin(false);
    }
  };

  const handleResetBalance = async () => {
    if (!activeProfile) return;
    setIsResettingBalance(true);
    try {
      await api.resetProfileBalance(activeProfile.id);
      notify('Active net balance reset to 0.00. Previous records preserved in Monthly History.');
      setShowResetConfirmModal(false);
      await refreshData();
    } catch (err: any) {
      notify(err.message || 'Failed to reset balance', 'error');
    } finally {
      setIsResettingBalance(false);
    }
  };

  const handleToggleAutoMonthlyReset = async () => {
    if (!activeProfile) return;
    const currentVal = activeProfile.autoMonthlyReset !== false;
    try {
      await api.updateProfile(activeProfile.id, {
        autoMonthlyReset: !currentVal,
      });
      notify(!currentVal ? 'Automatic monthly rollover enabled' : 'Automatic monthly rollover disabled');
      await refreshData();
    } catch (err: any) {
      notify(err.message || 'Failed to update monthly setting', 'error');
    }
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      notify('Only platform administrators can modify exchange rates', 'error');
      return;
    }
    if (!activeProfile) return;
    setIsSavingRates(true);
    setRatesSaveStatus('loading');
    try {
      await api.updateRates(activeProfile.id, {
        USD: parseFloat(usdRate),
        EUR: parseFloat(eurRate),
        GBP: parseFloat(gbpRate),
        NGN: parseFloat(ngnRate),
        GHS: 1.0,
      });
      setRatesSaveStatus('success');
      setTimeout(() => setRatesSaveStatus('idle'), 1400);
      notify('Exchange rates updated successfully');
      await refreshData();
    } catch (err: any) {
      setRatesSaveStatus('idle');
      notify(err.message || 'Failed to update rates', 'error');
    } finally {
      setIsSavingRates(false);
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;

    if (newProfileLock && (!newProfilePin || newProfilePin.trim().length < 4)) {
      notify('PIN must be at least 4 digits to lock this profile', 'error');
      return;
    }

    setIsCreatingProfile(true);
    try {
      const p = await api.createProfile({
        name: newProfileName.trim(),
        type: newProfileType,
        displayCurrency: newProfileCurrency,
        color: newProfileType === 'family' ? '#4FA878' : newProfileType === 'business' ? '#5E81AC' : '#0284C7',
        isLocked: newProfileLock,
        pin: newProfileLock ? newProfilePin.trim() : undefined,
      });
      notify(newProfileLock ? `Protected profile "${p.name}" created` : `Profile "${p.name}" created`);
      setNewProfileName('');
      setNewProfileLock(false);
      setNewProfilePin('');
      await fetchProfiles();
      selectProfile(p.id);
    } catch (err: any) {
      notify(err.message || 'Failed to create profile', 'error');
    } finally {
      setIsCreatingProfile(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const backup = await api.getBackup();
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backup, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `ledger_backup_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      notify('Ledger backup downloaded');
    } catch {
      notify('Failed to generate backup', 'error');
    }
  };

  const handleRestoreBackup = () => {
    if (!restoreJson.trim()) return;
    setShowRestoreConfirmModal(true);
  };

  const executeRestoreBackup = async () => {
    if (!restoreJson.trim()) return;
    setIsRestoring(true);
    try {
      const parsed = JSON.parse(restoreJson);
      await api.restoreBackup(parsed);
      notify('Ledger data restored successfully');
      setRestoreJson('');
      setShowRestoreConfirmModal(false);
      await refreshData();
    } catch (err: any) {
      notify(err.message || 'Restore failed (invalid JSON format)', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 max-w-5xl mx-auto animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="t-title text-ink font-bold">Settings</h1>
          <p className="t-meta text-ink-3 mt-0.5">
            Profiles, appearance, financial cycle rollover, and backups
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAuditLogs}
          className="lg-btn lg-btn-quiet text-xs self-start sm:self-auto"
        >
          <History className="w-3.5 h-3.5 text-ink-3" strokeWidth={1.8} />
          <span>Audit Log</span>
        </button>
      </div>

      {/* User Account Card */}
      {user && (
        <div className="lg-card p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3.5">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-sunken border border-line flex items-center justify-center text-ink shrink-0">
                <UserCheck className="w-4 h-4 text-accent" strokeWidth={1.8} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-ink font-display">
                    @{user.username}
                  </h2>
                  <span className={`lg-tag ${isAdmin ? 'lg-tag-accent' : ''}`}>
                    {user.role === 'admin' ? 'Super Admin' : 'Member'}
                  </span>
                </div>
                <p className="text-xs text-ink-3 flex items-center gap-1 mt-0.5">
                  <Mail className="w-3 h-3" strokeWidth={1.8} />
                  <span>{user.email}</span>
                  <span className="text-line-strong">•</span>
                  <span className="text-pos font-semibold">Receipts Linked</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              {isOwner && (
                <button
                  type="button"
                  onClick={async () => {
                    const targetRole = user.role === 'admin' ? 'user' : 'admin';
                    setIsSwitchingRole(true);
                    const res = await setUserRole(targetRole);
                    setIsSwitchingRole(false);
                    if (res.success) {
                      notify(targetRole === 'admin' ? 'Switched to Admin View' : 'Switched to User View');
                    } else {
                      notify(res.error || 'Failed to update role', 'error');
                    }
                  }}
                  disabled={isSwitchingRole}
                  className="lg-btn lg-btn-quiet text-xs"
                >
                  <Crown className="w-3.5 h-3.5 text-accent" strokeWidth={1.8} />
                  <span>{isSwitchingRole ? 'Updating...' : user.role === 'admin' ? 'User View' : 'Admin View'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => logout()}
                className="lg-btn lg-btn-danger text-xs"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3 pt-0.5">
            <div className="flex items-center gap-3">
              <span>Legal Agreements:</span>
              <button
                type="button"
                onClick={() => setShowTermsModal(true)}
                className="text-accent underline font-semibold hover:text-ink"
              >
                Terms
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="text-accent underline font-semibold hover:text-ink"
              >
                Privacy Policy
              </button>
              <CheckCircle2 className="w-3.5 h-3.5 text-pos" strokeWidth={1.8} />
            </div>
          </div>
        </div>
      )}

      {/* Admin Operations Banner (Strictly for owner with admin role) */}
      {isAdmin && onOpenAdminModal && (
        <div className="lg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-accent/40 bg-accent-soft">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-accent text-on-solid flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4" strokeWidth={1.8} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">Admin Console</h3>
                <span className="lg-tag lg-tag-accent">Owner</span>
              </div>
              <p className="text-xs text-ink-3">
                Vault payouts, 2% standard fees, platform exchange rates &amp; user management.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAdminModal}
            className="lg-btn lg-btn-solid text-xs shrink-0 self-start sm:self-auto"
          >
            <Crown className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>Launch Admin Portal</span>
          </button>
        </div>
      )}

      {/* Interface Theme & Layout */}
      <div className="lg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center space-x-2">
            <Palette className="w-4 h-4 text-accent" strokeWidth={1.75} />
            <h2 className="text-sm font-bold text-ink">Interface Appearance</h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block t-eyebrow mb-1.5">
              Theme Mode
            </label>
            <div className="lg-seg" role="tablist" aria-label="Theme mode">
              <button
                type="button"
                role="tab"
                aria-selected={theme === 'light'}
                onClick={() => setTheme('light')}
                className="flex items-center justify-center space-x-1.5"
              >
                <Sun className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Light</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className="flex items-center justify-center space-x-1.5"
              >
                <Moon className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Dark</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={theme === 'system'}
                onClick={() => setTheme('system')}
                className="flex items-center justify-center space-x-1.5"
              >
                <Monitor className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>System</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block t-eyebrow mb-1.5">
              Layout Density
            </label>
            <div className="lg-seg" role="tablist" aria-label="Layout density">
              <button
                type="button"
                role="tab"
                aria-selected={uiDensity === 'standard'}
                onClick={() => setUiDensity('standard')}
                className="flex items-center justify-center space-x-1.5"
              >
                <Sliders className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Standard</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={uiDensity === 'compact'}
                onClick={() => setUiDensity('compact')}
                className="flex items-center justify-center space-x-1.5"
              >
                <Sliders className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Compact</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Financial Cycles & Balance Reset */}
      <div className="lg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-line pb-3">
          <div className="flex items-center space-x-2">
            <RotateCcw className="w-4 h-4 text-accent" strokeWidth={1.8} />
            <h2 className="text-sm font-bold text-ink">
              Financial Cycles &amp; Net Balance Reset
            </h2>
          </div>
          <span className="text-xs text-ink-3">
            Cycle: <strong className="text-ink num">{summary?.cycleMonth || 'Current Month'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl border border-line bg-sunken space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="t-eyebrow">
                Active Net Balance
              </span>
              <span className="lg-tag lg-tag-pos">
                {activeProfile?.autoMonthlyReset !== false ? 'Monthly' : 'All-Time'}
              </span>
            </div>

            <div className="text-xl font-bold font-mono-num num text-ink whitespace-nowrap">
              {formatCurrency(summary?.netBalance ?? 0, activeProfile?.displayCurrency || 'GHS')}
            </div>

            <div className="pt-2 border-t border-line flex items-center justify-between gap-2 text-xs text-ink-3">
              <span>All-Time Cumulative:</span>
              <span className="font-mono-num num font-bold text-ink whitespace-nowrap">
                {formatCurrency(summary?.allTimeNetBalance ?? summary?.netBalance ?? 0, activeProfile?.displayCurrency || 'GHS')}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-line bg-sunken flex flex-col justify-between space-y-3">
            <div className="space-y-1 text-xs">
              <div className="font-bold text-ink">Start a Fresh Cycle</div>
              <p className="text-xs text-ink-3 leading-relaxed">
                Resets active dashboard balance to 0.00. Completed transactions remain permanently archived in <strong>Monthly History</strong>. Vaults &amp; debts never reset.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(true)}
                disabled={isResettingBalance}
                className="lg-btn lg-btn-solid text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>{isResettingBalance ? 'Resetting...' : 'Reset Net Balance'}</span>
              </button>

              {onNavigateToHistory && (
                <button
                  type="button"
                  onClick={onNavigateToHistory}
                  className="lg-btn lg-btn-quiet text-xs"
                >
                  <History className="w-3.5 h-3.5" strokeWidth={1.8} />
                  <span>View History</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Rollover Toggle */}
        <div className="p-3 rounded-xl border border-line bg-sunken flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-ink">Automatic Monthly Rollover</div>
            <p className="text-xs text-ink-3">
              Automatically starts a fresh 0.00 cycle on the 1st of every month.
            </p>
          </div>

          <BouncySwitch
            checked={activeProfile?.autoMonthlyReset !== false}
            onChange={handleToggleAutoMonthlyReset}
            ariaLabel="Toggle automatic monthly rollover"
          />
        </div>
      </div>

      {/* Multi-Profile Management */}
      <div className="lg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center space-x-2">
            <Users className="w-4 h-4 text-accent" strokeWidth={1.8} />
            <h2 className="text-sm font-bold text-ink">Profiles &amp; Entity Vaults</h2>
          </div>
          <button
            type="button"
            onClick={openCreateProfileModal}
            className="lg-btn lg-btn-solid text-xs"
          >
            <UserPlus className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>+ Add Profile</span>
          </button>
        </div>

        <div className="space-y-2">
          {profiles.map((p) => {
            const isActive = p.id === activeProfile?.id;
            const isLockedForUser = isProfileLockedForUser(p);

            return (
              <div
                key={p.id}
                className={`p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                  isActive
                    ? 'bg-sunken border-line-strong shadow-xs'
                    : 'bg-surface border-line hover:border-line-strong'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-[4px] shrink-0 border border-line-strong"
                    style={{ backgroundColor: p.color || 'var(--lg-ink)' }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-ink truncate">{p.name}</span>
                      <span className="lg-tag uppercase">{p.type || 'personal'}</span>
                      <span className="lg-tag num font-bold">{p.displayCurrency}</span>
                      {p.isLocked && (
                        <span className={`lg-tag ${
                          isLockedForUser ? 'lg-tag-warn' : 'lg-tag-pos'
                        }`}>
                          {isLockedForUser ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {isLockedForUser ? 'Locked' : 'Unlocked'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-1.5 self-end sm:self-center shrink-0">
                  {p.isLocked && !isLockedForUser && (
                    <button
                      type="button"
                      onClick={() => lockProfile(p.id)}
                      className="lg-btn lg-btn-quiet text-xs text-warn"
                      title="Lock this profile"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock</span>
                    </button>
                  )}

                  {isActive ? (
                    <span className="lg-tag lg-tag-accent font-bold">
                      Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => selectProfile(p.id)}
                      className="lg-btn lg-btn-quiet text-xs"
                    >
                      Switch
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditProfileModal(p)}
                    className="lg-iconbtn"
                    title="Edit Profile"
                    aria-label="Edit Profile"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-ink-3 hover:text-ink" strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Add Profile */}
        <form onSubmit={handleCreateProfile} className="pt-2 border-t border-line space-y-2.5">
          <span className="text-xs font-bold text-ink block">Quick Add Profile</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              placeholder="Profile name"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              className="lg-input text-xs"
            />
            <select
              value={newProfileType}
              onChange={(e) => setNewProfileType(e.target.value as any)}
              className="lg-select text-xs"
            >
              <option value="personal">Personal</option>
              <option value="family">Family</option>
              <option value="business">Business</option>
            </select>
            <select
              value={newProfileCurrency}
              onChange={(e) => setNewProfileCurrency(e.target.value)}
              className="lg-select text-xs"
            >
              <option value="GHS">GHS (Ghana)</option>
              <option value="USD">USD (Dollar)</option>
              <option value="EUR">EUR (Euro)</option>
              <option value="GBP">GBP (Pound)</option>
              <option value="NGN">NGN (Naira)</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <label className="flex items-center space-x-2 text-xs text-ink-3 cursor-pointer">
              <input
                type="checkbox"
                checked={newProfileLock}
                onChange={(e) => setNewProfileLock(e.target.checked)}
                className="rounded border-line text-accent focus:ring-accent"
              />
              <span>PIN Protection</span>
              {newProfileLock && (
                <input
                  type="password"
                  maxLength={6}
                  placeholder="PIN"
                  value={newProfilePin}
                  onChange={(e) => setNewProfilePin(e.target.value.replace(/\D/g, ''))}
                  className="w-20 lg-input text-xs font-mono-num text-center tracking-widest ml-2"
                />
              )}
            </label>

            <button
              type="submit"
              disabled={isCreatingProfile || !newProfileName.trim()}
              className="lg-btn lg-btn-solid text-xs"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>{isCreatingProfile ? 'Creating...' : 'Create Profile'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* 4-Digit Offline Passcode Security Card */}
      <div className="lg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-sunken border border-line flex items-center justify-center text-ink shrink-0">
              <KeyRound className="w-4 h-4 text-accent" strokeWidth={1.8} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-ink">4-Digit Offline Passcode</h2>
                {hasConfiguredOfflinePin && (
                  <span className="lg-tag lg-tag-pos">Configured</span>
                )}
              </div>
              <p className="text-xs text-ink-3 mt-0.5">
                Use this 4-digit PIN to securely unlock your local ledger when opening Fimara without internet or mobile data.
              </p>
            </div>
          </div>

          {hasConfiguredOfflinePin && !showChangePinForm && (
            <button
              type="button"
              onClick={() => setShowChangePinForm(true)}
              className="lg-btn lg-btn-quiet text-xs self-start sm:self-center"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Change Offline PIN</span>
            </button>
          )}
        </div>

        {(!hasConfiguredOfflinePin || showChangePinForm) ? (
          <form onSubmit={handleSaveOfflinePin} className="space-y-3 pt-1">
            <div className="p-3 rounded-xl bg-sunken border border-line text-xs text-ink-2 space-y-1">
              <div className="font-semibold text-ink">How Offline PIN Works:</div>
              <p className="text-xs leading-relaxed">
                • <strong>When Online:</strong> You always sign in with your normal password or Google account. The offline PIN cannot be used online.<br />
                • <strong>When Offline:</strong> You enter your 4-digit PIN to instantly unlock and view your local ledger without data.<br />
                • <strong>Email Backup:</strong> We email you a confirmation copy of your PIN for safe keeping.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="lg-label">
                  New 4-Digit Offline PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  required
                  placeholder="e.g. 1234"
                  value={offlinePinInput}
                  onChange={(e) => setOfflinePinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="lg-input num text-center tracking-widest text-base font-bold"
                />
              </div>

              <div>
                <label className="lg-label">
                  Confirm 4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  required
                  placeholder="Repeat 4 digits"
                  value={confirmOfflinePinInput}
                  onChange={(e) => setConfirmOfflinePinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="lg-input num text-center tracking-widest text-base font-bold"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {showChangePinForm && (
                <button
                  type="button"
                  onClick={() => {
                    setShowChangePinForm(false);
                    setOfflinePinInput('');
                    setConfirmOfflinePinInput('');
                  }}
                  className="lg-btn lg-btn-ghost text-xs"
                >
                  Cancel
                </button>
              )}
              <SpinnerCheckButton
                type="submit"
                status={pinSaveStatus}
                disabled={isSavingOfflinePin || offlinePinInput.length !== 4 || offlinePinInput !== confirmOfflinePinInput}
                disabledReason={
                  offlinePinInput.length !== 4
                    ? 'Enter a 4-digit PIN to continue'
                    : 'Both PIN entries must match'
                }
                loadingLabel="Saving PIN..."
                successLabel="PIN Saved"
                idleContent={
                  <>
                    <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{hasConfiguredOfflinePin ? 'Update Offline PIN' : 'Save Offline PIN'}</span>
                  </>
                }
              />
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between p-3 rounded-xl bg-sunken border border-line text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-pos shrink-0" />
              <span className="text-ink-2">
                Your 4-digit Offline Passcode is active and verified on this device.
              </span>
            </div>
            <span className="text-xs font-mono text-ink-3">••••</span>
          </div>
        )}

        {/* Biometrics (Fingerprint & Face ID) Setting */}
        <div className="pt-3 border-t border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-sunken border border-line">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-surface border border-line flex items-center justify-center text-accent shrink-0 mt-0.5 sm:mt-0">
                <Fingerprint className="w-4 h-4" strokeWidth={2} />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-ink">Biometric Fast Unlock</span>
                  {isBioConfigured && (
                    <span className="lg-tag lg-tag-pos">Active</span>
                  )}
                </div>
                <p className="text-xs text-ink-3">
                  Unlock Fimara instantly using your device's Fingerprint, Face ID, or Windows Hello.
                </p>
              </div>
            </div>

            <div className="flex items-center self-end sm:self-center shrink-0">
              {isBioSupported ? (
                <button
                  type="button"
                  onClick={handleToggleBiometrics}
                  disabled={isSettingUpBio}
                  className={`lg-btn text-xs ${
                    isBioConfigured ? 'lg-btn-quiet text-neg hover:bg-neg-soft' : 'lg-btn-solid'
                  }`}
                >
                  <Fingerprint className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {isSettingUpBio
                      ? 'Registering...'
                      : isBioConfigured
                      ? 'Disable Biometrics'
                      : 'Enable Biometrics'}
                  </span>
                </button>
              ) : (
                <span className="text-xs text-ink-3">
                  Not supported on this browser
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Banking-Grade Auto-Lock Timeout */}
        <div className="pt-3 border-t border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-sunken border border-line">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-surface border border-line flex items-center justify-center text-accent shrink-0 mt-0.5 sm:mt-0">
                <Timer className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-ink block">Auto-Lock Inactivity Timeout</span>
                <p className="text-xs text-ink-3">
                  Screen locks without destroying your active session or offline ledger.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <select
                value={lockTimeoutOption}
                onChange={(e) => setLockTimeoutPreference(e.target.value as LockTimeoutOption)}
                className="lg-select text-xs font-medium"
                aria-label="Auto-lock timeout selector"
              >
                {LOCK_TIMEOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={lockApp}
                className="lg-btn lg-btn-quiet text-xs"
                title="Lock screen immediately"
              >
                <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Lock Now</span>
              </button>
            </div>
          </div>
        </div>

        {/* App Switcher Privacy Shield */}
        <div className="pt-3 border-t border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-sunken border border-line">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-surface border border-line flex items-center justify-center text-accent shrink-0 mt-0.5 sm:mt-0">
                <Eye className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-ink block">App Switcher Privacy Shield</span>
                <p className="text-xs text-ink-3">
                  Blurs app snapshot when switching apps to protect sensitive balances from screen previews.
                </p>
              </div>
            </div>

            <div className="flex items-center self-end sm:self-center shrink-0">
              <BouncySwitch
                checked={isPrivacyShieldSettingEnabled}
                onChange={(next) => setPrivacyShieldSetting(next)}
                ariaLabel="Toggle app switcher privacy shield"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Exchange Rates & Backup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Forex Rates (Admin-only editable; view-only for standard users) */}
        <div className="lg-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div className="flex items-center space-x-2">
              <Coins className="w-4 h-4 text-accent" strokeWidth={1.8} />
              <h2 className="text-sm font-bold text-ink">Exchange Rates (vs GHS)</h2>
            </div>
            {isAdmin ? (
              <span className="lg-tag lg-tag-accent">
                Admin Control
              </span>
            ) : (
              <span className="lg-tag">
                <Lock className="w-3 h-3" />
                Admin Managed
              </span>
            )}
          </div>

          <form onSubmit={handleSaveRates} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="lg-label">
                  1 USD (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  disabled={!isAdmin}
                  value={usdRate}
                  onChange={(e) => setUsdRate(e.target.value)}
                  className={`lg-input text-xs font-mono-num num ${!isAdmin ? 'opacity-85 cursor-not-allowed bg-sunken' : ''}`}
                />
              </div>
              <div>
                <label className="lg-label">
                  1 EUR (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  disabled={!isAdmin}
                  value={eurRate}
                  onChange={(e) => setEurRate(e.target.value)}
                  className={`lg-input text-xs font-mono-num num ${!isAdmin ? 'opacity-85 cursor-not-allowed bg-sunken' : ''}`}
                />
              </div>
              <div>
                <label className="lg-label">
                  1 GBP (GHS)
                </label>
                <input
                  type="number"
                  step="0.01"
                  disabled={!isAdmin}
                  value={gbpRate}
                  onChange={(e) => setGbpRate(e.target.value)}
                  className={`lg-input text-xs font-mono-num num ${!isAdmin ? 'opacity-85 cursor-not-allowed bg-sunken' : ''}`}
                />
              </div>
              <div>
                <label className="lg-label">
                  1 NGN (GHS)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  disabled={!isAdmin}
                  value={ngnRate}
                  onChange={(e) => setNgnRate(e.target.value)}
                  className={`lg-input text-xs font-mono-num num ${!isAdmin ? 'opacity-85 cursor-not-allowed bg-sunken' : ''}`}
                />
              </div>
            </div>

            {isAdmin ? (
              <SpinnerCheckButton
                type="submit"
                status={ratesSaveStatus}
                disabled={isSavingRates}
                loadingLabel="Updating..."
                successLabel="Rates Updated"
                className="lg-btn lg-btn-quiet text-xs font-semibold"
                idleContent={
                  <>
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Update Conversion Rates</span>
                  </>
                }
              />
            ) : (
              <p className="text-xs text-ink-3 pt-0.5">
                Conversion rates are set globally by the platform administrator.
              </p>
            )}
          </form>
        </div>

        {/* Data Backup & Recovery */}
        <div className="lg-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center space-x-2 border-b border-line pb-3">
            <Shield className="w-4 h-4 text-accent" strokeWidth={1.75} />
            <h2 className="text-sm font-bold text-ink">Backup &amp; Recovery</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3 p-3 bg-sunken rounded-xl border border-line">
              <div>
                <span className="font-bold text-ink block">Export Data</span>
                <span className="text-xs text-ink-3">Download full JSON snapshot.</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="lg-btn lg-btn-solid text-xs shrink-0"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Export JSON</span>
              </button>
            </div>

            <div className="p-3 bg-sunken rounded-xl border border-line space-y-2">
              <span className="font-bold text-ink block">Restore Backup</span>
              <textarea
                rows={2}
                placeholder="Paste backup JSON data..."
                value={restoreJson}
                onChange={(e) => setRestoreJson(e.target.value)}
                className="lg-input font-mono-num text-xs p-2.5 resize-y"
              />
              <WhyDisabledButton
                type="button"
                onClick={handleRestoreBackup}
                disabled={isRestoring || !restoreJson.trim()}
                reason={
                  isRestoring
                    ? 'Restoring snapshot...'
                    : 'Paste a backup JSON snapshot above to enable restore'
                }
                className="lg-btn lg-btn-quiet text-xs font-semibold"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Restore Snapshot</span>
              </WhyDisabledButton>
            </div>
          </div>
        </div>

        {/* App Installation & PWA */}
        <div className="lg-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center space-x-2 border-b border-line pb-3">
            <Smartphone className="w-4 h-4 text-accent" strokeWidth={1.8} />
            <h2 className="text-sm font-bold text-ink">App Installation &amp; Offline</h2>
          </div>

          <div className="p-3 bg-sunken rounded-xl border border-line flex items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-ink block">
                {isInstalled ? 'App Installed' : 'Install to Device'}
              </span>
              <span className="text-xs text-ink-3">
                {isInstalled 
                  ? 'Fimara is running as an installed standalone application.' 
                  : 'Install Fimara directly to your home screen or desktop for rapid offline access.'}
              </span>
            </div>
            {!isInstalled && (
              <button
                type="button"
                onClick={() => setShowInstallModal(true)}
                className="lg-btn lg-btn-solid text-xs shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-on-solid" strokeWidth={1.8} />
                <span>Install App</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <TermsModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        isAccepted={true}
      />
      <PrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        isAccepted={true}
      />
      <InstallPwaModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />

      {/* Reset Balance Confirmation Modal */}
      {showResetConfirmModal && (
        <div
          className="lg-scrim"
          role="dialog"
          aria-modal="true"
          onClick={() => !isResettingBalance && setShowResetConfirmModal(false)}
        >
          <div className="lg-sheet p-5 sm:p-6 space-y-4 max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="lg-sheet-grip" />
            <div className="flex items-start space-x-3">
              <div className="p-2.5 rounded-xl bg-warn-soft text-warn border border-line shrink-0">
                <RotateCcw className="w-5 h-5" strokeWidth={1.8} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-ink">
                  Reset Active Net Balance to 0.00?
                </h3>
                <p className="text-xs text-ink-3 leading-relaxed">
                  Restarts active dashboard calculation for a new financial period. All past transactions remain permanently in <strong>Monthly History</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                disabled={isResettingBalance}
                className="lg-btn lg-btn-quiet text-xs"
              >
                Cancel
              </button>
              <HoldToConfirmButton
                onConfirm={handleResetBalance}
                isLoading={isResettingBalance}
                label="Hold to Reset to 0.00"
                holdingLabel="Keep holding..."
                loadingLabel="Resetting..."
              />
            </div>
          </div>
        </div>
      )}

      {/* Restore Backup Confirmation Modal */}
      {showRestoreConfirmModal && (
        <div
          className="lg-scrim"
          role="dialog"
          aria-modal="true"
          onClick={() => !isRestoring && setShowRestoreConfirmModal(false)}
        >
          <div className="lg-sheet p-5 sm:p-6 space-y-4 max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="lg-sheet-grip" />
            <div className="flex items-start space-x-3">
              <div className="p-2.5 rounded-xl bg-warn-soft text-warn border border-line shrink-0">
                <Upload className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-ink">
                  Overwrite Ledger with Backup?
                </h3>
                <p className="text-xs text-ink-3 leading-relaxed">
                  Restoring this JSON snapshot will overwrite your current active ledger records. Please make sure you have exported a recent copy first.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setShowRestoreConfirmModal(false)}
                disabled={isRestoring}
                className="lg-btn lg-btn-quiet text-xs"
              >
                Cancel
              </button>
              <HoldToConfirmButton
                onConfirm={executeRestoreBackup}
                isLoading={isRestoring}
                label="Hold to Restore Snapshot"
                holdingLabel="Keep holding..."
                loadingLabel="Restoring..."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
