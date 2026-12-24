import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Code2,
  FileText,
  Globe,
  Menu,
  PanelLeftOpen,
  Scale,
  SquarePen,
} from 'lucide-react';
import type {
  Attachment,
  ChatMessage,
  ChatSettings,
  Conversation,
  ThinkingMode,
} from './types';
import {
  loadConversations,
  loadSettings,
  loadTheme,
  saveConversations,
  saveSettings,
  saveTheme,
} from './lib/storage';
import { streamChatCompletion } from './lib/api';
import { CloudLogo } from './components/CloudLogo';
import { Sidebar } from './components/Sidebar';
import { ChatComposer } from './components/ChatComposer';
import { MessageItem } from './components/MessageItem';
import { InstructionsModal } from './components/InstructionsModal';

interface StarterPrompt {
  title: string;
  subtitle: string;
  prompt: string;
  icon: typeof Code2;
  webSearch?: boolean;
  thinkingMode?: ThinkingMode;
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    title: 'Write clean code',
    subtitle: 'Build a reusable React hook with TypeScript',
    prompt: 'Write a clean, reusable TypeScript React hook called useDebounce with an example search input.',
    icon: Code2,
  },
  {
    title: 'Summarize a topic',
    subtitle: 'Clear breakdown of complex ideas',
    prompt: 'Explain how modern browser caching works (Cache-Control, ETags, and stale-while-revalidate) in plain language with a concise table.',
    icon: FileText,
  },
  {
    title: 'Search the web',
    subtitle: 'Latest news and verified sources',
    prompt: 'What are the most notable renewable energy milestones announced recently? Include citations.',
    icon: Globe,
    webSearch: true,
  },
  {
    title: 'Compare options',
    subtitle: 'Structured pros, cons, and trade-offs',
    prompt: 'Compare PostgreSQL, SQLite, and Firestore for a new web app. Give clear guidance on when to pick each.',
    icon: Scale,
    thinkingMode: 'deep',
  },
];

const THINKING_MODES: Array<{ id: ThinkingMode; label: string; title: string }> = [
  { id: 'fast', label: 'Fast', title: 'Lowest latency responses' },
  { id: 'balanced', label: 'Balanced', title: 'Balanced reasoning and speed' },
  { id: 'deep', label: 'Deep', title: 'Deeper step-by-step reasoning' },
];

function deriveTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length > 48 ? `${cleaned.slice(0, 48).trim()}…` : cleaned;
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [settings, setSettings] = useState<ChatSettings>(() => loadSettings());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [instructionsOpen, setInstructionsOpen] = useState(false);

  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [streamingConvId, setStreamingConvId] = useState<string | null>(null);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;
  const isStreaming = Boolean(streamingConvId && streamingConvId === activeId);

  // Sync theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  // Persist conversations (avoid writing on every streaming token by debouncing during stream)
  useEffect(() => {
    if (streamingMsgId) {
      const t = window.setTimeout(() => saveConversations(conversations), 500);
      return () => window.clearTimeout(t);
    }
    saveConversations(conversations);
  }, [conversations, streamingMsgId]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const scrollToBottom = useCallback((instant = false) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: instant ? 'auto' : 'smooth',
    });
  }, []);

  useEffect(() => {
    if (stickToBottomRef.current) {
      scrollToBottom(true);
    }
  }, [activeConversation?.messages.length, activeConversation?.messages[activeConversation.messages.length - 1]?.content, scrollToBottom]);

  // Handle mobile resize cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreamingConvId(null);
    setStreamingMsgId(null);
  }, []);

  const handleNewChat = useCallback(() => {
    if (streamingConvId) {
      abortRef.current?.abort();
      abortRef.current = null;
      setStreamingConvId(null);
      setStreamingMsgId(null);
    }
    setActiveId(null);
    setDraft('');
    setAttachments([]);
    stickToBottomRef.current = true;
    window.setTimeout(() => composerInputRef.current?.focus(), 40);
  }, [streamingConvId]);

  const runCompletion = useCallback(
    async (
      convId: string,
      historyForApi: ChatMessage[],
      assistantMsgId: string,
      runSettings: ChatSettings,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStreamingConvId(convId);
      setStreamingMsgId(assistantMsgId);
      stickToBottomRef.current = true;

      await streamChatCompletion(
        {
          messages: historyForApi,
          thinkingMode: runSettings.thinkingMode,
          webSearch: runSettings.webSearch,
          systemInstruction: runSettings.systemInstruction,
          signal: controller.signal,
        },
        {
          onDelta: (text) => {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, content: m.content + text } : m,
                  ),
                };
              }),
            );
          },
          onThought: (thoughtText) => {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId
                      ? { ...m, thoughtSummary: (m.thoughtSummary ?? '') + thoughtText }
                      : m,
                  ),
                };
              }),
            );
          },
          onSource: (source) => {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: c.messages.map((m) => {
                    if (m.id !== assistantMsgId) return m;
                    const existing = m.sources ?? [];
                    if (existing.some((s) => s.url === source.url)) return m;
                    return { ...m, sources: [...existing, source] };
                  }),
                };
              }),
            );
          },
          onError: (message) => {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, error: message } : m,
                  ),
                };
              }),
            );
            setStreamingConvId(null);
            setStreamingMsgId(null);
            abortRef.current = null;
          },
          onDone: () => {
            setStreamingConvId(null);
            setStreamingMsgId(null);
            abortRef.current = null;
          },
        },
      );
    },
    [],
  );

  const sendMessage = useCallback(
    (overrideText?: string, overrideSettings?: Partial<ChatSettings>) => {
      const text = (overrideText ?? draft).trim();
      const outgoingAttachments = overrideText !== undefined ? [] : attachments;
      if ((!text && outgoingAttachments.length === 0) || streamingConvId) return;

      const mergedSettings: ChatSettings = {
        ...settings,
        ...(overrideSettings ?? {}),
      };
      if (overrideSettings) {
        setSettings(mergedSettings);
      }

      const now = Date.now();
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: text || (outgoingAttachments.length > 0 ? 'Analyze the attached file(s).' : ''),
        createdAt: now,
        attachments: outgoingAttachments.length > 0 ? outgoingAttachments : undefined,
      };
      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        thinkingMode: mergedSettings.thinkingMode,
        usedWebSearch: mergedSettings.webSearch,
      };

      setDraft('');
      setAttachments([]);

      if (activeConversation) {
        const nextHistory = [...activeConversation.messages, userMsg];
        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === activeConversation.id
                ? {
                    ...c,
                    updatedAt: now,
                    messages: [...c.messages, userMsg, assistantMsg],
                  }
                : c,
            )
            .sort((a, b) => b.updatedAt - a.updatedAt),
        );
        void runCompletion(activeConversation.id, nextHistory, assistantMsg.id, mergedSettings);
      } else {
        const newConv: Conversation = {
          id: crypto.randomUUID(),
          title: deriveTitle(userMsg.content),
          createdAt: now,
          updatedAt: now,
          messages: [userMsg, assistantMsg],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(newConv.id);
        void runCompletion(newConv.id, [userMsg], assistantMsg.id, mergedSettings);
      }
    },
    [draft, attachments, streamingConvId, settings, activeConversation, runCompletion],
  );

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || streamingConvId) return;
    const msgs = activeConversation.messages;
    if (msgs.length === 0) return;

    const lastAssistantIdx = msgs[msgs.length - 1].role === 'assistant' ? msgs.length - 1 : -1;
    const historyForApi = lastAssistantIdx >= 0 ? msgs.slice(0, lastAssistantIdx) : msgs;
    if (historyForApi.length === 0) return;

    const freshAssistant: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      thinkingMode: settings.thinkingMode,
      usedWebSearch: settings.webSearch,
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              updatedAt: Date.now(),
              messages: [...historyForApi, freshAssistant],
            }
          : c,
      ),
    );

    void runCompletion(activeConversation.id, historyForApi, freshAssistant.id, settings);
  }, [activeConversation, streamingConvId, settings, runCompletion]);

  const handleEditUserMessage = useCallback(
    (messageId: string, newContent: string) => {
      if (!activeConversation || streamingConvId) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx < 0) return;

      const editedUser: ChatMessage = {
        ...activeConversation.messages[idx],
        content: newContent,
      };
      const prior = activeConversation.messages.slice(0, idx);
      const nextHistory = [...prior, editedUser];
      const freshAssistant: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        thinkingMode: settings.thinkingMode,
        usedWebSearch: settings.webSearch,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                title: idx === 0 ? deriveTitle(newContent) : c.title,
                updatedAt: Date.now(),
                messages: [...nextHistory, freshAssistant],
              }
            : c,
        ),
      );

      void runCompletion(activeConversation.id, nextHistory, freshAssistant.id, settings);
    },
    [activeConversation, streamingConvId, settings, runCompletion],
  );

  const handleSelectChat = (id: string) => {
    setActiveId(id);
    stickToBottomRef.current = true;
    window.setTimeout(() => scrollToBottom(true), 20);
  };

  const handleRenameChat = (id: string, title: string) => {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
  };

  const handleDeleteChat = (id: string) => {
    if (streamingConvId === id) {
      handleStop();
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const handleClearAll = () => {
    handleStop();
    setConversations([]);
    setActiveId(null);
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  };

  const lastAssistantId = (() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id;
      }
    }
    return null;
  })();

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#FBFBFD] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onCollapseDesktop={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onClearAll={handleClearAll}
        onOpenInstructions={() => setInstructionsOpen(true)}
        hasCustomInstructions={settings.systemInstruction.trim().length > 0}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Main workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-4 px-3 sm:px-5 h-14 border-b border-slate-200/70 dark:border-slate-800/70 shrink-0 bg-[#FBFBFD]/90 dark:bg-[#0B0F17]/90 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {!sidebarOpen && (
              <div className="hidden lg:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
                <span className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 mr-1">
                  Cloud GPT
                </span>
              </div>
            )}

            {activeConversation && (
              <h1 className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate max-w-[180px] sm:max-w-[340px] md:max-w-[460px]">
                {activeConversation.title}
              </h1>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Thinking level segmented control */}
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/60 dark:bg-slate-800/70"
              role="group"
              aria-label="Reasoning depth"
            >
              {THINKING_MODES.map((mode) => {
                const active = settings.thinkingMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, thinkingMode: mode.id }))}
                    title={mode.title}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1A2436] text-slate-900 dark:text-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                    aria-pressed={active}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            {activeConversation && (
              <button
                type="button"
                onClick={handleNewChat}
                className="sm:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                aria-label="New chat"
              >
                <SquarePen className="w-4.5 h-4.5" />
              </button>
            )}
          </div>
        </header>

        {/* Main viewport */}
        {!activeConversation ? (
          <main className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-4 sm:px-6 py-8">
            <div className="w-full max-w-[740px] flex flex-col items-center">
              <CloudLogo variant="tile" className="w-12 h-12 mb-5 rounded-2xl" />
              <h1
                className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 text-center mb-2"
                style={{ textWrap: 'balance' }}
              >
                What can I help you with?
              </h1>
              <p className="text-sm sm:text-[15px] text-slate-500 dark:text-slate-400 text-center mb-8 max-w-md">
                Ask a question, draft writing, analyze files, or search the live web with Cloud GPT.
              </p>

              <div className="w-full mb-6">
                <ChatComposer
                  value={draft}
                  onChange={setDraft}
                  attachments={attachments}
                  onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
                  onRemoveAttachment={(id) =>
                    setAttachments((prev) => prev.filter((a) => a.id !== id))
                  }
                  webSearch={settings.webSearch}
                  onToggleWebSearch={() =>
                    setSettings((s) => ({ ...s, webSearch: !s.webSearch }))
                  }
                  isStreaming={false}
                  onSend={() => sendMessage()}
                  onStop={handleStop}
                  centered
                  inputRef={composerInputRef}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() =>
                        sendMessage(item.prompt, {
                          ...(item.webSearch ? { webSearch: true } : {}),
                          ...(item.thinkingMode ? { thinkingMode: item.thinkingMode } : {}),
                        })
                      }
                      className="group flex items-start gap-3 text-left p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/70 dark:bg-[#111722]/70 hover:bg-white dark:hover:bg-[#151D2C] hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
                    >
                      <span className="mt-0.5 inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors shrink-0">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </main>
        ) : (
          <>
            <main
              ref={scrollContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-8"
            >
              <div className="mx-auto max-w-[768px] space-y-7">
                {activeConversation.messages.map((msg) => (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    isStreaming={streamingMsgId === msg.id}
                    isLastAssistant={msg.id === lastAssistantId}
                    onRegenerate={handleRegenerate}
                    onEditUserMessage={handleEditUserMessage}
                  />
                ))}
              </div>
            </main>

            {/* Anchored composer */}
            <div className="shrink-0 px-4 sm:px-6 pb-3 pt-2 bg-gradient-to-t from-[#FBFBFD] via-[#FBFBFD] to-[#FBFBFD]/0 dark:from-[#0B0F17] dark:via-[#0B0F17] dark:to-[#0B0F17]/0">
              <div className="mx-auto max-w-[768px]">
                <ChatComposer
                  value={draft}
                  onChange={setDraft}
                  attachments={attachments}
                  onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
                  onRemoveAttachment={(id) =>
                    setAttachments((prev) => prev.filter((a) => a.id !== id))
                  }
                  webSearch={settings.webSearch}
                  onToggleWebSearch={() =>
                    setSettings((s) => ({ ...s, webSearch: !s.webSearch }))
                  }
                  isStreaming={isStreaming}
                  onSend={() => sendMessage()}
                  onStop={handleStop}
                  placeholder="Reply to Cloud GPT…"
                  inputRef={composerInputRef}
                />
                <p className="mt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
                  Cloud GPT can make mistakes. Verify important information.
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      <InstructionsModal
        isOpen={instructionsOpen}
        value={settings.systemInstruction}
        onClose={() => setInstructionsOpen(false)}
        onSave={(value) => setSettings((s) => ({ ...s, systemInstruction: value }))}
      />
    </div>
  );
}
