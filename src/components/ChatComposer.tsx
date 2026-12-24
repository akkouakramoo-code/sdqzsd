import React, { useRef, useEffect, useState } from 'react';
import {
  ArrowUp,
  FileText,
  Globe,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type { Attachment } from '../types';
import { formatBytes, processFileList } from '../lib/attachments';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: Attachment[];
  onAddAttachments: (files: Attachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  webSearch: boolean;
  onToggleWebSearch: () => void;
  isStreaming: boolean;
  onSend: () => void;
  onStop: () => void;
  placeholder?: string;
  centered?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function ChatComposer({
  value,
  onChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  webSearch,
  onToggleWebSearch,
  isStreaming,
  onSend,
  onStop,
  placeholder = 'Message Cloud GPT…',
  centered = false,
  inputRef,
}: ChatComposerProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = inputRef ?? internalRef;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = centered ? 200 : 180;
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  }, [value, centered, textareaRef]);

  const handleFiles = async (files: FileList | File[]) => {
    setFileError(null);
    const { attachments: parsed, errors } = await processFileList(files);
    if (errors.length > 0) {
      setFileError(errors[0]);
      window.setTimeout(() => setFileError(null), 4500);
    }
    if (parsed.length > 0) {
      const remaining = Math.max(0, 5 - attachments.length);
      if (remaining === 0) {
        setFileError('You can attach up to 5 files per message.');
        return;
      }
      onAddAttachments(parsed.slice(0, remaining));
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      await handleFiles(files);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim().length > 0 || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const canSend = value.trim().length > 0 || attachments.length > 0;

  return (
    <div
      className="relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          await handleFiles(e.dataTransfer.files);
        }
      }}
    >
      <div
        className={`rounded-2xl border bg-white dark:bg-[#131A26] transition-all duration-150 ${
          isDragging
            ? 'border-blue-600 ring-2 ring-blue-600/20'
            : 'border-slate-200 dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.08)] dark:shadow-[0_2px_16px_-4px_rgba(0,0,0,0.45)] focus-within:border-slate-300 dark:focus-within:border-slate-700'
        }`}
      >
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3 pb-1">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="group relative flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0D131D] p-1.5 pr-2.5 max-w-[220px]"
              >
                {att.kind === 'image' && att.data ? (
                  <img
                    src={`data:${att.mimeType};base64,${att.data}`}
                    alt={att.name}
                    className="w-9 h-9 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <span className="w-9 h-9 rounded-lg bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-600 dark:text-slate-300">
                    <FileText className="w-4 h-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {att.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatBytes(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  className="ml-0.5 p-0.5 rounded-full text-slate-400 hover:text-slate-800 hover:bg-slate-200 dark:hover:text-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                  aria-label={`Remove ${att.name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          rows={centered ? 2 : 1}
          placeholder={placeholder}
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none max-h-[200px]"
          aria-label="Message input"
        />

        <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.c,.cpp,.css,.html,.xml,.yaml,.yml,.sql,.sh,.log"
              className="hidden"
              onChange={async (e) => {
                if (e.target.files?.length) {
                  await handleFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
              aria-label="Attach file"
              title="Attach image, PDF, or text file"
            >
              <Paperclip className="w-4 h-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>

            <button
              type="button"
              onClick={onToggleWebSearch}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                webSearch
                  ? 'bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/80 border border-transparent'
              }`}
              aria-pressed={webSearch}
              title="Ground answers with Google Search"
            >
              <Globe className="w-4 h-4" />
              <span>Search</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  canSend
                    ? 'bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed'
                }`}
                aria-label="Send message"
                title="Send message"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.2]" />
              </button>
            )}
          </div>
        </div>
      </div>

      {fileError && (
        <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 px-1" role="alert">
          {fileError}
        </p>
      )}
    </div>
  );
}
