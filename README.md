# Cloud GPT

Streaming AI chat workspace powered by Gemini on the server side (`server.ts`).

## Running Locally or After Export

Requirements: **Node.js 22+**

```bash
npm install
npm run build
npm start
```

For local development with Vite middleware:

```bash
npm run dev
```

The server listens on `http://localhost:3000` (or `process.env.PORT` if set).

## Configuring API Keys (Single or Multi-Key Rotation)

Cloud GPT keeps all API keys strictly on the server—never in the browser bundle. You can supply a single key or up to **100 rotating key slots** (including duplicates in exact order). When a key hits a quota, rate limit, auth error, or overload, the server cools that slot down for 60 seconds and automatically advances to the next slot.

Pick any of these options:

### Option 1: `keys.txt` file (easiest after exporting)
1. Copy `keys.txt.example` to `keys.txt`.
2. Paste one Gemini API key per line (up to 100 lines, duplicates allowed; `#` comments ignored).
3. Save the file. Cloud GPT reloads `keys.txt` automatically on the next message—no restart needed.

### Option 2: `.env` or hosting environment variables
Create a `.env` file from `.env.example` (or configure secrets in your host):

- **Single key:**
  ```env
  GEMINI_API_KEY="YOUR_KEY"
  ```
- **Multiple keys in one variable (comma-, semicolon-, or newline-separated):**
  ```env
  GEMINI_API_KEYS="KEY_1,KEY_2,KEY_3"
  ```
- **Numbered secrets (`1` through `100`):**
  ```env
  GEMINI_API_KEY_1="KEY_1"
  GEMINI_API_KEY_2="KEY_2"
  GEMINI_API_KEY_3="KEY_3"
  ```

Both `keys.txt` and `.env` are gitignored so your real keys are never committed.
