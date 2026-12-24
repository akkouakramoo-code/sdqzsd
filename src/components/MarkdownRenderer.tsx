import React, { useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js/lib/common';
import { Check, Copy } from 'lucide-react';

/**
 * Parses highlight.js HTML span output into safe React nodes without dangerouslySetInnerHTML.
 */
function renderHighlightedCode(code: string, language?: string): React.ReactNode {
  let highlighted: string;
  try {
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(code, { language, ignoreIllegals: true }).value;
    } else {
      highlighted = hljs.highlightAuto(code).value;
    }
  } catch {
    return code;
  }

  const nodes: React.ReactNode[] = [];
  const stack: Array<{ className: string; children: React.ReactNode[] }> = [];
  const tokenRegex = /<span class="([^"]+)">|<\/span>|([^<]+)/g;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  const decodeEntities = (str: string) =>
    str
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');

  const pushNode = (node: React.ReactNode) => {
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      nodes.push(node);
    }
  };

  while ((match = tokenRegex.exec(highlighted)) !== null) {
    if (match[1]) {
      // Only allow hljs-* class names
      const safeClass = match[1]
        .split(/\s+/)
        .filter((cls) => cls.startsWith('hljs-') || cls === 'hljs')
        .join(' ');
      stack.push({ className: safeClass, children: [] });
    } else if (match[0] === '</span>') {
      const top = stack.pop();
      if (top) {
        pushNode(
          <span key={keyCounter++} className={top.className}>
            {top.children}
          </span>,
        );
      }
    } else if (match[2]) {
      pushNode(decodeEntities(match[2]));
    }
  }

  while (stack.length > 0) {
    const top = stack.pop()!;
    pushNode(
      <span key={keyCounter++} className={top.className}>
        {top.children}
      </span>,
    );
  }

  return nodes;
}

interface CodeBlockProps {
  language?: string;
  code: string;
}

function CodeBlock({ language, code }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const highlighted = useMemo(() => renderHighlightedCode(code, language), [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const label = language || 'text';

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F6F8FA] dark:bg-[#0E1420]">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-[#131A27]">
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 select-none">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded px-1.5 py-0.5 cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-4">
        <pre className="m-0 font-mono text-[13px] leading-relaxed">
          <code className="hljs">{highlighted}</code>
        </pre>
      </div>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
}

export function MarkdownRenderer({ content, isStreaming = false }: MarkdownRendererProps) {
  return (
    <div className="chat-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const safeHref =
              href && /^(https?:\/\/|mailto:)/i.test(href) ? href : undefined;
            if (!safeHref) return <span>{children}</span>;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            );
          },
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');

            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={text} />;
            }

            return <code>{children}</code>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && <span className="streaming-caret" aria-hidden="true" />}
    </div>
  );
}
