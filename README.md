# Saathi — web

A private, minimal, bring-your-own-key AI chat client for the browser. Add your
own provider API keys and Saathi talks to those endpoints directly — no server,
no account, no relay. Conversations and keys stay strictly in your browser.

---

## Design & Architecture

- **Modern centered workspace** — a calm, layered UI with crisp hairline
  borders, soft depth, refined controls, and a subtle ambient canvas. Dynamic
  brand colors are derived live from the selected accent seed in both light and
  dark themes.
- **Big desktop (Instagram / Facebook style)** — the app uses the full vertical
  height and 75% of the horizontal width, centered with ~12.5% open canvas on
  each side, so the navigation rail and contextual sidebar stay close to the
  content and within comfortable mouse reach.
- **Desktop** — 76px icon rail with active accent indicators, collapsible 262px
  contextual panel (`⌘\` / `Ctrl+\`), and a spacious fluid content area.
- **Tablet** — sidebar folds away cleanly; rail remains primary navigation.
- **Phone** — rail becomes a clean bottom navigation bar with safe-area insets.
- **Self-hosted typography** — Inter, Newsreader, and JetBrains Mono (`.woff2`),
  zero external CDN calls, plus consistent control alignment across all 14 Indic
  scripts.

---

## Features

**Providers & Models (BYOK)**
- OpenAI, Anthropic, Google Gemini, DeepSeek, Groq, OpenRouter, Qwen/DashScope,
  Ollama, and Custom endpoints with one-click preset pills
- Live URL validation, mixed-content HTTPS→HTTP detection, and Ollama CORS tip
- **Test connection** with live round-trip latency (ms) and diagnostic feedback
- **Fetch models** automatically when an API key is entered or changed (plus manual refresh, search filter, custom model ID entry, and per-model removal)
- Inline **model switcher popover** directly from the topbar chip

**Chat & Productivity**
- Adaptive streaming over SSE/NDJSON (instant first-token paint, `requestAnimationFrame`
  batching on long replies) with smart auto-scroll and floating **Jump to latest** button
- Collapsible **Reasoning / Thinking** accordions (DeepSeek `reasoning_content`,
  Anthropic `thinking_delta`, Gemini thought parts)
- Rich Markdown: headings, emphasis, lists, task checkboxes, blockquotes,
  horizontally scrollable tables, safe auto-links, and fenced code blocks with
  dependency-free post-render syntax highlighting and exact raw **Copy**
- Attachments: click, **drag-and-drop**, or **paste** images and text/code files;
  size badges, image lightbox zoom, and vision-model hint
- Per-chat **Settings** dialog (system prompt override, temperature, max tokens)
- **Command palette** (`⌘K` / `Ctrl+K`) for instant navigation across actions,
  conversations, message text, and models
- Branch-preserving conversation tree (`‹ n / m ›` on edited or regenerated turns)
- Full-text search (titles + message contents with snippets), **Pin chat**,
  **Duplicate**, **Rename**, **Share**, and **Export Markdown**
- Unsent **draft persistence** across conversation and view switches

**Error Control & Resilience**
- Structured inline **error recovery cards** (instead of dead typing indicators)
  for `401` auth, `403` permission, `404` model/endpoint, `429` rate limit, `413`
  context length, `408` timeout, `5xx` server errors, CORS/network refusals,
  mixed content, and safety blocks — with actionable hints, expandable technical
  details, **Retry**, and **Open provider settings**
- Clean stopped-mid-stream and max-token-truncated notices
- Request TTFB timeout handling (45s chat stream, 25s model fetch/test) and
  non-streaming error resolution (no permanently stuck spinners)
- Offline detection banner, `localStorage` quota/blocked error reporting,
  corrupt JSON boot guard, and global runtime error boundary

**Data, Appearance & Language**
- Theme (System / Light / Dark), 8 accent swatches, text size (13–21px),
  optional display name, global system prompt
- English plus 13 Indian languages
- Export selected chats as **JSON** (schema 1) or **Markdown** (`.md`)
- **Import JSON** backup with strict schema validation and ID deduplication
- Live **storage usage meter** on Data & storage

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘K` / `Ctrl+K` | Open quick search & command palette |
| `⌘\` / `Ctrl+\` | Toggle sidebar panel |
| `⌘⇧O` / `Ctrl+Shift+O` | Start a new chat |
| `Enter` / `Shift+Enter` | Send message / New line |
| `Esc` | Close active lightbox, palette, dialog, or popover |

---

## SEO and search

The site is set up to be indexed and to show a proper preview when shared:

| Piece | Where | What it does |
| --- | --- | --- |
| Title + meta description | `index.html` | The snippet Google shows |
| Canonical URL | `index.html` | Points at `https://saathi.onslate.in/` |
| Open Graph + Twitter card | `index.html` | Link previews (image: `og-image.png`, 1200x630) |
| JSON-LD | `index.html` | `WebSite` + `SoftwareApplication` + author, via schema.org |
| `robots.txt` | site root | Allows crawling and points at the sitemap |
| `sitemap.xml` | site root | The single canonical URL |
| `favicon.svg` / `apple-touch-icon.png` | site root | Crawlable icons (Google needs a real URL, not a data URI) |
| `<noscript>` block | `index.html` | A readable description for clients that do not run JavaScript |

The app renders in JavaScript, so the `<noscript>` block is what a crawler that
does not execute JS sees; Google renders the app itself. The document title is
also set by the app (`js/app.js`) so it stays descriptive when no chat is open.

### Verify in Google Search Console

1. The URL-prefix property `https://saathi.onslate.in/` is already added to the
   account, and its verification meta tag is embedded in `index.html`.
2. Deploy the site, then open the property in Search Console and click **Verify**
   (the HTML-tag method is already satisfied by the page).
3. **Sitemaps** -> submit `sitemap.xml`.
4. Use **URL inspection** -> Request indexing for the home page.


---

## Build freshness

Slate serves the page with `cache-control: public, max-age=31536000`, so a
browser can keep an old copy of `index.html` for a long time. The `?v=` query on
the CSS and JS only helps once the HTML carrying them is fresh — which is why a
phone can still show an old build after a deploy.

`js/update.js` closes that gap:

- `index.html` carries `<meta name="build" content="…">`, and `version.json` at
  the site root holds the same id.
- On load, and whenever the page becomes visible again, the script fetches
  `version.json?t=<now>` with `cache: 'no-store'`.
- If the ids differ it reloads once with `?v=<new build>`, which bypasses the
  cached HTML and pulls the current build.
- It never interrupts a streaming reply, and never reloads twice for the same
  build in a session.

**To ship a build**, bump the id in four places — they must match:

```
version.json                    "build": "2026.12.25.1426"
index.html                      <meta name="build" content="2026.12.25.1426" />
index.html                      every ?v=2026.12.25.1426 on the asset tags
js/app.js                       var BUILD = 'build 2026.12.25.1426';
```

The id is also shown in the app under **Settings → Data & storage**, so you can
confirm which build a device is running.

A device that cached the page *before* this mechanism existed has to load a fresh
copy once — a normal refresh, or opening the URL with `?v=<build>` — after which
every deploy is picked up automatically.

Separately, in Catalyst: **Slate → deployment → Configuration → General Settings →
Cache → Disable** stops the CDN serving old HTML to new visitors. The in-app check
covers browsers that already cached the page.

## Run it

A static site — no build step, no dependencies.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Serve over `http://localhost` or `https://` rather than `file://`.

---

## Tests

Six Node suites (245 checks total):

```bash
npm install jsdom          # once, outside the repo if preferred
node tests/test_logic.js   # request building, SSE parsing, Markdown, i18n (39)
node tests/test_tree.js    # conversation branching (14)
node tests/test_ui.js      # shell, routing, chat, streaming, branching, prefs (77)
node tests/test_attach.js  # attach -> read -> send payload -> render (18)
node tests/test_export.js  # paging, select-all, JSON payload, data page (30)
node tests/test_pro.js     # validation, error recovery, features, i18n parity (67)
```

Made by Suryanarayan Panda.
