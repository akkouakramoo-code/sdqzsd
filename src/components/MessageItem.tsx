import { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import type { ChatMessage } from '../types';
import { CloudLogo } from './CloudLogo';
import { MarkdownRenderer } from './MarkdownRenderer';
import { formatBytes } from '../lib/attachments';

interface MessageItemProps {
  message: ChatMessage;
  isStreaming: boolean;
  isLastAssistant: boolean;
  onRegenerate?: () => void;
  onEditUserMessage?: (messageId: string, newContent: string) => void;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function MessageItem({
  message,
  isStreaming,
  isLastAssistant,
  onRegenerate,
  onEditUserMessage,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [showThoughts, setShowThoughts] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (message.role === 'user') {
    const handleSaveEdit = () => {
      const trimmed = editDraft.trim();
      if (!trimmed) return;
      setIsEditing(false);
      onEditUserMessage?.(message.id, trimmed);
    };

    return (
      <div className="group flex flex-col items-end gap-1.5">
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2 max-w-[85%] sm:max-w-[75%]">
            {message.attachments.map((att) =>
              att.kind === 'image' && att.data ? (
                <div
                  key={att.id}
                  className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26]"
                >
                  <img
                    src={`data:${att.mimeType};base64,${att.data}`}
                    alt={att.name}
                    className="max-h-56 max-w-[260px] object-cover block"
                  />
                </div>
              ) : (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] px-3 py-2 text-xs"
                >
                  <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                    {att.name}
                  </span>
                  <span className="text-slate-400 tabular-nums shrink-0">
                    {formatBytes(att.size)}
                  </span>
                </div>
              ),
            )}
          </div>
        )}

        {isEditing ? (
          <div className="w-full max-w-[85%] sm:max-w-[78%] rounded-2xl border border-blue-600/50 bg-white dark:bg-[#131A26] p-3 shadow-xs">
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              rows={Math.min(8, Math.max(2, editDraft.split('\n').length))}
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSaveEdit();
                } else if (e.key === 'Escape') {
                  setEditDraft(message.content);
                  setIsEditing(false);
                }
              }}
            />
            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => {
                  setEditDraft(message.content);
                  setIsEditing(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer"
              >
                Send again
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="max-w-[86%] sm:max-w-[78%] rounded-2xl rounded-tr-md bg-[#EFF2F7] dark:bg-[#1A2333] px-4 py-2.5 text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
              {message.content}
            </div>
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 pr-0.5">
              <button
                type="button"
                onClick={handleCopy}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Copy message"
                title="Copy"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              {onEditUserMessage && !isStreaming && (
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(message.content);
                    setIsEditing(true);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Edit message"
                  title="Edit and resend"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // Assistant turn
  const hasContent = message.content.length > 0;
  const metaParts: string[] = [];
  if (message.thinkingMode === 'deep') metaParts.push('Deep');
  else if (message.thinkingMode === 'fast') metaParts.push('Fast');
  if (message.usedWebSearch) metaParts.push('Web search');

  return (
    <div className="group flex items-start gap-3.5 sm:gap-4">
      <div className="mt-0.5 shrink-0">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-700/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400 border border-blue-700/15 dark:border-blue-400/20">
          <CloudLogo className="w-4 h-4" />
        </span>
      </div>

      <div className="min-w-0 flex-1">
        {message.thoughtSummary && (
          <div className="mb-2.5">
            <button
              type="button"
              onClick={() => setShowThoughts((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors cursor-pointer"
            >
              {showThoughts ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Reasoning</span>
            </button>
            {showThoughts && (
              <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#111722] px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                {message.thoughtSummary}
              </div>
            )}
          </div>
        )}

        {message.error ? (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="min-w-0 flex-1">
                <p className="leading-relaxed">{message.error}</p>
                {onRegenerate && isLastAssistant && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-rose-950/50 text-rose-700 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : hasContent ? (
          <MarkdownRenderer content={message.content} isStreaming={isStreaming} />
        ) : isStreaming ? (
          <div className="flex items-center gap-2 py-1.5 text-sm text-slate-500 dark:text-slate-400">
            <span>Thinking</span>
            <span className="streaming-caret" aria-hidden="true" />
          </div>
        ) : null}

        {message.sources && message.sources.length > 0 && !isStreaming && (
          <div className="mt-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Sources
            </div>
            <div className="flex flex-col gap-1.5">
              {message.sources.slice(0, 6).map((src, idx) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs text-slate-700 hover:text-blue-700 dark:text-slate-300 dark:hover:text-blue-400 transition-colors min-w-0"
                >
                  <span className="font-mono text-slate-400 tabular-nums shrink-0">
                    {idx + 1}.
                  </span>
                  <span className="truncate font-medium">
                    {src.title || getHostname(src.url)}
                  </span>
                  <span className="text-slate-400 shrink-0 hidden sm:inline">
                    {getHostname(src.url)}
                  </span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {!isStreaming && !message.error && hasContent && (
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 p-1.5 -ml-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Copy response"
              title="Copy response"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            {onRegenerate && isLastAssistant && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center gap-1 p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Regenerate response"
                title="Regenerate"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            {metaParts.length > 0 && (
              <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity select-none">
                {metaParts.join(' · ')}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
