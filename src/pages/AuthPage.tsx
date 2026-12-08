import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ForgotPasswordModal } from '../components/Modals/ForgotPasswordModal';
import { TermsModal } from '../components/TermsModal';
import { PrivacyModal } from '../components/PrivacyModal';
import { AuthTransitionOverlay } from '../components/AuthTransitionOverlay';
import { LedgerLogo } from '../components/LedgerLogo';
import { api } from '../api/client';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  ArrowRight,
  Lock,
  Mail,
  User as UserIcon,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
  Clock,
  X,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  WifiOff,
  Fingerprint,
  Layers,
  Shield,
  Smartphone,
} from 'lucide-react';
import {
  isBiometricsSupported,
  isBiometricsConfigured,
  getLastBiometricUser,
} from '../services/biometrics';
import { WhyDisabledButton } from '../components/common/TactileControls';
import fimaraWorkspaceHeroImg from '../assets/images/fimara_user_workspace_hero_1796737610591.jpg';
import fimaraEveningStrategyImg from '../assets/images/fimara_evening_strategy_desk_1796737992463.jpg';
import fimaraBusinessTabletImg from '../assets/images/fimara_business_owner_tablet_1796737992651.jpg';

declare global {
  interface Window {
    google?: any;
  }
}

export type AuthMode = 'signup' | 'login' | 'forgot_password';

interface AuthPageProps {
  initialMode?: AuthMode;
  onBackToLanding: () => void;
}

const MODE_SCENES: Record<
  AuthMode,
  {
    image: string;
    alt: string;
    eyebrow: string;
    editorialTitle: string;
    editorialCopy: string;
  }
> = {
  login: {
    image: fimaraWorkspaceHeroImg,
    alt: 'Founder checking financial balances on laptop and phone',
    eyebrow: 'Workspace Access',
    editorialTitle: 'Step back into your calm financial command center.',
    editorialCopy:
      'Review multi-entity cashflows, savings vault milestones, and live Fima AI briefings in one unified ledger.',
  },
  signup: {
    image: fimaraBusinessTabletImg,
    alt: 'Business owner reviewing ledger books on a tablet',
    eyebrow: 'New Workspace',
    editorialTitle: 'Clean books for every entity you run.',
    editorialCopy:
      'Keep personal savings and business operations cleanly separated with independent PIN locks and T+1 payout vaults.',
  },
  forgot_password: {
    image: fimaraEveningStrategyImg,
    alt: 'Entrepreneur reviewing account security and forecasts at desk',
    eyebrow: 'Account Recovery',
    editorialTitle: 'Restore access to your ledger safely.',
    editorialCopy:
      'Verify your identity with a 6-digit recovery code sent directly to your registered email address.',
  },
};

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'login',
  onBackToLanding,
}) => {
  const {
    login,
    loginOffline,
    loginBiometrics,
    register,
    loginWithGoogle,
    forgotPassword,
    resetPassword,
    sessionExpiredMessage,
    clearSessionExpiredMessage,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isOnline } = useNetworkStatus();

  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [isOfflinePinMode, setIsOfflinePinMode] = useState(!isOnline);
  const [offlinePin, setOfflinePin] = useState('');
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const [isBiometricPrompting, setIsBiometricPrompting] = useState(false);
  const [isAuthShaking, setIsAuthShaking] = useState(false);

  useEffect(() => {
    setAuthMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!isOnline) {
      setIsOfflinePinMode(true);
      setAuthMode('login');
    }
  }, [isOnline]);

  useEffect(() => {
    isBiometricsSupported().then((supported) => {
      if (supported) {
        const last = getLastBiometricUser();
        if (last && isBiometricsConfigured(last.id)) {
          setHasBiometrics(true);
        }
      }
    });
  }, []);

  // Signup fields
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Password visibility states
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Forgot Password fields
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotTargetEmail, setForgotTargetEmail] = useState('');
  const [forgotTargetMaskedEmail, setForgotTargetMaskedEmail] = useState('');
  const [isForgotSubmitting, setIsForgotSubmitting] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);

  // Google Identity Services (GSI) state
  const [googleClientId, setGoogleClientId] = useState<string>(
    '326677332678-ul6bsctqil1qos6fgnvph71qbas9u8jl.apps.googleusercontent.com'
  );
  const [gsiLoaded, setGsiLoaded] = useState(false);
  const googleBtnLoginRef = useRef<HTMLDivElement>(null);
  const googleBtnSignupRef = useRef<HTMLDivElement>(null);

  // Google Sign-In & Username Selection Modal state
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [googleUsername, setGoogleUsername] = useState('');
  const [isGoogleProcessing, setIsGoogleProcessing] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const triggerAuthShake = () => {
    setIsAuthShaking(false);
    requestAnimationFrame(() => setIsAuthShaking(true));
  };

  useEffect(() => {
    if (!isAuthShaking) return;
    const t = setTimeout(() => setIsAuthShaking(false), 380);
    return () => clearTimeout(t);
  }, [isAuthShaking]);

  useEffect(() => {
    if (formError || forgotError) {
      triggerAuthShake();
    }
  }, [formError, forgotError]);

  useEffect(() => {
    api
      .getAuthConfig()
      .then((cfg) => {
        if (cfg?.googleClientId) {
          setGoogleClientId(cfg.googleClientId);
        }
      })
      .catch(() => {});
  }, []);

  const handleCredentialResponse = useCallback(
    async (response: any) => {
      if (!response?.credential) return;
      setIsGoogleProcessing(true);
      setFormError(null);
      try {
        const res = await loginWithGoogle({
          credential: response.credential,
        });
        if (!res.success) {
          setFormError(res.error || 'Google authentication failed');
          setIsGoogleProcessing(false);
        }
      } catch (err: any) {
        setFormError(err.message || 'Google authentication encountered an error');
        setIsGoogleProcessing(false);
      }
    },
    [loginWithGoogle]
  );

  // Initialize and render Google Identity Services buttons with responsive width
  const renderGsiButtons = useCallback(() => {
    if (typeof window === 'undefined' || !window.google?.accounts?.id || !googleClientId) return;

    try {
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: handleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      setGsiLoaded(true);

      const maxContainerWidth = Math.min(360, Math.max(220, window.innerWidth - 48));

      if (googleBtnSignupRef.current) {
        const measuredWidth = googleBtnSignupRef.current.clientWidth || maxContainerWidth;
        const btnWidth = Math.min(360, Math.max(220, Math.floor(measuredWidth)));
        googleBtnSignupRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnSignupRef.current, {
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          type: 'standard',
          text: 'signup_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: btnWidth,
        });
      }

      if (googleBtnLoginRef.current) {
        const measuredWidth = googleBtnLoginRef.current.clientWidth || maxContainerWidth;
        const btnWidth = Math.min(360, Math.max(220, Math.floor(measuredWidth)));
        googleBtnLoginRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnLoginRef.current, {
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          type: 'standard',
          text: 'signin_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: btnWidth,
        });
      }
    } catch (err) {
      console.warn('Google Identity Services render warning:', err);
    }
  }, [googleClientId, theme, handleCredentialResponse]);

  useEffect(() => {
    if (window.google?.accounts?.id) {
      renderGsiButtons();
    } else {
      const timer = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(timer);
          renderGsiButtons();
        }
      }, 250);
      return () => clearInterval(timer);
    }
  }, [renderGsiButtons, authMode]);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    const handleResize = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (window.google?.accounts?.id) {
          renderGsiButtons();
        }
      }, 200);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
    };
  }, [renderGsiButtons]);

  const handleOpenGoogleModal = () => {
    setGoogleError(null);
    if (email && email.includes('@')) {
      setGoogleEmail(email);
      setGoogleUsername(username || email.split('@')[0]);
    } else if (loginIdentifier && loginIdentifier.includes('@')) {
      setGoogleEmail(loginIdentifier);
      setGoogleUsername(loginIdentifier.split('@')[0]);
    }
    setShowGoogleModal(true);
  };

  const handleTriggerGoogleAuth = () => {
    if (typeof window !== 'undefined' && window.google?.accounts?.id) {
      try {
        const container =
          authMode === 'signup' ? googleBtnSignupRef.current : googleBtnLoginRef.current;
        const gsiBtn = container?.querySelector('div[role="button"]') as HTMLElement;
        if (gsiBtn) {
          gsiBtn.click();
          return;
        }

        window.google.accounts.id.prompt((notification: any) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            handleOpenGoogleModal();
          }
        });
      } catch {
        handleOpenGoogleModal();
      }
    } else {
      handleOpenGoogleModal();
    }
  };

  const handleGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGoogleError(null);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!googleEmail.trim() || !emailRegex.test(googleEmail.trim())) {
      setGoogleError('Please enter a valid Google email address.');
      return;
    }

    if (googleUsername && googleUsername.trim().length < 3) {
      setGoogleError('Username must be at least 3 characters.');
      return;
    }

    setIsGoogleProcessing(true);
    try {
      const res = await loginWithGoogle({
        email: googleEmail.trim(),
        name: googleName.trim() || googleEmail.split('@')[0],
        requestedUsername: googleUsername.trim(),
      });

      if (!res.success) {
        setIsGoogleProcessing(false);
        setGoogleError(res.error || 'Failed to authenticate with Google');
      } else {
        setShowGoogleModal(false);
      }
    } catch {
      setIsGoogleProcessing(false);
      setGoogleError('Failed to complete Google Sign-In. Please try again.');
    }
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (!forgotIdentifier.trim()) {
      setForgotError('Please enter your email or username.');
      return;
    }

    setIsForgotSubmitting(true);
    try {
      const res = await forgotPassword(forgotIdentifier.trim());
      setIsForgotSubmitting(false);

      if (!res.success) {
        setForgotError(res.error || 'Failed to request password reset code');
        return;
      }

      const realEmail = res.email || forgotIdentifier.trim();
      const maskedDisplay = res.maskedEmail || realEmail;
      setForgotTargetEmail(realEmail);
      setForgotTargetMaskedEmail(maskedDisplay);
      setForgotCode('');
      setForgotStep('reset');
      setForgotSuccess(res.message || 'A 6-digit recovery code has been sent to your email.');
    } catch (err: any) {
      setIsForgotSubmitting(false);
      setForgotError(err.message || 'Error processing request');
    }
  };

  const handlePerformResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);

    if (!forgotCode.trim() || forgotCode.trim().length !== 6) {
      setForgotError('Please enter the 6-digit recovery code received in your email.');
      return;
    }

    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      setForgotError('New password must be at least 6 characters.');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('Passwords do not match.');
      return;
    }

    setIsForgotSubmitting(true);
    try {
      const res = await resetPassword({
        email: forgotTargetEmail || forgotIdentifier.trim(),
        identifier: forgotIdentifier.trim(),
        code: forgotCode.trim(),
        newPassword: forgotNewPassword,
      });
      setIsForgotSubmitting(false);

      if (!res.success) {
        setForgotError(res.error || 'Failed to reset password');
        return;
      }

      setAuthMode('login');
      setLoginIdentifier(forgotTargetEmail || forgotIdentifier.trim());
      setLoginPassword('');
      setFormSuccess('Password updated successfully! Please sign in with your new password.');
      setFormError(null);
      setForgotStep('request');
      setForgotCode('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
    } catch (err: any) {
      setIsForgotSubmitting(false);
      setForgotError(err.message || 'Error resetting password');
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!agreedToTerms) {
      setFormError('You must agree to the Terms & Conditions and Privacy Policy to proceed.');
      return;
    }

    if (!username.trim() || username.trim().length < 3) {
      setFormError('Username must be at least 3 characters.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim() || !emailRegex.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const [result] = await Promise.all([
        register({
          username: username.trim(),
          email: email.trim(),
          password,
          agreedToTerms,
        }),
        new Promise((resolve) => setTimeout(resolve, 850)),
      ]);

      if (!result.success) {
        setIsSubmitting(false);
        setFormError(result.error || 'Failed to create account.');
      }
    } catch {
      setIsSubmitting(false);
      setFormError('Failed to create account. Please try again.');
    }
  };

  const handleBiometricLogin = async () => {
    setIsBiometricPrompting(true);
    setFormError(null);
    try {
      const res = await loginBiometrics(loginIdentifier.trim() || undefined);
      if (!res.success) {
        setFormError(res.error || 'Biometric authentication failed.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Biometric authentication failed.');
    } finally {
      setIsBiometricPrompting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!loginIdentifier.trim()) {
      setFormError('Please enter your username or email.');
      return;
    }

    if (isOfflinePinMode) {
      if (!offlinePin || offlinePin.length !== 4) {
        setFormError('Please enter your 4-digit Offline PIN.');
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await loginOffline(loginIdentifier.trim(), offlinePin);
        if (!result.success) {
          setIsSubmitting(false);
          setFormError(result.error || 'Invalid Offline PIN or user not cached on this device.');
        }
      } catch (err: any) {
        setIsSubmitting(false);
        setFormError(err.message || 'Offline login failed. Please verify your PIN.');
      }
      return;
    }

    if (!loginPassword) {
      setFormError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const [result] = await Promise.all([
        login({
          usernameOrEmail: loginIdentifier.trim(),
          password: loginPassword,
        }),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);

      if (!result.success) {
        setIsSubmitting(false);
        setFormError(result.error || 'Invalid credentials. Please verify and try again.');
      }
    } catch {
      setIsSubmitting(false);
      setFormError('Authentication failed. Please verify credentials and try again.');
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setFormError(null);
    setFormSuccess(null);
    setForgotError(null);
    setForgotSuccess(null);
  };

  const headingCopy =
    authMode === 'forgot_password'
      ? 'Reset your password'
      : authMode === 'signup'
        ? 'Create your Fimara account'
        : 'Welcome back to Fimara';

  const subtitleCopy =
    authMode === 'forgot_password'
      ? 'Request a 6-digit recovery code to regain access to your ledger.'
      : authMode === 'signup'
        ? 'Set up your personal or business workspace in seconds.'
        : isOfflinePinMode
          ? 'Enter your local 4-digit PIN to open your cached ledger.'
          : 'Sign in to access your multi-entity balances, vaults, and Fima AI.';

  const scene = MODE_SCENES[authMode];

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink flex flex-col lg:flex-row font-sans transition-colors overflow-x-hidden selection:bg-accent/20">
      {/* =====================================================================
          DESKTOP LEFT EDITORIAL SHOWCASE PANEL
          ===================================================================== */}
      <aside className="hidden lg:flex lg:w-[45%] xl:w-[46%] 2xl:max-w-[780px] lg:sticky lg:top-0 lg:h-[100dvh] relative overflow-y-auto overflow-x-hidden bg-[#070B12] text-white flex-col justify-between gap-8 p-7 lg:p-9 xl:p-12 shrink-0">
        {/* Background scene crossfade */}
        <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
          {(Object.keys(MODE_SCENES) as AuthMode[]).map((key) => {
            const isActive = key === authMode;
            return (
              <img
                key={key}
                src={MODE_SCENES[key].image}
                alt={MODE_SCENES[key].alt}
                decoding="async"
                className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ease-out ${
                  isActive ? 'opacity-100' : 'opacity-0'
                }`}
              />
            );
          })}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(160deg, rgba(7, 11, 18, 0.72) 0%, rgba(7, 11, 18, 0.45) 42%, rgba(7, 11, 18, 0.94) 100%)',
            }}
          />
        </div>

        {/* Seamless Top Header inside Editorial Panel */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="group inline-flex items-center gap-2 text-sm font-medium text-white/85 hover:text-white transition-colors cursor-pointer py-1.5"
          >
            <ArrowLeft
              className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5"
              strokeWidth={1.75}
            />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2.5 text-left cursor-pointer"
          >
            <LedgerLogo size={28} />
            <span className="text-base font-bold tracking-tight text-white font-display">
              Fimara
            </span>
          </button>
        </div>

        {/* Bottom Editorial Anchor + Architectural Ledger Structure */}
        <div className="relative z-10 space-y-6 max-w-md">
          <AnimatePresence mode="wait">
            <motion.div
              key={authMode}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-3"
            >
              <p className="t-eyebrow !text-sky-300 tracking-[0.12em]">
                {scene.eyebrow}
              </p>
              <h2 className="text-2xl xl:text-[30px] font-extrabold tracking-[-0.025em] leading-[1.12] text-white font-display [text-wrap:balance]">
                {scene.editorialTitle}
              </h2>
              <p className="text-sm text-white/75 leading-relaxed">
                {scene.editorialCopy}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Architectural Ledger Summary Card */}
          <div className="rounded-2xl bg-[#0B1220]/75 border border-white/14 backdrop-blur-md p-4 sm:p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-white/10">
              <span className="font-semibold text-white/90">Workspace Capabilities</span>
              <span className="font-mono-num num text-sky-300">GHS · USD · EUR · GBP</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-white">Isolated Entity Ledgers</div>
                  <div className="text-white/65">Separate personal books and business operations cleanly.</div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Shield className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-white">T+1 Savings Vaults</div>
                  <div className="text-white/65">Lock milestones with automated next-day MoMo payouts.</div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Smartphone className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-white">Offline PIN &amp; Biometrics</div>
                  <div className="text-white/65">Unlock cached local ledgers even without signal.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          MOBILE ATMOSPHERIC PHOTOGRAPHIC HEADER (< lg)
          ===================================================================== */}
      <div className="lg:hidden relative overflow-hidden bg-[#070B12] text-white pt-[max(env(safe-area-inset-top,0px),0.5rem)] pb-6 sm:pb-8 px-4 sm:px-6 shrink-0">
        <img
          src={scene.image}
          alt={scene.alt}
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          aria-hidden="true"
        />
        <div
          className="absolute inset-0"
          aria-hidden="true"
          style={{
            background:
              'linear-gradient(180deg, rgba(7, 11, 18, 0.72) 0%, rgba(7, 11, 18, 0.88) 100%)',
          }}
        />

        <div className="relative z-10 max-w-md mx-auto space-y-3 sm:space-y-4">
          {/* Seamless transparent top bar */}
          <div className="h-12 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-white/90 hover:text-white py-1.5 pr-2 cursor-pointer"
              aria-label="Back to overview"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-2 text-left cursor-pointer"
            >
              <LedgerLogo size={24} />
              <span className="text-base font-bold tracking-tight text-white font-display">
                Fimara
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white hover:bg-white/20 transition-colors cursor-pointer"
              title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              aria-label="Toggle Theme"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-sky-300" strokeWidth={1.75} />
              ) : (
                <Moon className="w-4 h-4 text-white" strokeWidth={1.75} />
              )}
            </button>
          </div>

          <div className="space-y-1 pb-1">
            <p className="t-eyebrow !text-sky-300">{scene.eyebrow}</p>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white font-display [text-wrap:balance]">
              {headingCopy}
            </h1>
            <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
              {subtitleCopy}
            </p>
          </div>
        </div>
      </div>

      {/* =====================================================================
          RIGHT INTERACTIVE WORKSPACE (DESKTOP & MOBILE FORM SHEET)
          ===================================================================== */}
      <div className="flex-1 flex flex-col justify-between bg-canvas text-ink -mt-4 lg:mt-0 rounded-t-3xl lg:rounded-none relative z-20 min-w-0">
        {/* Desktop Top Utility Bar */}
        <div className="hidden lg:flex items-center justify-between px-10 xl:px-14 pt-7 pb-2">
          <div className="text-xs text-ink-3">
            {authMode === 'login' ? (
              <span>
                New to Fimara?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="text-accent font-semibold hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-accent font-semibold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="lg-iconbtn border border-line bg-surface hover:bg-sunken"
            title={theme === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            aria-label="Toggle Theme"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-accent" strokeWidth={1.75} />
            ) : (
              <Moon className="w-4 h-4 text-ink-3" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {/* Form Stage */}
        <main className="flex-1 flex flex-col justify-center px-4 sm:px-8 lg:px-10 py-5 sm:py-8">
          <div
            className={`w-full max-w-[420px] mx-auto space-y-4 sm:space-y-5 ${
              isAuthShaking ? 'lg-shake' : ''
            }`}
          >
            {/* Desktop Heading (left-aligned editorial typography) */}
            <div className="hidden lg:block space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-ink font-display [text-wrap:balance]">
                {headingCopy}
              </h1>
              <p className="text-sm text-ink-3 leading-relaxed">
                {subtitleCopy}
              </p>
            </div>

            {/* Segmented Mode Control with Smooth Sliding Indicator */}
            {authMode === 'forgot_password' ? (
              <div className="flex items-center justify-between p-1.5 bg-sunken rounded-xl border border-line">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink-3 hover:text-ink transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Back to Sign In</span>
                </button>
                <span className="px-3 py-1 text-xs font-bold text-ink bg-surface rounded-lg border border-line shadow-xs">
                  Password Recovery
                </span>
              </div>
            ) : (
              <div
                className="relative grid grid-cols-2 p-1 bg-sunken rounded-xl border border-line"
                role="tablist"
                aria-label="Authentication mode"
              >
                {(['login', 'signup'] as const).map((tab) => {
                  const isActive = authMode === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => switchMode(tab)}
                      className={`relative z-10 min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                        isActive ? 'text-ink' : 'text-ink-3 hover:text-ink'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="auth-mode-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-surface border border-line shadow-xs -z-10"
                        />
                      )}
                      {tab === 'login' ? 'Sign In' : 'Create Account'}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Session Notice */}
            {sessionExpiredMessage && (
              <div className="p-3 rounded-xl bg-warn-soft border border-line text-warn text-xs flex items-start justify-between space-x-2">
                <div className="flex items-start space-x-2">
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div>
                    <span className="font-bold block">Session Expired</span>
                    <span>{sessionExpiredMessage}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSessionExpiredMessage}
                  className="p-1.5 rounded-lg hover:bg-surface/60 transition-colors cursor-pointer"
                  aria-label="Clear notice"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {/* Success Banner */}
            {formSuccess && (
              <div className="p-3 rounded-xl bg-pos-soft border border-line text-pos text-xs flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 font-medium">{formSuccess}</div>
              </div>
            )}

            {/* Error Banner */}
            {formError && (
              <div className="p-3 rounded-xl bg-neg-soft border border-line text-neg text-xs flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 font-medium">{formError}</div>
              </div>
            )}

            {/* Active Auth Form */}
            <AnimatePresence mode="wait">
              {authMode === 'forgot_password' ? (
                <motion.div
                  key="forgot"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="space-y-4"
                >
                  {forgotSuccess && (
                    <div className="p-3 rounded-xl bg-pos-soft border border-line text-pos text-xs flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <div className="flex-1 font-medium">{forgotSuccess}</div>
                    </div>
                  )}
                  {forgotError && (
                    <div className="p-3 rounded-xl bg-neg-soft border border-line text-neg text-xs flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <div className="flex-1 font-medium">{forgotError}</div>
                    </div>
                  )}

                  {forgotStep === 'request' ? (
                    <form onSubmit={handleRequestResetCode} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">
                          Account Email or Username
                        </label>
                        <div className="relative">
                          <Mail
                            className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                            strokeWidth={1.75}
                          />
                          <input
                            type="text"
                            required
                            value={forgotIdentifier}
                            onChange={(e) => setForgotIdentifier(e.target.value)}
                            placeholder="Enter email or username"
                            className="lg-input pl-10 text-sm"
                          />
                        </div>
                      </div>

                      <motion.button
                        type="submit"
                        disabled={isForgotSubmitting}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.985 }}
                        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                        className="w-full lg-btn lg-btn-solid min-h-[46px] text-sm flex items-center justify-center gap-2"
                      >
                        <span>{isForgotSubmitting ? 'Sending Code...' : 'Send Recovery Code'}</span>
                        <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                      </motion.button>
                    </form>
                  ) : (
                    <form onSubmit={handlePerformResetPassword} className="space-y-4">
                      <div className="p-3 rounded-xl bg-sunken border border-line text-xs text-ink-3">
                        Code sent to <strong className="text-ink">{forgotTargetMaskedEmail}</strong>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">
                          6-Digit Recovery Code
                        </label>
                        <div className="relative">
                          <KeyRound
                            className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                            strokeWidth={1.75}
                          />
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={forgotCode}
                            onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                            className="lg-input pl-10 text-sm font-mono-num num text-center tracking-widest font-bold"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">
                          New Password
                        </label>
                        <div className="relative">
                          <Lock
                            className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                            strokeWidth={1.75}
                          />
                          <input
                            type={showForgotNewPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={forgotNewPassword}
                            onChange={(e) => setForgotNewPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className="lg-input pl-10 pr-11 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink transition-colors cursor-pointer"
                            aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                          >
                            {showForgotNewPassword ? (
                              <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                            ) : (
                              <Eye className="w-4 h-4" strokeWidth={1.75} />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">
                          Confirm New Password
                        </label>
                        <div className="relative">
                          <Lock
                            className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                            strokeWidth={1.75}
                          />
                          <input
                            type={showForgotConfirmPassword ? 'text' : 'password'}
                            required
                            value={forgotConfirmPassword}
                            onChange={(e) => setForgotConfirmPassword(e.target.value)}
                            placeholder="Repeat new password"
                            className="lg-input pl-10 pr-11 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink transition-colors cursor-pointer"
                            aria-label={showForgotConfirmPassword ? 'Hide password' : 'Show password'}
                          >
                            {showForgotConfirmPassword ? (
                              <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                            ) : (
                              <Eye className="w-4 h-4" strokeWidth={1.75} />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setForgotStep('request');
                            setForgotError(null);
                            setForgotSuccess(null);
                          }}
                          className="text-xs font-medium text-ink-3 hover:text-ink hover:underline cursor-pointer shrink-0"
                        >
                          Resend code
                        </button>
                        <WhyDisabledButton
                          type="submit"
                          disabled={
                            isForgotSubmitting || forgotCode.length !== 6 || forgotNewPassword.length < 6
                          }
                          reason={
                            isForgotSubmitting
                              ? 'Updating password...'
                              : forgotCode.length !== 6
                                ? 'Enter the 6-digit recovery code first'
                                : 'Password must be at least 6 characters'
                          }
                          className="lg-btn lg-btn-solid text-xs min-h-[44px] px-5 flex items-center gap-1.5"
                        >
                          <span>{isForgotSubmitting ? 'Updating...' : 'Set Password'}</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </WhyDisabledButton>
                      </div>
                    </form>
                  )}
                </motion.div>
              ) : authMode === 'signup' ? (
                <motion.form
                  key="signup"
                  onSubmit={handleSignup}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="space-y-3.5"
                >
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      Username <span className="text-neg">*</span>
                    </label>
                    <div className="relative">
                      <UserIcon
                        className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. alex_ledger"
                        className="lg-input pl-10 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      Email Address <span className="text-neg">*</span>
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                        strokeWidth={1.75}
                      />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="lg-input pl-10 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">
                        Password <span className="text-neg">*</span>
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                          strokeWidth={1.75}
                        />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="6+ chars"
                          className="lg-input pl-10 pr-10 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink transition-colors cursor-pointer"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? (
                            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                          ) : (
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">
                        Confirm <span className="text-neg">*</span>
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                          strokeWidth={1.75}
                        />
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat"
                          className="lg-input pl-10 pr-10 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-1 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink transition-colors cursor-pointer"
                          aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                          ) : (
                            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-1">
                    <label className="flex items-start gap-2.5 text-xs text-ink-3 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={agreedToTerms}
                        onChange={(e) => setAgreedToTerms(e.target.checked)}
                        className="mt-0.5 rounded border-line text-accent focus:ring-accent"
                      />
                      <span className="leading-snug">
                        I agree to the{' '}
                        <button
                          type="button"
                          onClick={() => setShowTermsModal(true)}
                          className="text-accent underline font-semibold cursor-pointer"
                        >
                          Terms
                        </button>{' '}
                        and{' '}
                        <button
                          type="button"
                          onClick={() => setShowPrivacyModal(true)}
                          className="text-accent underline font-semibold cursor-pointer"
                        >
                          Privacy Policy
                        </button>
                      </span>
                    </label>
                  </div>

                  <WhyDisabledButton
                    type="submit"
                    disabled={isSubmitting || !agreedToTerms}
                    reason={
                      isSubmitting
                        ? 'Creating your account...'
                        : 'Accept the Terms and Privacy Policy above to create your account'
                    }
                    className="w-full lg-btn lg-btn-solid min-h-[46px] text-sm flex items-center justify-center gap-2 mt-1"
                  >
                    <span>{isSubmitting ? 'Creating Account...' : 'Create Fimara Account'}</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                  </WhyDisabledButton>

                  <div className="my-2 flex items-center gap-3">
                    <div className="h-px flex-1 bg-line" />
                    <span className="t-eyebrow text-ink-3">or sign up with</span>
                    <div className="h-px flex-1 bg-line" />
                  </div>

                  <div className="w-full flex flex-col items-center overflow-hidden">
                    <div ref={googleBtnSignupRef} className="w-full flex justify-center min-h-[40px]" />
                    {!gsiLoaded && (
                      <button
                        type="button"
                        onClick={handleTriggerGoogleAuth}
                        className="w-full lg-btn lg-btn-quiet text-sm min-h-[44px] flex items-center justify-center gap-2"
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>Google</span>
                      </button>
                    )}
                  </div>
                </motion.form>
              ) : (
                <motion.form
                  key="login"
                  onSubmit={handleLogin}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="space-y-4"
                >
                  {!isOnline && (
                    <div className="p-3 rounded-xl bg-warn-soft border border-line text-warn text-xs flex items-center gap-2">
                      <WifiOff className="w-4 h-4 shrink-0 text-warn" strokeWidth={1.75} />
                      <span className="leading-snug">
                        Device is offline. Use your 4-digit PIN to unlock your local ledger.
                      </span>
                    </div>
                  )}

                  {isOnline && (
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-sunken border border-line text-xs">
                      <span className="text-ink-2 font-medium">
                        {isOfflinePinMode ? 'Offline 4-Digit PIN' : 'Password Sign-In'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsOfflinePinMode(!isOfflinePinMode);
                          setFormError(null);
                        }}
                        className="text-accent hover:underline font-semibold cursor-pointer"
                      >
                        {isOfflinePinMode ? 'Use Password' : 'Use 4-digit PIN'}
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      Username or Email <span className="text-neg">*</span>
                    </label>
                    <div className="relative">
                      <UserIcon
                        className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                        strokeWidth={1.75}
                      />
                      <input
                        type="text"
                        required
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder="Enter username or email"
                        className="lg-input pl-10 text-sm"
                      />
                    </div>
                  </div>

                  {isOfflinePinMode ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-semibold text-ink">
                          4-Digit Offline PIN <span className="text-neg">*</span>
                        </label>
                        <span className="text-xs text-ink-3">Local device lock</span>
                      </div>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                          strokeWidth={1.75}
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          required
                          value={offlinePin}
                          onChange={(e) => setOfflinePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="••••"
                          className="lg-input pl-10 font-mono-num num tracking-[0.45em] text-base font-bold"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold text-ink">
                          Password <span className="text-neg">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotIdentifier(loginIdentifier);
                            switchMode('forgot_password');
                          }}
                          className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"
                          strokeWidth={1.75}
                        />
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="lg-input pl-10 pr-11 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword(!showLoginPassword)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-ink-3 hover:text-ink transition-colors cursor-pointer"
                          title={showLoginPassword ? 'Hide password' : 'View password'}
                          aria-label={showLoginPassword ? 'Hide password' : 'View password'}
                        >
                          {showLoginPassword ? (
                            <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                          ) : (
                            <Eye className="w-4 h-4" strokeWidth={1.75} />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {hasBiometrics && (
                    <button
                      type="button"
                      onClick={handleBiometricLogin}
                      disabled={isBiometricPrompting}
                      className="w-full lg-btn lg-btn-quiet text-xs min-h-[44px] flex items-center justify-center gap-2 border border-line-strong text-accent hover:bg-accent-soft"
                    >
                      <Fingerprint className="w-4 h-4 text-accent" strokeWidth={1.75} />
                      <span>
                        {isBiometricPrompting
                          ? 'Scanning Biometrics...'
                          : 'Unlock with Fingerprint / Face ID'}
                      </span>
                    </button>
                  )}

                  <motion.button
                    type="submit"
                    disabled={isSubmitting}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.985 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 28 }}
                    className="group w-full lg-btn lg-btn-solid min-h-[46px] text-sm flex items-center justify-center gap-2 mt-1"
                  >
                    <span>
                      {isSubmitting
                        ? isOfflinePinMode
                          ? 'Unlocking Ledger...'
                          : 'Signing in...'
                        : isOfflinePinMode
                          ? 'Unlock Offline Ledger'
                          : 'Sign In to Fimara'}
                    </span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </motion.button>

                  {isOnline && !isOfflinePinMode && (
                    <>
                      <div className="my-2 flex items-center gap-3">
                        <div className="h-px flex-1 bg-line" />
                        <span className="t-eyebrow text-ink-3">or continue with</span>
                        <div className="h-px flex-1 bg-line" />
                      </div>

                      <div className="w-full flex flex-col items-center overflow-hidden">
                        <div ref={googleBtnLoginRef} className="w-full flex justify-center min-h-[40px]" />
                        {!gsiLoaded && (
                          <button
                            type="button"
                            onClick={handleTriggerGoogleAuth}
                            className="w-full lg-btn lg-btn-quiet text-sm min-h-[44px] flex items-center justify-center gap-2"
                          >
                            <svg className="w-4 h-4" viewBox="0 0 24 24">
                              <path
                                fill="#4285F4"
                                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                              />
                              <path
                                fill="#34A853"
                                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                              />
                              <path
                                fill="#EA4335"
                                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                              />
                            </svg>
                            <span>Google</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* Quiet Workspace Footer */}
        <footer className="border-t border-line py-4 px-5 sm:px-8 lg:px-10 text-xs text-ink-3">
          <div className="max-w-[420px] lg:max-w-none mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <span className="text-ink-3">Fimara Financial Operating System</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowTermsModal(true)}
                className="hover:text-ink underline transition-colors cursor-pointer"
              >
                Terms of Service
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="hover:text-ink underline transition-colors cursor-pointer"
              >
                Privacy Policy
              </button>
            </div>
          </div>
        </footer>
      </div>

      <TermsModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
        onAccept={() => setAgreedToTerms(true)}
        isAccepted={agreedToTerms}
      />
      <PrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        onAccept={() => setAgreedToTerms(true)}
        isAccepted={agreedToTerms}
      />
      <ForgotPasswordModal
        isOpen={showForgotPasswordModal}
        onClose={() => setShowForgotPasswordModal(false)}
        initialIdentifier={loginIdentifier}
      />

      {/* Google Sign-in & Custom Username Modal */}
      {showGoogleModal && (
        <div
          className="lg-scrim z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Continue with Google"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowGoogleModal(false);
              setGoogleError(null);
            }
          }}
        >
          <div className="lg-sheet relative max-w-md p-6">
            <div className="lg-sheet-grip sm:hidden" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                setShowGoogleModal(false);
                setGoogleError(null);
              }}
              className="lg-iconbtn absolute top-4 right-4"
              aria-label="Close"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>

            <div className="flex items-center space-x-3 mb-4 pr-8">
              <div className="w-9 h-9 rounded-xl bg-sunken border border-line flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">Continue with Google</h3>
                <p className="text-xs text-ink-3">Sign in or create your Fimara account</p>
              </div>
            </div>

            {googleError && (
              <div className="mb-3.5 p-3 rounded-xl bg-neg-soft border border-line text-neg text-xs flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="flex-1 font-medium">{googleError}</div>
              </div>
            )}

            <form onSubmit={handleGoogleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Google Account Email <span className="text-neg">*</span>
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="email"
                    required
                    value={googleEmail}
                    onChange={(e) => setGoogleEmail(e.target.value)}
                    placeholder="user@gmail.com"
                    className="lg-input pl-9 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Your Name (Optional)
                </label>
                <div className="relative">
                  <UserIcon
                    className="w-4 h-4 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={googleName}
                    onChange={(e) => setGoogleName(e.target.value)}
                    placeholder="e.g. Alex Pappoe"
                    className="lg-input pl-9 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Choose Username
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-3">
                    @
                  </span>
                  <input
                    type="text"
                    value={googleUsername}
                    onChange={(e) =>
                      setGoogleUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                    }
                    placeholder="my_username"
                    className="lg-input pl-8 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="lg-btn lg-btn-quiet text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGoogleProcessing || !googleEmail.trim()}
                  className="lg-btn lg-btn-solid text-xs flex items-center gap-1.5"
                >
                  {isGoogleProcessing ? 'Authenticating...' : 'Sign In with Google'}
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isSubmitting && (
        <AuthTransitionOverlay
          mode={authMode === 'login' ? 'login' : 'register'}
          usernameOrEmail={authMode === 'login' ? loginIdentifier : username}
        />
      )}
    </div>
  );
};
