# ReadFlow

**Read · Listen · Follow.** Paste an article, your notes or any Markdown. ReadFlow reads it aloud in your browser and highlights every word as it is spoken, so your eyes and ears stay together.

## Features

- **Plain text or Markdown.** The format is detected automatically, or you can choose it. Markdown is shown formatted: headings, lists, quotes, tables, code, links, images, task lists and footnotes. It is read naturally, so symbols like `#`, `*` and `|` are not spoken.
- **Click any word** to continue reading from there, even while it is reading.
- **Follow along.** The spoken word is marked, its sentence is tinted and a pointer in the margin shows the line. The page scrolls with the voice. If you scroll away, a *Now reading* card shows the live sentence; tap it to jump back.
- **Player controls:** Play, Pause, Resume and Stop, previous and next sentence, a progress bar you can click to jump, and speed from 0.5× to 2×.
- **Voice picker.** It lists the English voices on your device, with a Female/Male filter and a preview.
- **Comfortable reading:** light, dark or automatic theme, a serif or sans-serif font, and adjustable text size.
- **Remembers your place.** Your text, settings and reading position are kept on this device.
- **Desktop and phone.** The screen stays awake while ReadFlow reads, where the browser allows it.

Everything runs in the browser. There is no server, account or tracking. Your text never leaves your device; it is stored only in the browser's local storage.

## Run it locally

You need Node.js 20.9 or newer. Node 22 is recommended, and `.nvmrc` selects it.

```bash
nvm use        # switches to Node 22 from .nvmrc
npm install
npm run dev    # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Static production build in `out/` |
| `npm run preview` | Serves `out/` on port 4173, on your network too |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript type check |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Builds, then runs browser tests (Playwright) at desktop and phone sizes |
| `npm run check` | Lint, type check and unit tests together |

**About the tests:**

- The browser tests use the Google Chrome installed on your computer (`channel: "chrome"` in `playwright.config.ts`). Without Chrome, run `npx playwright install chromium` and remove the two `channel` settings.
- Headless browsers have no voices, so the tests use a predictable fake speech engine ([test/fake-speech.ts](test/fake-speech.ts)). Check real voices by hand.
- To capture design screenshots (light and dark, desktop and phone) into `test-results/screens/`, run `npm run build` and then `SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts`.

## Deploy on Netlify

ReadFlow is a static site: `output: "export"` in [next.config.ts](next.config.ts) makes `next build` write plain files to `out/`. All the Netlify settings are in [netlify.toml](netlify.toml).

1. Push the project to a GitHub repository.
2. In Netlify, open **Add new project → Import an existing project**. Some dashboards label this *Import a Git repository*.
3. Choose **GitHub**, then choose the repository.
4. Leave the build settings as they are. Netlify reads them from `netlify.toml`: build command `npm run build`, publish directory `out`, Node 22.
5. Click **Deploy**.

After that, every push to your main branch deploys again.

`NETLIFY_NEXT_PLUGIN_SKIP` in `netlify.toml` stops Netlify from adding its Next.js server runtime, which a static site doesn't need. If you add server features later (API routes or server actions), remove that line. Also remove `output: "export"` from `next.config.ts`.

## Try it on your phone

```bash
npm run build
npm run preview
```

Open `http://<your-computer's-IP>:4173` on a phone that is on the same Wi-Fi. When `serve` runs in a terminal, it prints this address as *Network*.

On a plain `http` address, browsers turn off two extras that need HTTPS: the **Paste** button and keeping the screen awake. Everything else works. Your Netlify site uses HTTPS, so it has both.

## How to use it

1. Paste your text, or click **Sample**.
2. Press **Listen**, or Ctrl/⌘ + Enter. **Read** opens the text without starting.
3. Click any word to continue from there.
4. Change the speed and the voice from the player.

Reader shortcuts:

| Key | Action |
| --- | --- |
| Space or K | Play / pause |
| Esc | Stop |
| ← / → | Previous / next sentence |
| − / + | Slower / faster |

## Voices and browsers

- **The voices come from your device and browser**, so the list changes from one device to another. Edge offers many natural-sounding online voices. Chrome adds its online "Google" voices. Safari and iPhone use the system voices; you can download better ones in the system settings. Android uses the phone's text-to-speech voices. ReadFlow cannot guarantee a particular voice.
- **Only English voices are listed.** The Female/Male filter guesses from the voice name. It is turned off when the device has no voice of that kind.
- **Exact or estimated word timing.** Some voices don't report which word they are on, including Chrome's Google voices and most Android voices. For those, ReadFlow estimates the word from timing. It learns how fast each voice speaks at each speed (voices rarely speed up exactly as asked) and how much silence surrounds each sentence. It also remembers this between visits. The first sentence after switching a voice to a speed it hasn't been used at can drift a little; from the next sentence on, the highlight keeps pace. The voice panel shows *Word timing: exact* or *estimated*.
- **Text is spoken one sentence at a time.** This avoids Chrome cutting off long speech, and lets a click on any word start reading straight away.
- **Phones can stop speaking** when the screen locks or the browser goes into the background. Press Play to continue.

## How it works

- [src/lib/document/](src/lib/document) turns the input into a document model:
  - Markdown is parsed with `mdast-util-from-markdown` and GitHub-flavored Markdown (GFM).
  - The model holds blocks to display, plus one ordered list of words with their positions.
  - Every word is shown as a `<span data-w="index">`, and pasted HTML is never inserted into the page.
- [src/lib/speech/](src/lib/speech) is the read-aloud engine, built on the Web Speech API:
  - It speaks one sentence-sized chunk at a time.
  - It maps the voice's word events, or a timing estimate, to word indexes.
  - Seeking, pausing, and changing speed or voice all restart from a word index. This also works around browser quirks, such as Android's broken `pause()`.
- [src/lib/reader/highlight-controller.ts](src/lib/reader/highlight-controller.ts) updates the page directly, without re-rendering React:
  - It marks the current word and tints its sentence, using the CSS Custom Highlight API where the browser has it.
  - It moves the margin pointer and scrolls only when the word leaves a comfortable zone.
  - When you scroll, it hands over to the *Now reading* card.

```
src/
  app/              layout, page, global styles, icon
  components/       editor, reader, player, settings and UI parts
  hooks/            stores, theme, keyboard shortcuts, wake lock
  lib/document/     input → document model (Markdown and plain text)
  lib/speech/       read-aloud engine, chunking, timing, voices
  lib/reader/       word highlighting and follow-scrolling
  lib/stores/       settings, session and position saved in localStorage
test/               fake speechSynthesis for the tests
e2e/                Playwright browser tests
```

Unit tests sit next to the code they test (`*.test.ts`).

## Not included yet

- Importing PDFs or web pages
- Cloud voices
- Accounts and sync
- An installable offline app
