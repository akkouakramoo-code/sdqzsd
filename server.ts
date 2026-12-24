import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';
const MAX_MESSAGES = 60;
const MAX_TEXT_LENGTH = 40000;
const MAX_ATTACHMENTS_PER_MSG = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB decoded approximation

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
]);

const DEFAULT_SYSTEM_INSTRUCTION =
  'You are Cloud GPT, a sharp, helpful, and thoughtful AI assistant. Give clear, accurate, well-structured answers using Markdown when helpful. Keep formatting clean and concise without filler. When writing code, use fenced code blocks with the language specified.';

const MAX_KEY_SLOTS = 100;
const KEY_COOLDOWN_MS = 60_000;

interface KeySlot {
  index: number;
  key: string;
  cooldownUntil: number;
  client: GoogleGenAI;
}

function normalizeKeyEntry(rawLine: string): string {
  // Strip inline # comments
  let value = rawLine.replace(/#.*$/, '').trim();
  if (!value) return '';

  // Allow KEY=value lines (e.g. copied from .env)
  const eqMatch = /^[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.+)$/.exec(value);
  if (eqMatch) {
    value = eqMatch[1].trim();
  }

  // Strip surrounding single or double quotes
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }

  // Skip empty or obvious placeholder text
  const upper = value.toUpperCase();
  if (
    !value ||
    upper === 'MY_GEMINI_API_KEY' ||
    upper.startsWith('PASTE_KEY') ||
    upper.startsWith('YOUR_KEY') ||
    upper.startsWith('YOUR_API_KEY')
  ) {
    return '';
  }

  return value;
}

function resolveKeysFilePath(): string {
  const configured = process.env.GEMINI_KEYS_FILE || 'keys.txt';
  const nextToServer = path.resolve(__dirname, configured);
  if (fs.existsSync(nextToServer)) return nextToServer;
  const inCwd = path.resolve(process.cwd(), configured);
  if (fs.existsSync(inCwd)) return inCwd;
  return nextToServer;
}

function readKeysFromFile(filePath: string): string[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const results: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const withoutComment = line.replace(/#.*$/, '').trim();
      if (!withoutComment) continue;
      for (const part of withoutComment.split(/[,;]+/)) {
        const cleaned = normalizeKeyEntry(part);
        if (cleaned) results.push(cleaned);
      }
    }
    return results;
  } catch {
    return [];
  }
}

function getFileMtime(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : -1;
  } catch {
    return -1;
  }
}

function buildKeyPool(): KeySlot[] {
  const rawKeys: string[] = [];

  // 1. Optional local keys.txt (or GEMINI_KEYS_FILE) - preserves duplicates & exact order
  const filePath = resolveKeysFilePath();
  const fileKeys = readKeysFromFile(filePath);
  if (fileKeys.length > 0) {
    rawKeys.push(...fileKeys);
  }

  // 2. Comma, semicolon, or newline separated keys in GEMINI_API_KEYS
  const listEnv = process.env.GEMINI_API_KEYS;
  if (typeof listEnv === 'string' && listEnv.trim().length > 0) {
    const parts = listEnv
      .split(/[\r\n,;]+/)
      .map(normalizeKeyEntry)
      .filter((k) => k.length > 0);
    rawKeys.push(...parts);
  }

  // 3. Numbered secrets: GEMINI_API_KEY_1 ... GEMINI_API_KEY_100
  for (let i = 1; i <= MAX_KEY_SLOTS; i++) {
    const numbered = process.env[`GEMINI_API_KEY_${i}`];
    if (typeof numbered === 'string') {
      const cleaned = normalizeKeyEntry(numbered);
      if (cleaned) rawKeys.push(cleaned);
    }
  }

  // 4. Fallback to default GEMINI_API_KEY if no pool keys were configured
  if (rawKeys.length === 0 && typeof process.env.GEMINI_API_KEY === 'string') {
    const cleaned = normalizeKeyEntry(process.env.GEMINI_API_KEY);
    if (cleaned) rawKeys.push(cleaned);
  }

  return rawKeys.slice(0, MAX_KEY_SLOTS).map((key, index) => ({
    index,
    key,
    cooldownUntil: 0,
    client: new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    }),
  }));
}

let keyPool: KeySlot[] = buildKeyPool();
let lastKeysFilePath = resolveKeysFilePath();
let lastKeysFileMtime = getFileMtime(lastKeysFilePath);
let activeKeyIndex = 0;

function ensureFreshKeyPool(): void {
  const currentPath = resolveKeysFilePath();
  const mtime = getFileMtime(currentPath);
  if (currentPath !== lastKeysFilePath || mtime !== lastKeysFileMtime) {
    lastKeysFilePath = currentPath;
    lastKeysFileMtime = mtime;
    keyPool = buildKeyPool();
    activeKeyIndex = 0;
  }
}

function isFailoverError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    raw.includes('resource_exhausted') ||
    raw.includes('quota') ||
    raw.includes('rate limit') ||
    raw.includes('429') ||
    raw.includes('api_key_invalid') ||
    raw.includes('permission_denied') ||
    raw.includes('unauthenticated') ||
    raw.includes('401') ||
    raw.includes('403') ||
    raw.includes('overloaded') ||
    raw.includes('503')
  );
}

function getOrderedCandidateSlots(): KeySlot[] {
  ensureFreshKeyPool();
  if (keyPool.length === 0) return [];
  const now = Date.now();
  const ready: KeySlot[] = [];
  const cooling: KeySlot[] = [];

  for (let offset = 0; offset < keyPool.length; offset++) {
    const slot = keyPool[(activeKeyIndex + offset) % keyPool.length];
    if (slot.cooldownUntil <= now) {
      ready.push(slot);
    } else {
      cooling.push(slot);
    }
  }

  // Try non-cooled keys first in sequential order, then cooled keys as last resort
  return [...ready, ...cooling];
}

interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  data?: string;
  kind?: 'image' | 'document' | 'text';
}

interface IncomingMessage {
  role?: string;
  content?: string;
  attachments?: IncomingAttachment[];
}

type ThinkingLevel = 'minimal' | 'medium' | 'high';

function mapThinkingMode(mode: unknown): ThinkingLevel {
  if (mode === 'fast') return 'minimal';
  if (mode === 'deep') return 'high';
  return 'medium';
}

function buildInputSteps(messages: IncomingMessage[]) {
  const steps: Array<Record<string, unknown>> = [];

  for (const msg of messages) {
    if (!msg || (msg.role !== 'user' && msg.role !== 'assistant')) continue;

    const text = typeof msg.content === 'string' ? msg.content.slice(0, MAX_TEXT_LENGTH) : '';
    const contentBlocks: Array<Record<string, unknown>> = [];

    if (msg.role === 'user' && Array.isArray(msg.attachments)) {
      const safeAttachments = msg.attachments.slice(0, MAX_ATTACHMENTS_PER_MSG);
      for (const att of safeAttachments) {
        if (!att || typeof att.data !== 'string' || typeof att.mimeType !== 'string') continue;
        // Approximate decoded byte length from base64 length
        const approxBytes = Math.floor((att.data.length * 3) / 4);
        if (approxBytes > MAX_ATTACHMENT_BYTES) continue;

        if (ALLOWED_IMAGE_MIMES.has(att.mimeType)) {
          contentBlocks.push({
            type: 'image',
            mime_type: att.mimeType,
            data: att.data,
          });
        } else if (ALLOWED_DOC_MIMES.has(att.mimeType)) {
          contentBlocks.push({
            type: 'document',
            mime_type: att.mimeType,
            data: att.data,
          });
        } else if (att.kind === 'text' || att.mimeType.startsWith('text/')) {
          try {
            const decoded = Buffer.from(att.data, 'base64').toString('utf8').slice(0, 20000);
            const safeName = typeof att.name === 'string' ? att.name.slice(0, 120) : 'attachment.txt';
            contentBlocks.push({
              type: 'text',
              text: `[Attached file: ${safeName}]\n\`\`\`\n${decoded}\n\`\`\``,
            });
          } catch {
            // Skip unreadable attachment
          }
        }
      }
    }

    if (text.trim().length > 0 || contentBlocks.length === 0) {
      contentBlocks.push({ type: 'text', text: text || ' ' });
    }

    steps.push({
      type: msg.role === 'user' ? 'user_input' : 'model_output',
      content: contentBlocks,
    });
  }

  return steps;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('api key') ||
    lower.includes('unauthenticated') ||
    raw.includes('401') ||
    raw.includes('403')
  ) {
    return {
      status: 403,
      message:
        'Your Gemini API key could not be verified. Please check it in Settings > Secrets and try again.',
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('quota') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Rate limit or quota reached for your API key. Please wait a moment and try again, or check your billing settings in Settings > Secrets.',
    };
  }

  if (lower.includes('abort') || lower.includes('cancelled')) {
    return { status: 499, message: 'Response stopped.' };
  }

  return {
    status: 500,
    message: raw.length > 260 ? raw.slice(0, 260) + '…' : raw || 'Unable to generate a response.',
  };
}

function extractUrlCitationsFromAnnotations(
  annotations: unknown,
  seen: Set<string>,
  emit: (src: { url: string; title?: string }) => void,
) {
  if (!Array.isArray(annotations)) return;
  for (const ann of annotations) {
    if (
      ann &&
      typeof ann === 'object' &&
      (ann as { type?: string }).type === 'url_citation' &&
      typeof (ann as { url?: string }).url === 'string'
    ) {
      const url = (ann as { url: string }).url;
      if (!seen.has(url) && /^https?:\/\//i.test(url)) {
        seen.add(url);
        const title =
          typeof (ann as { title?: string }).title === 'string'
            ? (ann as { title: string }).title
            : undefined;
        emit({ url, title });
      }
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/chat', async (req, res) => {
    const candidates = getOrderedCandidateSlots();
    if (candidates.length === 0) {
      res.status(503).json({
        error:
          'No Gemini API key is configured yet. Please add GEMINI_API_KEY (or GEMINI_API_KEYS for multi-key rotation) in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      messages?: IncomingMessage[];
      thinkingMode?: unknown;
      webSearch?: unknown;
      systemInstruction?: unknown;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Please provide at least one message.' });
      return;
    }

    const trimmedMessages = body.messages.slice(-MAX_MESSAGES);
    const inputSteps = buildInputSteps(trimmedMessages);
    if (inputSteps.length === 0) {
      res.status(400).json({ error: 'No valid messages found in request.' });
      return;
    }

    const thinkingLevel = mapThinkingMode(body.thinkingMode);
    const useWebSearch = Boolean(body.webSearch);
    const customInstruction =
      typeof body.systemInstruction === 'string' ? body.systemInstruction.trim().slice(0, 4000) : '';
    const systemInstruction = customInstruction
      ? `${DEFAULT_SYSTEM_INSTRUCTION}\n\nAdditional user instructions:\n${customInstruction}`
      : DEFAULT_SYSTEM_INSTRUCTION;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    // Listen on res (not req) because Express finishes reading the POST body
    // and emits req 'close' before streaming begins in Node 18+/22.
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const seenSourceUrls = new Set<string>();
    const emitSource = (source: { url: string; title?: string }) => {
      writeEvent({ type: 'source', source });
    };

    let emittedAnyText = false;
    let lastError: unknown = null;

    try {
      for (const slot of candidates) {
        if (clientClosed) break;

        try {
          // Cast input to satisfy SDK union while matching Interactions API wire format
          const createParams: Parameters<typeof slot.client.interactions.create>[0] = {
            model: MODEL_NAME,
            input: inputSteps as unknown as Parameters<typeof slot.client.interactions.create>[0]['input'],
            system_instruction: systemInstruction,
            generation_config: {
              thinking_level: thinkingLevel,
            },
            ...(useWebSearch ? { tools: [{ type: 'google_search' }] } : {}),
            stream: true,
            store: false,
          };

          const stream = await slot.client.interactions.create(createParams);
          let streamFailedOver = false;

          for await (const event of stream as AsyncIterable<Record<string, unknown>>) {
            if (clientClosed) break;

            const eventType = event.event_type;

            if (eventType === 'step.delta') {
              const delta = event.delta as Record<string, unknown> | undefined;
              if (!delta) continue;

              if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
                emittedAnyText = true;
                writeEvent({ type: 'delta', text: delta.text });
              } else if (delta.type === 'thought_summary') {
                const content = delta.content as { type?: string; text?: string } | undefined;
                if (content?.type === 'text' && typeof content.text === 'string' && content.text.length > 0) {
                  writeEvent({ type: 'thought', text: content.text });
                }
              } else if (delta.type === 'text_annotation_delta') {
                extractUrlCitationsFromAnnotations(delta.annotations, seenSourceUrls, emitSource);
              }
            } else if (eventType === 'interaction.completed') {
              const interaction = event.interaction as { steps?: Array<Record<string, unknown>> } | undefined;
              if (Array.isArray(interaction?.steps)) {
                for (const step of interaction.steps) {
                  if (step.type === 'model_output' && Array.isArray(step.content)) {
                    for (const block of step.content as Array<Record<string, unknown>>) {
                      if (block.type === 'text') {
                        extractUrlCitationsFromAnnotations(block.annotations, seenSourceUrls, emitSource);
                      }
                    }
                  }
                }
              }
            } else if (eventType === 'error') {
              const errObj = event.error as { message?: string } | undefined;
              const streamErr = new Error(errObj?.message ?? 'Stream error');
              if (!emittedAnyText && isFailoverError(streamErr) && candidates.length > 1) {
                lastError = streamErr;
                slot.cooldownUntil = Date.now() + KEY_COOLDOWN_MS;
                activeKeyIndex = (slot.index + 1) % keyPool.length;
                console.warn(`Key slot ${slot.index + 1}/${keyPool.length} hit limit; moving to next slot.`);
                streamFailedOver = true;
                break;
              }
              throw streamErr;
            }
          }

          if (streamFailedOver) {
            continue;
          }

          // Mark this slot healthy and keep it as the active starting slot
          slot.cooldownUntil = 0;
          activeKeyIndex = slot.index;
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          if (!emittedAnyText && !clientClosed && isFailoverError(err) && candidates.length > 1) {
            slot.cooldownUntil = Date.now() + KEY_COOLDOWN_MS;
            activeKeyIndex = (slot.index + 1) % keyPool.length;
            console.warn(`Key slot ${slot.index + 1}/${keyPool.length} failed; trying next slot.`);
            continue;
          }
          break;
        }
      }

      if (lastError && !clientClosed) {
        const formatted = formatApiError(lastError);
        writeEvent({ type: 'error', message: formatted.message });
      } else if (!clientClosed) {
        writeEvent({ type: 'done' });
      }
    } catch (err) {
      const formatted = formatApiError(err);
      if (!clientClosed) {
        writeEvent({ type: 'error', message: formatted.message });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  const isProduction = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cloud GPT server running on http://localhost:${PORT} (${keyPool.length} API key slot${keyPool.length === 1 ? '' : 's'} loaded)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cloud GPT server:', err);
  process.exit(1);
});
