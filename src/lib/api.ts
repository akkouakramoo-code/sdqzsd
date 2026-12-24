import type { ChatMessage, CitationSource, ThinkingMode } from '../types';

export interface StreamHandlers {
  onDelta: (text: string) => void;
  onThought?: (text: string) => void;
  onSource?: (source: CitationSource) => void;
  onDone?: () => void;
  onError: (message: string) => void;
}

export async function streamChatCompletion(
  params: {
    messages: ChatMessage[];
    thinkingMode: ThinkingMode;
    webSearch: boolean;
    systemInstruction: string;
    signal?: AbortSignal;
  },
  handlers: StreamHandlers,
): Promise<void> {
  const payload = {
    messages: params.messages
      .filter((m) => !m.error)
      .map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments
          ?.filter((a) => Boolean(a.data))
          .map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            data: a.data,
            kind: a.kind,
          })),
      })),
    thinkingMode: params.thinkingMode,
    webSearch: params.webSearch,
    systemInstruction: params.systemInstruction,
  };

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: params.signal,
  });

  if (!response.ok) {
    let errorMsg = `Request failed (${response.status}).`;
    try {
      const json = await response.json();
      if (typeof json?.error === 'string') errorMsg = json.error;
    } catch {
      // Fallback to status message
    }
    handlers.onError(errorMsg);
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    handlers.onError('Streaming response unavailable.');
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr) continue;

        let event: Record<string, unknown>;
        try {
          event = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (event.type === 'delta' && typeof event.text === 'string') {
          handlers.onDelta(event.text);
        } else if (event.type === 'thought' && typeof event.text === 'string') {
          handlers.onThought?.(event.text);
        } else if (event.type === 'source' && event.source && typeof event.source === 'object') {
          const src = event.source as CitationSource;
          if (typeof src.url === 'string') {
            handlers.onSource?.(src);
          }
        } else if (event.type === 'error' && typeof event.message === 'string') {
          finished = true;
          handlers.onError(event.message);
          return;
        } else if (event.type === 'done') {
          finished = true;
          handlers.onDone?.();
          return;
        }
      }
    }

    if (!finished) {
      handlers.onDone?.();
    }
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      handlers.onDone?.();
      return;
    }
    const msg = err instanceof Error ? err.message : 'Connection interrupted.';
    handlers.onError(msg);
  } finally {
    reader.releaseLock();
  }
}
