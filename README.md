# Cloud GPT

Streaming AI chat workspace powered by Gemini on the server side (`server.ts`).

## Running Locally or After Export

Requirements: **Node.js 22+** (or use `npx tsx server.ts --prod` on Node 18/20)

```bash
npm install
npm run build
npm start
```

For development mode:

```bash
npm run dev
```

The server listens on `http://localhost:3000` (or `process.env.PORT` if set).

> **Note:** Cloud GPT requires the Node.js server (`server.ts`) to run. Opening `dist/index.html` directly without starting the server will prevent AI responses from loading.

## Adding Single or Multiple API Keys (Up to 100 Slots)

All keys stay strictly on the server—never in the browser. You can paste 1 key or up to **100 keys** (including duplicate keys in exact order). When a key hits a quota, rate limit, auth error, or overload, Cloud GPT cools that slot down for 60 seconds and automatically moves to the next slot.

### Option 1: Edit `keys.txt` (ready right out of the box)
1. Open **`keys.txt`** in the project root (there are 30 labeled slots waiting).
2. Paste one Gemini API key per line (remove the `#` at the start of any slot you fill, or just paste each key on its own blank line).
3. Save the file. Cloud GPT detects changes automatically on the next message—no restart needed.

Quotes (`"..."`), commas, and `KEY=value` lines are also handled automatically, and `keys.txt` is in `.gitignore` so your keys won't be committed to Git.

### Option 2: `.env` or hosting environment variables
- **Single key:** `GEMINI_API_KEY="YOUR_KEY"`
- **Multiple keys (comma-, semicolon-, or newline-separated):** `GEMINI_API_KEYS="KEY_1,KEY_2,KEY_3"`
- **Numbered secrets (`1` to `100`):** `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`, ...
