# Saathi — web

A bring-your-own-key AI chat client for the browser. You add your own provider
API keys and Saathi talks to those endpoints directly — there is no server, no
account and no relay. Conversations are stored only in your browser.

This is the web build of the [Saathi Android app](https://github.com/pandasuryanarayan),
redesigned around a **calm minimal** visual language and a new navigation model.

---

## The redesign

The previous web build reused the phone app's layout: a slide-out drawer and
full-screen panels stacking over the chat. This version replaces that with a
desktop shell and a phone shell built from the same markup:

- **Desktop** — a 64px icon rail (Chat · Chats · Models · Settings), a 296px
  contextual panel that swaps content by section, and a content area. Settings
  and Export are places you navigate to, not dialogs you dismiss.
- **Phone** — the rail becomes a bottom tab bar, the panel folds into full-page
  lists, and detail screens push with a back arrow.
- **Tablet** — the panel folds away; the rail stays as the navigation.

Visually: bone-white ground, 1px hairlines instead of cards, no shadows or
gradients, and a single teal accent used only where it means something — the
active row, the send button, the selected swatch. Inter carries the interface;
Newsreader appears once, in the first-run greeting. Assistant replies are plain
prose with a small sparkle marker rather than a bubble, so the thread reads as a
page rather than a chat log.

---

## Features

**Providers (bring your own key)**
- OpenAI, Anthropic, Google Gemini, DeepSeek, Groq, OpenRouter, Qwen/DashScope,
  Ollama and a custom endpoint with a selectable protocol
- Per-provider API key, base URL and model list
- *Fetch models* pulls the live list from the endpoint
- Providers are grouped by Connected / Needs a key, with a status dot

**Chat**
- Streaming responses over SSE, parsed incrementally
- Markdown: headings, emphasis, lists, tables, quotes, links, and fenced code
  with a language bar and a Copy button
- Attachments: images go as vision input in each provider's own format; text and
  code files are inlined. A hint warns when the chosen model isn't a vision model
- Send, stop mid-stream, copy, edit, regenerate
- The model that produced each reply is shown on the message

**Tree-structured conversations**
- Editing or regenerating adds a sibling branch instead of discarding the old one
- Navigate alternatives with `‹ n / m ›` on any message
- Every branch is preserved; the conversation row shows a version count

**Appearance and language**
- Theme (System / Light / Dark), eight accent colours, text size 13–21px
- English plus 13 Indian languages, with the interface in that script

**Export and data**
- Export chats as a single JSON file, with a paged checkbox picker
- Data & storage shows what is held locally, and clears it on request

---

## Run it

A static site — no build step, no dependencies.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Open it over `http://localhost` or `https://`, not by double-clicking the file:
a `file://` page has an opaque origin, which breaks clipboard access and some
providers' CORS checks. To host it, upload the folder to any static host
(GitHub Pages, Netlify, Cloudflare Pages, S3, nginx).

---

## Providers and CORS

The browser calls the provider directly, so the provider has to allow it.
Support varies and can change; at the time of writing:

- **Works from the browser:** OpenRouter, OpenAI, Groq, Google Gemini, DeepSeek,
  Anthropic, and any OpenAI-compatible endpoint that sends
  `Access-Control-Allow-Origin` (including many self-hosted gateways).
- **Anthropic** refuses browser calls unless the request carries
  `anthropic-dangerous-direct-browser-access: true`. The bridge adds it
  automatically for `api.anthropic.com`.
- **Ollama on your own machine** needs the origin allowed
  (`OLLAMA_ORIGINS=* ollama serve`) and an `http://localhost` origin — serving
  Saathi over `https` makes the browser block the plain-`http` call as mixed
  content.

If a provider refuses you will see *"Could not reach this endpoint from the
browser…"*. That is a CORS or network refusal, not a bad key. Some providers send
CORS headers on success but not on errors, which makes a bad key look like a
network failure.

**Your key lives in your browser.** It is kept in `localStorage` and sent only to
the endpoint you configured — but anyone with access to the device, or to a
hosted copy of this origin, can read it. Use keys with a spend limit, and don't
deploy a shared public copy with your key in it.

---

## Storage

Everything is in this browser's `localStorage` under the `saathi:` prefix
(`saathi:settings`, `saathi:conversations`). Clearing site data deletes your chats
and keys — export first if you want a copy. Conversations are stored as the same
branch-preserving node tree the Android app uses, so editing or regenerating
never destroys an alternative.

---

## Project structure

```
index.html          shell: rail, panel, top bar, view, tabs
css/style.css       tokens, components, responsive rules, dark theme
js/app.js           state, routing, rendering, streaming, providers, export
js/providers.js     provider catalogue, request builders, SSE parsers
js/tree.js          conversation-tree logic (branching)
js/markdown.js      dependency-free Markdown renderer
js/web-bridge.js    browser replacement for the Android native bridge
js/i18n.js          string store + English base strings
js/i18n-data.js     the 13 Indian-language tables
js/icons.js         inline SVG icon set
fonts/              Inter, Newsreader and JetBrains Mono (woff2, self-hosted)
tests/              five Node suites (see below)
```

**How it fits together.** `js/web-bridge.js` stands in for the Android layer the
original app relied on, using browser APIs:

| Android (native) | Web |
| --- | --- |
| `Bridge.readStore` / `writeStore` (app-private files) | `localStorage`, namespaced `saathi:` |
| `Bridge.systemLocale` | `navigator.language` |
| `Bridge.copyText` | `navigator.clipboard`, with a legacy fallback |
| `Bridge.shareText` | Web Share API; an exported JSON document downloads as `.json` |
| `HttpEngine` (HttpURLConnection + line-by-line SSE) | `fetch()` with a streaming body reader |
| `MainActivity.onBackPressed` | browser Back button + `Esc` |

Chat requests are built in `providers.js` and handed to the bridge, which streams
the raw response back one line at a time. Provider-specific SSE framing is decoded
in `providers.js`, so every provider detail stays in one file.

Fonts are self-hosted woff2 files rather than a CDN, so the app works offline and
makes no third-party requests. Indic scripts fall back to the system font stack.

---

## Tests

Five Node suites, using jsdom:

```bash
npm install jsdom          # once, outside the repo if you prefer
node tests/test_logic.js   # request building, SSE parsing, Markdown, i18n (39)
node tests/test_tree.js    # conversation branching (14)
node tests/test_ui.js      # shell, routing, chat, streaming, branching, prefs (65)
node tests/test_attach.js  # attach → read → send payload → render (18)
node tests/test_export.js  # paging, select-all, JSON payload, data page (30)
```

166 checks in total.

---

## Notes

- The build stamp is on **Settings → Data & storage**. Asset URLs carry the same
  version (`?v=…`) so a cached copy is never served after an update — bump both
  together.
- Strings added in the redesign are English in `js/i18n.js`; the 13 Indian
  language tables cover the original string set, and any key missing from a table
  falls back to English. Translations for the new labels are welcome.
- The Android app remains the reference for the data model; this build keeps the
  same conversation tree and export schema.

Made by Suryanarayan Panda.
