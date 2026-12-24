import type { ChatSettings, Conversation } from '../types';

const CONVERSATIONS_KEY = 'cloud-gpt-conversations-v1';
const SETTINGS_KEY = 'cloud-gpt-settings-v1';
const THEME_KEY = 'cloud-gpt-theme';

export const DEFAULT_SETTINGS: ChatSettings = {
  thinkingMode: 'balanced',
  webSearch: false,
  systemInstruction: '',
};

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is Conversation => c && typeof c.id === 'string' && Array.isArray(c.messages))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    // Strip oversized attachment base64 blobs only if storage quota hits
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch {
    try {
      const compact = conversations.map((conv) => ({
        ...conv,
        messages: conv.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({
            ...a,
            data: a.kind === 'image' && a.data.length > 200_000 ? '' : a.data,
          })),
        })),
      }));
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(compact));
    } catch {
      // Storage full; keep in-memory state working smoothly
    }
  }
}

export function loadSettings(): ChatSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      thinkingMode:
        parsed.thinkingMode === 'fast' || parsed.thinkingMode === 'deep'
          ? parsed.thinkingMode
          : 'balanced',
      webSearch: Boolean(parsed.webSearch),
      systemInstruction: typeof parsed.systemInstruction === 'string' ? parsed.systemInstruction : '',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: ChatSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage write errors
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}
