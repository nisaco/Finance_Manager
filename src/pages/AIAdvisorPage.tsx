import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Send,
  Globe,
  Mic,
  ExternalLink,
  Search,
  AlertCircle,
  TrendingUp,
  Scale,
  PiggyBank,
  BrainCircuit,
  RefreshCw,
  Copy,
  Check,
  RotateCcw,
  Wallet,
  Volume2,
  VolumeX,
  X,
  ArrowRight,
  Paperclip,
  FileText,
  Pencil,
  WifiOff,
} from 'lucide-react';
import { useLedger } from '../context/LedgerContext';
import { useAuth } from '../context/AuthContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { api } from '../api/client';
import { AIMessageQuota } from '../types';
import { LiveVoiceModal } from '../components/Modals/LiveVoiceModal';
import { FormattedMessage } from '../components/FormattedMessage';
import { formatCurrency } from '../design/tokens';
import { HeartLikeButton } from '../components/common/TactileControls';

export interface AttachedFile {
  name: string;
  type: string;
  size?: number;
  data: string; // base64 data URL
}

interface Message {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: string;
  modelUsed?: string;
  groundingSources?: { title?: string; uri?: string }[];
  searchQueries?: string[];
  attachments?: AttachedFile[];
}

const QUICK_PROMPTS = [
  {
    title: 'Audit Budgets vs Spending',
    prompt: 'Please review my current net balance, monthly income, expenses, and active budgets. Identify any overspending velocity and suggest practical adjustments.',
    icon: Scale,
    category: 'Budgeting',
  },
  {
    title: 'Debt Payoff Optimization',
    prompt: 'Evaluate my current debts and liabilities. Provide a clear comparison of the Debt Avalanche vs Debt Snowball methods tailored to my balances.',
    icon: TrendingUp,
    category: 'Debt Strategy',
  },
  {
    title: 'Real-Time FX & Market Data',
    prompt: 'Use Google Search to find current USD to GHS, EUR to USD exchange rates, and recent interest rate or inflation trends.',
    icon: Globe,
    enableSearch: true,
    category: 'Market Research',
  },
  {
    title: 'Savings Vault Trajectory',
    prompt: 'Analyze my savings goals and determine what monthly contribution velocity is required to reach my targets.',
    icon: PiggyBank,
    category: 'Wealth Building',
  },
  {
    title: 'Deep Strategic Assessment',
    prompt: 'Act as a Senior Wealth Strategist. Perform an end-to-end audit of my financial profile and deliver a 90-day actionable roadmap.',
    icon: BrainCircuit,
    category: 'Strategy',
  },
];

export const AIAdvisorPage: React.FC = () => {
  const {
    activeProfile,
    transactions,
    budgets,
    goals,
    debts,
    summary,
  } = useLedger();
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus(user?.id);

  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.1-flash-lite');
  const [enableSearch, setEnableSearch] = useState<boolean>(false);
  const [inputPrompt, setInputPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLiveVoiceOpen, setIsLiveVoiceOpen] = useState<boolean>(false);
  const [includeFinancialContext] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState<string>('');
  const editInputRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea when editing a prompt
  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.setSelectionRange(
        editInputRef.current.value.length,
        editInputRef.current.value.length
      );
    }
  }, [editingId]);

  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [showLedgerSidebar, setShowLedgerSidebar] = useState<boolean>(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState<boolean>(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [quota, setQuota] = useState<AIMessageQuota | null>(null);

  // Lock body scroll when ledger sidebar is active
  useEffect(() => {
    if (showLedgerSidebar) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev === 'hidden' ? '' : prev;
      };
    } else {
      document.body.style.overflow = '';
    }
  }, [showLedgerSidebar]);

  // File attachment state: max 2 files/pictures/documents per prompt
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeProfile?.id) {
      api.getAIQuota(activeProfile.id).then(setQuota).catch((err) => {
        console.warn('Could not load initial AI quota:', err);
      });
    } else {
      api.getAIQuota().then(setQuota).catch(() => {});
    }
  }, [activeProfile?.id]);

  // Safe calculated ledger metrics
  const currency = activeProfile?.displayCurrency || 'GHS';
  const profileName = activeProfile?.name || 'Personal';
  const netBalance =
    summary?.netBalance ??
    transactions.reduce((acc, t) => acc + (t.type === 'income' ? t.amount : -t.amount), 0);
  const totalIncome =
    summary?.totalIncome ??
    transactions.filter((t) => t.type === 'income').reduce((a, b) => a + b.amount, 0);
  const totalExpense =
    summary?.totalExpense ??
    transactions.filter((t) => t.type === 'expense').reduce((a, b) => a + b.amount, 0);
  const monthIncome = summary?.monthIncome ?? totalIncome;
  const monthExpense = summary?.monthExpense ?? totalExpense;
  const savingsRate =
    summary?.savingsRate ??
    (monthIncome > 0
      ? Math.max(0, Math.round(((monthIncome - monthExpense) / monthIncome) * 100))
      : 0);
  const totalSavedInGoals =
    summary?.totalSavedInGoals ?? goals.reduce((acc, g) => acc + (g.current || 0), 0);
  const totalIOwe =
    summary?.totalIOwe ??
    debts
      .filter((d) => d.direction === 'i_owe')
      .reduce((acc, d) => acc + Math.max(0, d.amount - (d.paid || 0)), 0);

  const storageKey = `fima_chat_${user?.id || 'anon'}_${activeProfile?.id || 'default'}`;

  const getInitialGreeting = (pName: string, pCurr: string): Message => ({
    id: 'fima-welcome',
    role: 'model',
    content: `Hi, I'm Fima, your dedicated Finance Manager AI assistant.\n\nI have real-time access to your **${pName}** ledger (${pCurr}). I can audit your budget velocity, optimize debt payoffs, track goal trajectories, or assist with financial and economic research.\n\nHow can I help you today?`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    modelUsed: 'Fima Intelligence',
  });

  // Load persisted chat memory
  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return [getInitialGreeting(profileName, currency)];
  });

  const [likedMessageIds, setLikedMessageIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`${storageKey}_likes`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const toggleLikeMessage = (id: string) => {
    setLikedMessageIds((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(`${storageKey}_likes`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollToLastUserPrompt = (msgList: Message[] = messages, behavior: ScrollBehavior = 'smooth') => {
    const lastUser = [...msgList].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      const el = document.getElementById(`message-${lastUser.id}`);
      if (el) {
        if (scrollContainerRef.current) {
          const container = scrollContainerRef.current;
          const containerRect = container.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const targetScrollTop = container.scrollTop + (elRect.top - containerRect.top) - 24;
          container.scrollTo({ top: Math.max(0, targetScrollTop), behavior });
        } else {
          el.scrollIntoView({ behavior, block: 'start' });
        }
        return true;
      }
    }
    return false;
  };

  useEffect(() => {
    const t1 = setTimeout(() => {
      scrollToLastUserPrompt(messages, 'auto');
    }, 60);

    const t2 = setTimeout(() => {
      const scrolled = scrollToLastUserPrompt(messages, 'smooth');
      if (!scrolled && messages.length <= 1) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }, 280);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    try {
      if (messages.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify(messages));
      }
    } catch (err) {
      console.warn('Failed to save chat memory:', err);
    }
  }, [messages, storageKey]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          setTimeout(() => {
            scrollToLastUserPrompt(parsed, 'smooth');
          }, 150);
          return;
        }
      }
    } catch {}
    setMessages([getInitialGreeting(profileName, currency)]);
  }, [activeProfile?.id]);

  const buildProfileContext = () => {
    if (!includeFinancialContext) return undefined;

    const budgetsSummary =
      budgets.length > 0
        ? budgets
            .map(
              (b) =>
                `${b.category}: Limit ${currency} ${b.limit.toLocaleString()} (Spent: ${currency} ${(
                  b.spent || 0
                ).toLocaleString()})`
            )
            .join('; ')
        : 'No active budgets configured';

    const goalsSummary =
      goals.length > 0
        ? goals
            .map(
              (g) =>
                `${g.name}: Target ${currency} ${g.target.toLocaleString()} (Saved: ${currency} ${(
                  g.current || 0
                ).toLocaleString()}${g.deadline ? `, Target Date: ${g.deadline}` : ''})`
            )
            .join('; ')
        : 'No savings goals set';

    const debtsSummary =
      debts.length > 0
        ? debts
            .map(
              (d) =>
                `${d.direction === 'i_owe' ? 'I owe' : 'Owed to me'} ${d.person}: ${currency} ${Math.max(
                  0,
                  d.amount - (d.paid || 0)
                ).toLocaleString()}${d.note ? ` (${d.note})` : ''}`
            )
            .join('; ')
        : 'No active debts';

    const recentTransactionsSummary =
      transactions.length > 0
        ? transactions
            .slice(0, 8)
            .map(
              (t) =>
                `${t.date}: ${t.type.toUpperCase()} ${currency} ${t.amount.toLocaleString()} [${
                  t.category
                }] "${t.description || 'Transaction'}"`
            )
            .join('; ')
        : 'No transactions recorded yet';

    return {
      profileName,
      currency,
      profileType: activeProfile?.type || 'Personal',
      userName: user?.name || user?.username || 'Ledger User',
      userEmail: user?.email || '',
      netBalance,
      totalIncome,
      totalExpense,
      monthlyIncome: monthIncome,
      monthlyExpenses: monthExpense,
      savingsRate,
      totalSavedInGoals,
      totalIOwe,
      totalOwedToMe: summary?.totalOwedToMe ?? 0,
      budgetsSummary,
      goalsSummary,
      debtsSummary,
      recentTransactionsSummary,
    };
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setComposerNotice(null);
    const remainingSlots = 2 - attachments.length;
    if (remainingSlots <= 0) {
      setComposerNotice('Maximum of 2 files, pictures, or documents allowed per prompt.');
      return;
    }

    const filesToProcess = Array.from(files).slice(0, remainingSlots);
    filesToProcess.forEach((file) => {
      if (file.size > 8 * 1024 * 1024) {
        setComposerNotice(`"${file.name}" exceeds the 8MB file limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const base64Data = reader.result as string;
        setAttachments((prev) => {
          if (prev.length >= 2) return prev;
          return [
            ...prev,
            {
              name: file.name,
              type: file.type || 'application/octet-stream',
              size: file.size,
              data: base64Data,
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
    setComposerNotice(null);
  };

  const handleSendMessage = async (customText?: string, forceSearch?: boolean) => {
    const textToSend = (customText || inputPrompt).trim();
    if ((!textToSend && attachments.length === 0) || isLoading) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setComposerNotice('Internet connection required. Fima AI needs an active connection; your local ledgers remain available offline.');
      return;
    }
    setComposerNotice(null);

    const shouldSearch = forceSearch !== undefined ? forceSearch : enableSearch;
    const sentAttachments = [...attachments];

    const userMessage: Message = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'user',
      content: textToSend || (sentAttachments.length > 0 ? 'Please inspect and analyze the attached document / image.' : ''),
      attachments: sentAttachments.length > 0 ? sentAttachments : undefined,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputPrompt('');
    setAttachments([]);
    setIsLoading(true);

    setTimeout(() => {
      const el = document.getElementById(`message-${userMessage.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    try {
      const apiMessages = newMessages
        .filter((m) => m.id !== 'fima-welcome')
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        }));

      const modelToSend = shouldSearch ? 'gemini-3.5-flash' : selectedModel;

      const response = await api.sendAIChat({
        messages: apiMessages.length > 0 ? apiMessages : [{
          role: 'user',
          content: textToSend,
          attachments: sentAttachments,
        }],
        model: modelToSend,
        enableSearch: shouldSearch,
        profileContext: buildProfileContext(),
        profileId: activeProfile?.id,
      });

      if (response.quota) {
        setQuota(response.quota);
      }

      const modelMessage: Message = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'model',
        content: response.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: response.modelUsed || modelToSend,
        groundingSources: response.groundingSources,
        searchQueries: response.searchQueries,
      };

      setMessages((prev) => [...prev, modelMessage]);
    } catch (err: any) {
      console.error('Chat error:', err);
      const isRateLimit = err.status === 429 || err.message?.includes('429') || err.message?.toLowerCase().includes('rate limit') || err.message?.toLowerCase().includes('quota');
      const isOfflineError = (typeof navigator !== 'undefined' && !navigator.onLine) ||
        err?.message?.toLowerCase().includes('fetch') ||
        err?.message?.toLowerCase().includes('network') ||
        err?.message?.toLowerCase().includes('offline');

      if (err.quota) {
        setQuota(err.quota);
      } else if (activeProfile?.id) {
        api.getAIQuota(activeProfile.id).then(setQuota).catch(() => {});
      }

      const errorMessage: Message = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'model',
        content: isOfflineError
          ? `📡 **Internet Required for Fima AI**\n\nFima AI requires an active internet connection to communicate with the intelligence engine and evaluate financial queries. Please check your internet connection and try again once online.\n\nAll your core ledgers, balances, offline transactions, and reports remain fully accessible offline.`
          : isRateLimit
          ? `⏳ **Profile Limit Reached (40 messages in 8 hours)**\n\nYour profile has reached the allocated 40 advisory messages. To ensure uninterrupted service, the limit will automatically reset 4 hours later.`
          : `I ran into an issue retrieving that: ${
              err.message || 'There was a temporary service error.'
            }\n\nPlease try again or switch to another model tier.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: selectedModel,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  };

  const startEditPrompt = (msg: Message) => {
    setEditingId(msg.id);
    setEditText(msg.content);
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editText.trim();
    if (!trimmed || isLoading) return;

    const targetIdx = messages.findIndex((m) => m.id === id);
    if (targetIdx === -1) return;

    const existingMsg = messages[targetIdx];
    const updatedUserMessage: Message = {
      ...existingMsg,
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const truncated = [...messages.slice(0, targetIdx), updatedUserMessage];
    setMessages(truncated);
    setEditingId(null);
    setEditText('');
    setIsLoading(true);

    setTimeout(() => {
      const el = document.getElementById(`message-${id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    try {
      const apiMessages = truncated
        .filter((m) => m.id !== 'fima-welcome')
        .slice(-20)
        .map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        }));

      const shouldSearch = enableSearch;
      const modelToSend = shouldSearch ? 'gemini-3.5-flash' : selectedModel;

      const response = await api.sendAIChat({
        messages:
          apiMessages.length > 0
            ? apiMessages
            : [
                {
                  role: 'user',
                  content: trimmed,
                  attachments: existingMsg.attachments,
                },
              ],
        model: modelToSend,
        enableSearch: shouldSearch,
        profileContext: buildProfileContext(),
        profileId: activeProfile?.id,
      });

      if (response.quota) {
        setQuota(response.quota);
      }

      const modelMessage: Message = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'model',
        content: response.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: response.modelUsed || modelToSend,
        groundingSources: response.groundingSources,
        searchQueries: response.searchQueries,
      };

      setMessages((prev) => [...prev, modelMessage]);
    } catch (err: any) {
      console.error('Chat error on edited prompt:', err);
      const isRateLimit =
        err.status === 429 ||
        err.message?.includes('429') ||
        err.message?.toLowerCase().includes('rate limit') ||
        err.message?.toLowerCase().includes('quota');

      if (err.quota) {
        setQuota(err.quota);
      } else if (activeProfile?.id) {
        api.getAIQuota(activeProfile.id).then(setQuota).catch(() => {});
      }

      const errorMessage: Message = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'model',
        content: isRateLimit
          ? `⏳ **Profile Limit Reached (40 messages in 8 hours)**\n\nYour profile has reached the allocated 40 advisory messages. To ensure uninterrupted service, the limit will automatically reset 4 hours later.`
          : `I ran into an issue retrieving that: ${
              err.message || 'There was a temporary service error.'
            }\n\nPlease try again or switch to another model tier.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        modelUsed: selectedModel,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  };

  const handleResetConversation = () => {
    setShowResetConfirmModal(true);
  };

  const executeResetConversation = () => {
    const initial = getInitialGreeting(profileName, currency);
    setMessages([initial]);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
    setShowResetConfirmModal(false);
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleSpeak = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) return;

    if (speakingMessageId === id) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanSpeechText = text
      .replace(/\$\$[\s\S]*?\$\$/g, ' mathematical formula ')
      .replace(/\$([^\$]+?)\$/g, '$1')
      .replace(/[*#`_~>]/g, '')
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');

    const utterance = new SpeechSynthesisUtterance(cleanSpeechText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);

    setSpeakingMessageId(id);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="space-y-3 pb-6 animate-in fade-in duration-200">
      {/* Top Header: Model Selector & Actions */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-line pb-3">
        {/* Model Selector */}
        <div className="lg-seg self-start sm:self-auto" role="tablist" aria-label="AI model tier">
          <button
            type="button"
            role="tab"
            aria-selected={selectedModel === 'gemini-3.1-flash-lite'}
            onClick={() => setSelectedModel('gemini-3.1-flash-lite')}
            title="Fast calculations & quick answers (Default)"
          >
            Fast
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedModel === 'gemini-3.5-flash'}
            onClick={() => setSelectedModel('gemini-3.5-flash')}
            title="Balanced reasoning & search"
          >
            Balanced
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedModel === 'gemini-3.1-pro-preview'}
            onClick={() => setSelectedModel('gemini-3.1-pro-preview')}
            title="Deep strategic reasoning & complex financial math"
          >
            Deep
          </button>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar">
          {/* Search Grounding Toggle */}
          <button
            type="button"
            onClick={() => setEnableSearch(!enableSearch)}
            aria-pressed={enableSearch}
            className={`lg-btn lg-btn-quiet lg-btn-sm ${enableSearch ? 'border-accent text-accent bg-accent-soft' : ''}`}
            title="Ground answers with live Google Search data"
          >
            <Globe className={`w-3.5 h-3.5 ${enableSearch ? 'text-accent' : 'text-ink-3'}`} strokeWidth={1.75} />
            <span>Search</span>
          </button>

          {/* Ledger Scope Drawer Trigger */}
          <button
            type="button"
            onClick={() => setShowLedgerSidebar(true)}
            className="lg-btn lg-btn-quiet lg-btn-sm"
            title="Inspect active ledger figures & metrics"
          >
            <Wallet className="w-3.5 h-3.5 text-accent" />
            <span className="hidden md:inline font-mono-num num font-semibold whitespace-nowrap">
              {profileName} • {formatCurrency(netBalance, currency)}
            </span>
            <span className="md:hidden">Ledger</span>
          </button>

          {/* Voice Fima Launcher Button */}
          <button
            type="button"
            onClick={() => setIsLiveVoiceOpen(true)}
            className="lg-btn lg-btn-solid lg-btn-sm"
            title="Start borderless voice dialogue with Fima"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Voice</span>
          </button>

          {/* New Chat Session */}
          <button
            type="button"
            onClick={handleResetConversation}
            className="lg-iconbtn"
            title="Start new conversation thread"
            aria-label="Start new conversation thread"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Full-Width Advisor Window */}
      <div className="w-full lg-card p-0 h-[calc(100dvh-185px)] min-h-[520px] flex flex-col overflow-hidden relative">
        {/* Messages Stream */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto scrollbar-thin">
          <div className="max-w-4xl mx-auto w-full px-4 sm:px-8 py-6 space-y-6">
            {/* Hero Greeting (Rendered when fresh) */}
            {messages.length <= 1 && (
              <div className="pt-4 pb-6 text-center max-w-2xl mx-auto space-y-4 animate-in fade-in duration-300">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-accent-soft text-accent">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-ink">
                    Hello, {user?.name?.split(' ')[0] || profileName}
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-3 mt-1">
                    How can I assist with your finances or strategic planning today?
                  </p>
                </div>

                {/* Prompt Suggestions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 text-left">
                  {QUICK_PROMPTS.map((qp, idx) => {
                    const Icon = qp.icon;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (qp.enableSearch) setEnableSearch(true);
                          handleSendMessage(qp.prompt, qp.enableSearch);
                        }}
                        className="p-4 rounded-xl border border-line bg-sunken hover:border-line-strong transition-all group text-left"
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center space-x-2">
                            <div className="p-1.5 rounded-lg bg-accent-soft text-accent">
                              <Icon className="w-4 h-4" />
                            </div>
                            <span className="text-xs font-bold text-ink group-hover:underline">
                              {qp.title}
                            </span>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-ink-3 group-hover:text-ink transition-colors" />
                        </div>
                        <p className="text-xs text-ink-3 line-clamp-2 leading-relaxed">
                          {qp.prompt}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Conversation Messages */}
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isEditing = editingId === msg.id;

              if (isUser) {
                return (
                  <div
                    key={msg.id}
                    id={`message-${msg.id}`}
                    className="flex justify-end animate-in fade-in duration-150"
                  >
                    <div className="max-w-[85%] sm:max-w-[75%] space-y-1.5 flex flex-col items-end">
                      {isEditing ? (
                        <div className="w-full sm:w-[480px] max-w-full bg-surface border border-accent rounded-2xl p-4 shadow-lg space-y-3">
                          <div className="flex items-center justify-between text-xs text-ink-3">
                            <span className="font-semibold text-accent flex items-center space-x-1.5">
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit Prompt</span>
                            </span>
                            <span className="text-xs text-ink-3">Esc to cancel</span>
                          </div>
                          <textarea
                            ref={editInputRef}
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSaveEdit(msg.id);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingId(null);
                              }
                            }}
                            rows={3}
                            className="w-full lg-input text-xs resize-none"
                            placeholder="Edit your prompt..."
                          />
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="lg-btn lg-btn-quiet lg-btn-sm"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(msg.id)}
                              disabled={!editText.trim() || isLoading}
                              className="lg-btn lg-btn-solid lg-btn-sm"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Update &amp; Send</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="w-full rounded-2xl rounded-tr-xs bg-solid text-on-solid px-4 py-3 text-xs sm:text-sm leading-relaxed shadow-xs space-y-2">
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2 pb-1">
                                {msg.attachments.map((att, attIdx) => (
                                  <div
                                    key={attIdx}
                                    className="flex items-center space-x-2 px-2.5 py-1.5 rounded-lg bg-on-solid/15 text-inherit border border-on-solid/20"
                                  >
                                    {att.type.startsWith('image/') ? (
                                      <img
                                        src={att.data}
                                        alt={att.name}
                                        className="w-7 h-7 object-cover rounded"
                                      />
                                    ) : (
                                      <FileText className="w-4 h-4 shrink-0 text-on-solid" />
                                    )}
                                    <div className="flex flex-col min-w-0 max-w-[140px]">
                                      <span className="text-xs font-semibold truncate leading-tight">
                                        {att.name}
                                      </span>
                                      {att.size && (
                                        <span className="text-xs opacity-75 font-mono-num num">
                                          {(att.size / 1024).toFixed(0)} KB
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                            <div className="text-xs text-on-solid/70 text-right mt-1 font-mono-num num">
                              {msg.timestamp}
                            </div>
                          </div>

                          <div className="flex items-center space-x-1 pr-1">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="p-2 text-ink-3 hover:text-ink transition-colors rounded-lg"
                              title="Copy prompt"
                              aria-label="Copy prompt"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-pos" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => startEditPrompt(msg)}
                              className="p-2 text-ink-3 hover:text-accent transition-colors rounded-lg"
                              title="Edit prompt"
                              aria-label="Edit prompt"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  id={`message-${msg.id}`}
                  className="flex items-start space-x-3 sm:space-x-4 max-w-full animate-in fade-in duration-200"
                >
                  {/* Fima Sparkle Avatar */}
                  <div className="w-8 h-8 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0 mt-0.5 border border-line">
                    <Sparkles className="w-4 h-4" />
                  </div>

                  {/* Fima Content Presentation */}
                  <div className="flex-1 space-y-2 overflow-hidden">
                    <div className="flex items-center space-x-2 text-xs text-ink-3">
                      <span className="font-bold text-ink">Fima</span>
                      <span>•</span>
                      <span className="font-mono-num num">{msg.timestamp}</span>
                    </div>

                    <div className="text-xs sm:text-sm leading-relaxed text-ink space-y-2">
                      <FormattedMessage content={msg.content} className="text-xs sm:text-sm" />
                    </div>

                    {/* Search Queries */}
                    {msg.searchQueries && msg.searchQueries.length > 0 && (
                      <div className="pt-2 border-t border-line space-y-1.5">
                        <span className="t-eyebrow flex items-center space-x-1">
                          <Search className="w-3 h-3 text-accent" />
                          <span>Web Grounding Inquiries:</span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.searchQueries.map((q, idx) => (
                            <span
                              key={idx}
                              className="lg-tag lg-tag-accent"
                            >
                              "{q}"
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Grounded Sources */}
                    {msg.groundingSources && msg.groundingSources.length > 0 && (
                      <div className="pt-2 border-t border-line space-y-1.5">
                        <span className="t-eyebrow text-accent flex items-center space-x-1">
                          <Globe className="w-3 h-3" />
                          <span>Grounded Sources:</span>
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.groundingSources.map((src, idx) => (
                            <a
                              key={idx}
                              href={src.uri}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="flex items-center justify-between p-2.5 rounded-xl bg-sunken hover:bg-surface border border-line text-xs text-ink transition-colors truncate group"
                            >
                              <span className="truncate pr-2 font-medium group-hover:underline">
                                {src.title || src.uri}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0 text-ink-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action Row Under Response */}
                    <div className="flex items-center space-x-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleSpeak(msg.id, msg.content)}
                        className={`px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 transition-colors ${
                          speakingMessageId === msg.id
                            ? 'text-accent bg-accent-soft font-semibold'
                            : 'text-ink-3 hover:text-ink hover:bg-sunken'
                        }`}
                        title={speakingMessageId === msg.id ? 'Stop audio playback' : 'Read aloud'}
                      >
                        {speakingMessageId === msg.id ? (
                          <>
                            <VolumeX className="w-3.5 h-3.5 text-accent" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Listen</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.id, msg.content)}
                        className="px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-ink hover:bg-sunken flex items-center space-x-1.5 transition-colors"
                        title="Copy answer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-pos" strokeWidth={1.75} />
                            <span className="text-pos font-semibold">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {msg.id !== 'fima-welcome' && (
                        <HeartLikeButton
                          liked={Boolean(likedMessageIds[msg.id])}
                          onToggle={() => toggleLikeMessage(msg.id)}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Thinking / Loading State */}
            {isLoading && (
              <div className="flex items-start space-x-3 sm:space-x-4 animate-in fade-in duration-200">
                <div className="w-8 h-8 rounded-full bg-accent-soft text-accent flex items-center justify-center shrink-0 mt-0.5 border border-line">
                  <Sparkles className="w-4 h-4 animate-spin" />
                </div>
                <div className="space-y-1.5 py-1">
                  <div className="flex items-center space-x-2 text-xs text-ink-3">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-accent" />
                    <span>
                      {enableSearch
                        ? 'Searching live data & analyzing context...'
                        : 'Thinking and analyzing...'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Bar */}
        <div className="max-w-4xl mx-auto w-full px-4 sm:px-8 pb-4">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,application/pdf,text/plain,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              if (e.target) e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              if (e.dataTransfer.files) {
                handleFiles(e.dataTransfer.files);
              }
            }}
            className={`rounded-2xl bg-sunken border shadow-xs transition-all p-3 space-y-2 ${
              isDraggingFile
                ? 'border-accent ring-1 ring-accent'
                : 'border-line focus-within:border-ink/40'
            }`}
          >
            {/* Inline Composer Notice */}
            {composerNotice && (
              <div className="p-2.5 rounded-xl bg-warn-soft border border-line text-warn text-xs flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{composerNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setComposerNotice(null)}
                  className="p-1 text-warn hover:opacity-75"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Quota limit warning banner */}
            {quota && quota.remainingMessages <= 0 && (
              <div className="p-2.5 rounded-xl bg-warn-soft border border-line text-warn text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>
                  <strong>Profile Limit Reached:</strong> 40 messages limit reached. Automatically resets 4 hours later.
                </span>
              </div>
            )}

            {/* Attachments Chips Preview */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 p-1.5 bg-surface rounded-xl border border-line">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center space-x-2 pl-2 pr-1.5 py-1 rounded-lg bg-sunken border border-line text-xs"
                  >
                    {att.type.startsWith('image/') ? (
                      <img
                        src={att.data}
                        alt={att.name}
                        className="w-6 h-6 object-cover rounded"
                      />
                    ) : (
                      <FileText className="w-4 h-4 text-accent shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0 max-w-[130px]">
                      <span className="truncate text-xs font-semibold text-ink">
                        {att.name}
                      </span>
                      <span className="text-xs text-ink-3 font-mono-num num">
                        {att.size ? `${(att.size / 1024).toFixed(0)} KB` : 'File'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeAttachment(idx)}
                      className="p-1 rounded text-ink-3 hover:text-neg"
                      title="Remove attachment"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <span className="text-xs text-ink-3 self-center px-1 font-mono-num num">
                  {attachments.length}/2 attached
                </span>
              </div>
            )}

            {/* Offline Guard Banner */}
            {!isOnline && (
              <div className="mb-2 p-2.5 rounded-lg bg-sunken border border-line flex items-center gap-2.5 text-xs text-ink-2">
                <WifiOff className="w-4 h-4 text-warn shrink-0" />
                <span>
                  <strong className="text-ink font-medium">Internet Required for Fima AI</strong> — Please connect to the internet to consult Fima. Past conversations and offline financial ledgers remain available.
                </span>
              </div>
            )}

            {/* Input Textarea */}
            <textarea
              ref={textareaRef}
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              disabled={!isOnline || (quota !== null && quota.remainingMessages <= 0)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              rows={2}
              placeholder={
                !isOnline
                  ? 'Fima AI requires an active internet connection. Offline ledgers, transactions, and reports remain active.'
                  : quota && quota.remainingMessages <= 0
                  ? 'Profile quota reached. Please wait for the window to reset...'
                  : attachments.length > 0
                  ? 'Add your question or instructions for attached files...'
                  : 'Ask Fima: budget analysis, debt strategy, savings planning, or economic questions...'
              }
              className="w-full bg-transparent text-xs sm:text-sm text-ink placeholder:text-ink-3 resize-none outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed leading-relaxed px-1"
            />

            {/* Controls Bar Inside Capsule */}
            <div className="flex items-center justify-between pt-1 border-t border-line">
              <div className="flex items-center space-x-2 text-xs text-ink-3">
                {enableSearch && (
                  <span className="lg-tag lg-tag-accent">
                    <Globe className="w-3 h-3 mr-1 inline" />
                    Search On
                  </span>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!isOnline || attachments.length >= 2 || isLoading || (quota !== null && quota.remainingMessages <= 0)}
                  className="lg-iconbtn disabled:opacity-30"
                  title="Attach documents or pictures (Max 2)"
                  aria-label="Attach documents or pictures"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsLiveVoiceOpen(true)}
                  disabled={!isOnline}
                  className="lg-iconbtn disabled:opacity-30"
                  title={!isOnline ? "Fima Voice requires an active internet connection" : "Speak with Fima in voice mode"}
                  aria-label="Speak with Fima in voice mode"
                >
                  <Mic className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!isOnline || (!inputPrompt.trim() && attachments.length === 0) || isLoading || (quota !== null && quota.remainingMessages <= 0)}
                  className="lg-btn lg-btn-solid lg-btn-sm disabled:opacity-40"
                  title={!isOnline ? "Internet connection required" : "Send prompt"}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs text-ink-3 px-2 pt-1.5">
            <span>Max 2 attachments (PDF, images, docs, CSV)</span>
            <span className="text-right truncate">Fima is an AI financial assistant. Verify financial decisions.</span>
          </div>
        </div>
      </div>

      {/* Slide-Over Drawer: Active Ledger Scope */}
      {showLedgerSidebar && (
        <div className="fixed inset-0 z-50 flex justify-end animate-in fade-in duration-200">
          <div
            onClick={() => setShowLedgerSidebar(false)}
            className="absolute inset-0 bg-ink/50 backdrop-blur-xs transition-opacity"
          />

          <aside className="relative z-10 w-full max-w-md bg-surface h-full shadow-2xl p-6 overflow-y-auto space-y-5 animate-in slide-in-from-right duration-200 border-l border-line">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 rounded-lg bg-accent-soft text-accent">
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm text-ink">
                    Live Ledger Scope
                  </h3>
                  <span className="text-xs text-ink-3">
                    {profileName} ({currency})
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLedgerSidebar(false)}
                className="lg-iconbtn"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Financial Metrics */}
            <div className="space-y-2.5 text-xs font-mono-num num bg-sunken p-4 rounded-xl border border-line">
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Net Balance:</span>
                <span className={`font-bold text-sm whitespace-nowrap ${netBalance >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {currency} {netBalance.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Month Income:</span>
                <span className="font-semibold text-pos whitespace-nowrap">
                  +{currency} {monthIncome.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Month Expenses:</span>
                <span className="font-semibold text-neg whitespace-nowrap">
                  -{currency} {monthExpense.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Savings Rate:</span>
                <span className="font-semibold text-ink whitespace-nowrap">
                  {savingsRate}%
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Savings Vaults:</span>
                <span className="font-semibold text-ink whitespace-nowrap">
                  {goals.length} goals ({currency} {totalSavedInGoals.toLocaleString()})
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-ink-3 font-normal">Debts Balance:</span>
                <span className="font-semibold text-neg whitespace-nowrap">
                  {currency} {totalIOwe.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Quick Inquiries */}
            <div className="space-y-3">
              <span className="t-eyebrow block">
                Suggested Financial Audits
              </span>
              <div className="space-y-2">
                {QUICK_PROMPTS.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setShowLedgerSidebar(false);
                      if (qp.enableSearch) setEnableSearch(true);
                      handleSendMessage(qp.prompt, qp.enableSearch);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-line bg-sunken hover:border-line-strong transition-all group"
                  >
                    <div className="text-xs font-bold text-ink group-hover:underline">
                      {qp.title}
                    </div>
                    <p className="text-xs text-ink-3 line-clamp-2 mt-0.5">
                      {qp.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Voice Mode Callout */}
            <div className="p-4 rounded-xl bg-accent-soft border border-line space-y-2">
              <div className="flex items-center space-x-2 text-ink font-bold text-xs">
                <Mic className="w-4 h-4 text-accent" />
                <span>Switch to Voice Fima</span>
              </div>
              <p className="text-xs text-ink-3 leading-relaxed">
                Connect hands-free with an immersive full-screen voice dialogue.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowLedgerSidebar(false);
                  setIsLiveVoiceOpen(true);
                }}
                className="w-full lg-btn lg-btn-solid lg-btn-sm"
              >
                Launch Voice Session
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Reset Conversation Confirmation Modal */}
      {showResetConfirmModal && (
        <div
          className="lg-scrim"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowResetConfirmModal(false)}
        >
          <div className="lg-sheet p-5 sm:p-6 space-y-4 max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="lg-sheet-grip" />
            <div className="flex items-start space-x-3">
              <div className="p-2.5 rounded-xl bg-accent-soft text-accent border border-line shrink-0">
                <RotateCcw className="w-5 h-5" strokeWidth={1.8} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-ink">
                  Start a fresh conversation?
                </h3>
                <p className="text-xs text-ink-3 leading-relaxed">
                  Clears the current thread with Fima so you can begin a fresh financial inquiry for {profileName}.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="lg-btn lg-btn-quiet lg-btn-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeResetConversation}
                className="lg-btn lg-btn-solid lg-btn-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
                <span>Start Fresh</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Voice Modal */}
      <LiveVoiceModal
        isOpen={isLiveVoiceOpen}
        onClose={() => setIsLiveVoiceOpen(false)}
      />
    </div>
  );
};
