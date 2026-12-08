import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LedgerLogo } from '../components/LedgerLogo';
import { TermsModal } from '../components/TermsModal';
import { PrivacyModal } from '../components/PrivacyModal';
import { AuthPage, AuthMode } from './AuthPage';
import fimaraWorkspaceHeroImg from '../assets/images/fimara_user_workspace_hero_1796737610591.jpg';
import fimaraEveningStrategyImg from '../assets/images/fimara_evening_strategy_desk_1796737992463.jpg';
import fimaraMobileCloseupImg from '../assets/images/fimara_mobile_app_closeup_1796737610431.jpg';
import fimaraBusinessTabletImg from '../assets/images/fimara_business_owner_tablet_1796737992651.jpg';

const HERO_SLIDES = [
  {
    label: 'Ledger',
    eyebrow: 'Financial Operating System',
    title: 'Manage personal and business money in one calm ledger.',
    description:
      'Track multi-currency cashflows, isolate entity budgets, and keep every receipt accounted for without spreadsheet clutter.',
    image: fimaraWorkspaceHeroImg,
    alt: 'Entrepreneur reviewing financial charts on a laptop and smartphone at a studio desk',
  },
  {
    label: 'Fima AI',
    eyebrow: 'AI Financial Intelligence',
    title: 'Forecast cashflow and spot spending leaks with live voice.',
    description:
      'Ask questions in plain language, project category burn rates, and hear real-time financial briefings built around your ledger.',
    image: fimaraEveningStrategyImg,
    alt: 'Founder reviewing evening cashflow forecasts on a laptop at an oak desk',
  },
  {
    label: 'Vaults',
    eyebrow: 'Savings Vaults',
    title: 'Ring-fence your goals with automated next-day payouts.',
    description:
      'Deposit effortlessly via Mobile Money or Card, lock target milestones, and withdraw directly on a T+1 settlement schedule.',
    image: fimaraMobileCloseupImg,
    alt: 'Person checking mobile savings vault balances and recent transactions on a smartphone',
  },
  {
    label: 'Profiles',
    eyebrow: 'Multi-Entity Architecture',
    title: 'Keep personal life and business books cleanly separated.',
    description:
      'Switch between personal, business, and family workspaces in one tap with independent PIN locks and dedicated exchange rates.',
    image: fimaraBusinessTabletImg,
    alt: 'Studio owner reviewing daily business cashflow on a tablet and phone at a wooden counter',
  },
];

function readInitialView(): { view: 'landing' | 'auth'; mode: AuthMode } {
  if (typeof window === 'undefined') return { view: 'landing', mode: 'login' };
  const hash = window.location.hash.toLowerCase();
  if (hash === '#signup') return { view: 'auth', mode: 'signup' };
  if (hash === '#signin') return { view: 'auth', mode: 'login' };
  if (hash === '#recover') return { view: 'auth', mode: 'forgot_password' };
  return { view: 'landing', mode: 'login' };
}

export const LandingPage: React.FC = () => {
  const { sessionExpiredMessage } = useAuth();

  const initial = readInitialView();
  const [pageView, setPageView] = useState<'landing' | 'auth'>(
    sessionExpiredMessage ? 'auth' : initial.view
  );
  const [requestedAuthMode, setRequestedAuthMode] = useState<AuthMode>(
    sessionExpiredMessage ? 'login' : initial.mode
  );

  const [headlineIndex, setHeadlineIndex] = useState(0);
  const [failedSceneIndexes, setFailedSceneIndexes] = useState<Record<number, boolean>>({});
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  // Automatically bring user to Sign In if a session expiration notice exists
  useEffect(() => {
    if (sessionExpiredMessage) {
      setRequestedAuthMode('login');
      setPageView('auth');
    }
  }, [sessionExpiredMessage]);

  // Keep browser Back/Forward working cleanly between Landing and Auth views
  useEffect(() => {
    const syncFromHash = () => {
      const next = readInitialView();
      setPageView(next.view);
      setRequestedAuthMode(next.mode);
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);

  // Rotate highlight and background scene every 5 seconds while on Landing view
  useEffect(() => {
    if (pageView !== 'landing') return;
    const timer = setTimeout(() => {
      setHeadlineIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearTimeout(timer);
  }, [headlineIndex, pageView]);

  const openAuthView = (mode: AuthMode) => {
    setRequestedAuthMode(mode);
    setPageView('auth');
    if (typeof window !== 'undefined') {
      const targetHash = mode === 'signup' ? '#signup' : mode === 'forgot_password' ? '#recover' : '#signin';
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${targetHash}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const backToLanding = () => {
    setPageView('landing');
    if (typeof window !== 'undefined') {
      if (window.location.hash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activeSlide = HERO_SLIDES[headlineIndex];

  return (
    <>
      {pageView === 'auth' ? (
        <AuthPage
          initialMode={requestedAuthMode}
          onBackToLanding={backToLanding}
        />
      ) : (
        <div className="relative min-h-[100dvh] flex flex-col justify-between bg-[#070B12] text-white font-sans overflow-x-hidden selection:bg-sky-400/30">
          {/* Four-Scene Fullscreen Editorial Photography Backdrop */}
          <div
            className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bg-[#070B12]"
            aria-hidden="true"
          >
            {HERO_SLIDES.map((slide, idx) => {
              if (failedSceneIndexes[idx]) return null;
              const isActive = idx === headlineIndex;
              return (
                <img
                  key={slide.label}
                  src={slide.image}
                  alt={slide.alt}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setFailedSceneIndexes((prev) => ({ ...prev, [idx]: true }))}
                  className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-1000 ease-out ${
                    isActive ? 'opacity-100 lg-ken-burns' : 'opacity-0'
                  }`}
                />
              );
            })}

            {/* Measured directional contrast scrim — lets the scene breathe right through the top navbar */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(100deg, rgba(7, 11, 18, 0.86) 0%, rgba(7, 11, 18, 0.56) 48%, rgba(7, 11, 18, 0.24) 100%)',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(7, 11, 18, 0.42) 0%, rgba(7, 11, 18, 0.06) 24%, rgba(7, 11, 18, 0.35) 64%, rgba(7, 11, 18, 0.88) 100%)',
              }}
            />
          </div>

          {/* Seamless Colourless Navbar — Logo + Fimara only, zero background/borders/buttons */}
          <header className="relative z-20 w-full bg-transparent pt-[max(env(safe-area-inset-top,0px),0.5rem)] shrink-0">
            <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 sm:h-20 flex items-center">
              <div className="inline-flex items-center gap-2.5 text-left select-none">
                <LedgerLogo size={30} className="sm:w-8 sm:h-8" />
                <span className="text-base sm:text-lg font-bold tracking-tight text-white font-display drop-shadow-xs">
                  Fimara
                </span>
              </div>
            </div>
          </header>

          {/* Fullscreen Hero Focal Stage */}
          <main className="relative z-20 flex-1 flex flex-col justify-end lg:justify-center max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4 pb-6 sm:py-10 lg:py-12">
            <div className="max-w-2xl w-full space-y-5 sm:space-y-7 lg:space-y-8">
              {/* Dynamic Scene Copy */}
              <div className="min-h-[136px] sm:min-h-[176px] md:min-h-[196px] flex flex-col justify-end lg:justify-start">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={headlineIndex}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                    className="space-y-2.5 sm:space-y-3"
                  >
                    <p className="t-eyebrow !text-sky-300 tracking-[0.12em]">
                      {activeSlide.eyebrow}
                    </p>

                    <h1 className="text-[clamp(1.7rem,4.4vw,3.5rem)] font-extrabold tracking-[-0.03em] text-white leading-[1.08] font-display [text-wrap:balance]">
                      {activeSlide.title}
                    </h1>

                    <p className="text-sm sm:text-base md:text-[17px] text-white/80 leading-relaxed max-w-[52ch]">
                      {activeSlide.description}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Animated Primary CTA Cluster on the Hero Canvas */}
              <div className="flex flex-col min-[420px]:flex-row items-stretch min-[420px]:items-center gap-3 pt-1">
                <motion.button
                  type="button"
                  onClick={() => openAuthView('signup')}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{
                    type: 'spring',
                    stiffness: 340,
                    damping: 26,
                    mass: 0.75,
                  }}
                  style={{ willChange: 'transform' }}
                  className="group relative overflow-hidden inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 rounded-xl bg-white text-slate-950 text-sm font-bold tracking-tight shadow-lg hover:bg-sky-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 lg-cta-sheen"
                    style={{
                      background:
                        'linear-gradient(108deg, transparent 22%, rgba(56, 189, 248, 0.22) 45%, rgba(255, 255, 255, 0.55) 50%, rgba(56, 189, 248, 0.22) 55%, transparent 78%)',
                    }}
                  />
                  <span className="relative z-10">Create Account</span>
                  <ArrowRight
                    className="relative z-10 w-4 h-4 transition-transform duration-200 ease-out group-hover:translate-x-1"
                    strokeWidth={1.75}
                  />
                </motion.button>

                <motion.button
                  type="button"
                  onClick={() => openAuthView('login')}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2, scale: 1.015 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{
                    type: 'spring',
                    stiffness: 340,
                    damping: 26,
                    mass: 0.75,
                  }}
                  style={{ willChange: 'transform' }}
                  className="group relative overflow-hidden inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 rounded-xl bg-slate-950/55 hover:bg-slate-950/70 text-white text-sm font-semibold border border-white/25 hover:border-white/45 shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 lg-cta-sheen-delayed"
                    style={{
                      background:
                        'linear-gradient(108deg, transparent 24%, rgba(255, 255, 255, 0.14) 50%, transparent 76%)',
                    }}
                  />
                  <span className="relative z-10">Sign In</span>
                  <LogIn
                    className="relative z-10 w-4 h-4 text-sky-300 transition-transform duration-200 ease-out group-hover:translate-x-0.5"
                    strokeWidth={1.75}
                  />
                </motion.button>
              </div>

              {/* Interactive Four-Scene Progress Sliders (zero numbers) */}
              <div
                className="grid grid-cols-4 gap-2 sm:gap-4 pt-1 sm:pt-2 max-w-xl"
                role="tablist"
                aria-label="Showcase scenes"
              >
                {HERO_SLIDES.map((slide, idx) => {
                  const isActive = idx === headlineIndex;
                  const isPast = idx < headlineIndex;
                  return (
                    <button
                      key={slide.label}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setHeadlineIndex(idx)}
                      aria-label={`Show scene: ${slide.eyebrow}`}
                      className="group min-h-[44px] py-2 flex flex-col justify-center gap-1.5 text-left cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 min-w-0"
                    >
                      <span className="block w-full h-[3px] rounded-full overflow-hidden bg-white/25 group-hover:bg-white/40 transition-colors">
                        {isActive ? (
                          <span
                            key={headlineIndex}
                            className="block h-full w-full rounded-full bg-sky-400 lg-slide-fill"
                          />
                        ) : isPast ? (
                          <span className="block h-full w-full rounded-full bg-white/60" />
                        ) : null}
                      </span>
                      <span
                        className={`text-[11px] sm:text-xs tracking-tight truncate transition-colors ${
                          isActive
                            ? 'text-white font-semibold'
                            : 'text-white/60 group-hover:text-white/85'
                        }`}
                      >
                        {slide.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </main>

          {/* Quiet Seamless Bottom Strip */}
          <footer className="relative z-20 w-full px-4 sm:px-8 pb-[max(env(safe-area-inset-bottom,0px),1rem)] pt-2 text-xs text-white/65 shrink-0">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 border-t border-white/12 pt-3.5 sm:pt-4">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>Multi-Entity Ledger</span>
                <span aria-hidden="true">·</span>
                <span>T+1 Savings Vaults</span>
                <span aria-hidden="true">·</span>
                <span className="num">GHS, USD, EUR, GBP &amp; NGN</span>
                <span aria-hidden="true">·</span>
                <span>MTN, Telecel &amp; AT MoMo</span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTermsModal(true)}
                  className="hover:text-white underline transition-colors cursor-pointer py-1"
                >
                  Terms
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(true)}
                  className="hover:text-white underline transition-colors cursor-pointer py-1"
                >
                  Privacy Policy
                </button>
              </div>
            </div>
          </footer>
        </div>
      )}

      {/* Legal Modals (accessible from both Landing and Auth pages) */}
      <TermsModal
        isOpen={showTermsModal}
        onClose={() => setShowTermsModal(false)}
      />
      <PrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />
    </>
  );
};
