<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## ReadFlow project notes

ReadFlow is a frontend-only read-aloud app: paste text or Markdown, hear it with the Web Speech API, follow the highlighted word. It is a static export (`output: "export"`) deployed to Netlify from GitHub; there is no server code.

### Commands

- Node 22 (`.nvmrc`). On the original dev machine the system Node is too old: run `source ~/.nvm/nvm.sh; nvm use 22` first (use `;`, not `&&`: sourcing nvm.sh exits with status 3 in this folder).
- `npm run check`: ESLint (flat config; there is no `next lint` in Next 16), `tsc --noEmit` and the Vitest unit tests.
- `npm run test:e2e`: builds `out/`, serves it on port 4173 and runs Playwright on the system Chrome (`channel: "chrome"`) in a desktop project and a Pixel 7 project.
- `SCREENSHOTS=1 npx playwright test e2e/screenshots.spec.ts`: design screenshots into `test-results/screens/`. Run it after a build.

### Architecture

- `src/lib/document/`: pure functions that turn input into a `ReadDoc`:
  - `blocks`: what is rendered.
  - `segments`: the text units, in reading order.
  - `tokens`: every `\S+` run, with a global index.

  Markdown goes through mdast and GFM. Never render input with `dangerouslySetInnerHTML`. `ReadDoc.key` (format + text hash) identifies a document for saved reading positions.
- `src/lib/speech/engine.ts`: `ReadAloudEngine`, a framework-free state machine (idle/playing/paused/finished) around an injectable `SpeechApi`.
  - It speaks one chunk from `chunker.ts` at a time.
  - It maps `boundary` events to tokens. Without them, it estimates the word from elapsed time and schedules a timer for the moment the next word is due (no polling).
  - `timing.ts` (`TimingModel`) learns each voice's pace per rate from finished utterances, fitting `seconds = overhead + units / unitsPerSecond`. The overhead (silence around each utterance) must stay out of the pace, or the highlight falls behind at higher rates. Unseen rates are extrapolated with a learned `rate^k`. The model is saved in localStorage (`readflow:timing`) by `instance.ts`.
  - Every seek, resume, speed or voice change is `cancel()` followed by speaking from a token index.
  - A generation counter plus the `active` utterance guard against stale events.
  - The first `speak()` must stay synchronous inside the user's click, because iOS requires it.
- `src/lib/reader/highlight-controller.ts`: updates the DOM directly, outside React.
  - It sets `.is-current` on `[data-w]` spans and adds the `rf-sentence` CSS highlight, which is injected at runtime because the CSS build doesn't understand `::highlight()` and warns about it.
  - It also handles the gutter pointer, follow-scrolling with a comfort zone, and detecting when the user scrolls.
  - `DocumentView` is memoized and must not re-render per word.
- State lives in `useSyncExternalStore` stores persisted to localStorage (`src/lib/stores/`, keys `readflow:*`). The app renders its main view only after hydration, so browser-only values are safe there.
- The theme is the `dark` class on `<html>`. An inline script in `layout.tsx` sets it before the page paints.

### Gotchas

- The CSS build (Lightning CSS) merges vendor-prefixed duplicates. Write only the standard property (for example `backdrop-filter`), because if both forms are written it may keep only the prefixed one. Check the built CSS in `out/_next/static/chunks/*.css` when in doubt.
- Cache Components and Partial Prefetching do not work with static export; keep them off.
- Word highlights have no CSS transition on purpose: at 2× a word lasts about 0.2 s, and a fade made the marker trail the voice.
- `ReadFlowApp` reads engine state with `useEngineSelector` (status, error) so the app does not re-render on every word. Only small components use `useEngineState`.
- Headless browsers have no voices. Tests inject the fake in `test/fake-speech.ts` (`page.addInitScript(installFakeSpeech, options)`). Its options control the speed (`msPerChar`), whether boundary events fire, voice loading delays and the voice list. For timing tests, `timeline: "natural"`, `leadMs`/`trailMs` and `rateExponent` make it behave like a real voice, and `log.words` records when each word was really spoken.
