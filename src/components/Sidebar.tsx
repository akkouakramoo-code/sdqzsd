import { useState, useMemo } from 'react';
import {
  Check,
  Moon,
  PanelLeftClose,
  Pencil,
  Search,
  SlidersHorizontal,
  SquarePen,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types';
import { CloudLogo } from './CloudLogo';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  isOpen: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
  onClearAll: () => void;
  onOpenInstructions: () => void;
  hasCustomInstructions: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

interface GroupedChats {
  label: string;
  items: Conversation[];
}

function groupConversations(conversations: Conversation[]): GroupedChats[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOf7Days = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const conv of conversations) {
    const t = conv.updatedAt || conv.createdAt;
    if (t >= startOfToday) today.push(conv);
    else if (t >= startOfYesterday) yesterday.push(conv);
    else if (t >= startOf7Days) week.push(conv);
    else older.push(conv);
  }

  const groups: GroupedChats[] = [];
  if (today.length) groups.push({ label: 'Today', items: today });
  if (yesterday.length) groups.push({ label: 'Yesterday', items: yesterday });
  if (week.length) groups.push({ label: 'Previous 7 days', items: week });
  if (older.length) groups.push({ label: 'Older', items: older });
  return groups;
}

export function Sidebar({
  conversations,
  activeId,
  isOpen,
  onCloseMobile,
  onCollapseDesktop,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onClearAll,
  onOpenInstructions,
  hasCustomInstructions,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, searchQuery]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const commitRename = () => {
    if (editingId) {
      const trimmed = editTitle.trim();
      if (trimmed) onRenameChat(editingId, trimmed);
    }
    setEditingId(null);
    setEditTitle('');
  };

  const content = (
    <aside className="flex flex-col h-full w-[268px] bg-[#F3F5F8] dark:bg-[#101621] border-r border-slate-200/80 dark:border-slate-800/80 select-none">
      {/* Brand row */}
      <div className="flex items-center justify-between gap-2 px-3.5 h-14 shrink-0">
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-2.5 text-left rounded-lg py-1 px-1 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer min-w-0"
        >
          <CloudLogo variant="tile" className="w-7 h-7" />
          <span className="font-display text-[17px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Cloud GPT
          </span>
        </button>

        <div className="flex items-center">
          <button
            type="button"
            onClick={onCollapseDesktop}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>

      {/* New chat + search */}
      <div className="px-3 pb-2 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-[#172030] border border-slate-200/90 dark:border-slate-700/70 text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <SquarePen className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            New chat
          </span>
          <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 hidden sm:inline">
            ⌘K
          </span>
        </button>

        {conversations.length > 0 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats…"
              aria-label="Search chats"
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-slate-200/55 dark:bg-slate-800/60 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* History list */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4">
        {groups.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {searchQuery ? 'No matching conversations.' : 'Your conversations appear here.'}
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label}>
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeId;
                  const isEditing = conv.id === editingId;

                  return (
                    <div
                      key={conv.id}
                      className={`group relative flex items-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-1 w-full px-2 py-1">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              else if (e.key === 'Escape') setEditingId(null);
                            }}
                            onBlur={commitRename}
                            className="flex-1 min-w-0 bg-white dark:bg-[#0B0F17] border border-blue-600 rounded px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={commitRename}
                            className="p-1 text-blue-700 dark:text-blue-400 cursor-pointer"
                            aria-label="Save title"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectChat(conv.id);
                              onCloseMobile();
                            }}
                            onDoubleClick={() => startRename(conv)}
                            className="flex-1 min-w-0 text-left px-2.5 py-2 text-[13px] font-medium truncate cursor-pointer"
                            title={conv.title}
                          >
                            {conv.title}
                          </button>

                          <div
                            className={`flex items-center gap-0.5 pr-1 shrink-0 transition-opacity ${
                              isActive
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => startRename(conv)}
                              className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-300/50 dark:hover:bg-slate-700/60 cursor-pointer"
                              aria-label="Rename chat"
                              title="Rename"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteChat(conv.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-300/50 dark:hover:bg-slate-700/60 cursor-pointer"
                              aria-label="Delete chat"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom utilities */}
      <div className="p-2.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-0.5 shrink-0">
        <button
          type="button"
          onClick={onOpenInstructions}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
            <SlidersHorizontal className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            Instructions
          </span>
          {hasCustomInstructions && (
            <span className="text-[11px] font-normal text-blue-700 dark:text-blue-400">
              Active
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            )}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </span>
        </button>

        {conversations.length > 0 && (
          confirmClear ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60">
              <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                Clear all?
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="px-2 py-1 text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear history</span>
            </button>
          )
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop rail */}
      <div className={`hidden lg:block shrink-0 h-full ${isOpen ? 'w-[268px]' : 'w-0 overflow-hidden'} transition-[width] duration-200 ease-out`}>
        {isOpen && content}
      </div>

      {/* Mobile drawer */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
}
