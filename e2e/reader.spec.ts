import { expect, type Page, test } from "@playwright/test";
import { type FakeSpeechOptions, installFakeSpeech } from "../test/fake-speech";

const MARKDOWN = `# Reading test

The first paragraph has a few simple words. It has two sentences.

## Second section

Another paragraph follows here with more words to read aloud.

- Item one is short.
- Item two is longer than item one.

| Name | Score |
| --- | --- |
| Ada | 10 |

\`\`\`js
const skipped = true;
\`\`\`

Final words at the very end.
`;

const LONG_TEXT = Array.from(
  { length: 60 },
  (_, i) => `Paragraph ${i + 1} talks about reading and listening at the same time, one sentence after another.`,
).join("\n\n");

async function open(page: Page, options: FakeSpeechOptions = {}) {
  await page.addInitScript(installFakeSpeech, { msPerChar: 18, ...options });
  await page.goto("/");
}

async function pasteAndListen(page: Page, text: string) {
  await page.getByLabel("Text to read aloud").fill(text);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
}

const currentWord = (page: Page) => page.locator(".rf-reader .w.is-current");
const currentIndex = async (page: Page) => Number((await currentWord(page).getAttribute("data-w")) ?? -1);
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __fakeSpeech: { spoken: string[] } }).__fakeSpeech.spoken);

test("renders Markdown and reads it from the beginning with word highlighting", async ({ page }) => {
  await open(page);
  await pasteAndListen(page, MARKDOWN);

  const reader = page.locator(".rf-reader");
  await expect(reader.locator("h1")).toHaveText("Reading test");
  await expect(reader.locator("h2")).toHaveText("Second section");
  await expect(reader.locator("li")).toHaveCount(2);
  await expect(reader.locator("td").first()).toHaveText("Ada");
  await expect(reader.locator("pre code")).toContainText("const skipped = true;");

  await expect(currentWord(page)).toHaveCount(1);
  await expect.poll(() => currentIndex(page)).toBeGreaterThan(4);
  const utterances = await spoken(page);
  expect(utterances[0]).toBe("Reading test");
  expect(utterances[1]).toBe("The first paragraph has a few simple words.");
});

test("skips code blocks and reads table rows as one sentence", async ({ page }) => {
  await open(page, { msPerChar: 2 });
  await pasteAndListen(page, MARKDOWN);
  await expect.poll(async () => (await spoken(page)).at(-1), { timeout: 15_000 }).toBe("Final words at the very end.");
  const utterances = await spoken(page);
  expect(utterances).toContain("Ada, 10");
  expect(utterances.join(" ")).not.toContain("skipped");
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible();
});

test("clicking a word during playback continues from that word", async ({ page }) => {
  await open(page);
  await pasteAndListen(page, MARKDOWN);
  await expect(currentWord(page)).toHaveCount(1);

  const target = page.locator(".rf-reader .w", { hasText: /^Another$/ });
  const targetIndex = Number(await target.getAttribute("data-w"));
  await target.click();

  await expect.poll(async () => (await spoken(page)).at(-1)).toBe("Another paragraph follows here with more words to read aloud.");
  await expect.poll(() => currentIndex(page)).toBeGreaterThanOrEqual(targetIndex);
});

test("pause keeps the word, resume continues from it, stop clears", async ({ page }) => {
  await open(page, { msPerChar: 45 });
  await pasteAndListen(page, MARKDOWN);
  await expect.poll(() => currentIndex(page)).toBeGreaterThan(3);

  await page.getByRole("button", { name: "Pause" }).click();
  const pausedAt = await currentIndex(page);
  const pausedWord = (await currentWord(page).textContent()) ?? "";
  await page.waitForTimeout(500);
  expect(await currentIndex(page)).toBe(pausedAt);

  await page.getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await spoken(page)).at(-1)?.startsWith(pausedWord)).toBe(true);

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(currentWord(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("estimates word positions when the voice sends no word events", async ({ page }) => {
  await open(page, { boundaries: false, msPerChar: 40 });
  await pasteAndListen(page, "Alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu.");
  await expect.poll(() => currentIndex(page)).toBeGreaterThan(2);
  // How fast the voice spoke is remembered, so the next visit is in step from the first sentence.
  const learnedVoices = () =>
    page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("readflow:timing") ?? "{}").voices ?? {}).length);
  await expect.poll(learnedVoices, { timeout: 10_000 }).toBeGreaterThan(0);
});

test("shows a Now reading caption after scrolling away, and jumps back", async ({ page }) => {
  await open(page, { msPerChar: 30 });
  await pasteAndListen(page, LONG_TEXT);
  await expect(currentWord(page)).toHaveCount(1);

  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 4000 }));
    window.scrollTo(0, document.body.scrollHeight);
  });
  const caption = page.locator(".rf-caption");
  await expect(caption).toBeVisible();
  await expect(caption).toContainText("Now reading");
  await expect(caption.locator(".is-current")).toHaveCount(1);

  await caption.click();
  await expect(caption).toBeHidden();
  await expect(currentWord(page)).toBeInViewport();
});

test("remembers dark mode, the text and the reading position across reloads", async ({ page }) => {
  await open(page, { msPerChar: 45 });
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  await pasteAndListen(page, MARKDOWN);
  await expect.poll(() => currentIndex(page)).toBeGreaterThan(3);
  await page.getByRole("button", { name: "Pause" }).click();
  const pausedAt = await currentIndex(page);

  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.locator(".rf-reader h1")).toHaveText("Reading test");
  await expect.poll(() => currentIndex(page)).toBe(pausedAt);
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
});

test("speed and voice panels apply their choices", async ({ page }) => {
  await open(page);
  await pasteAndListen(page, MARKDOWN);

  await page.getByRole("button", { name: /^Speed/ }).click();
  await page.getByRole("button", { name: "1.5×" }).click();
  await expect(page.getByRole("button", { name: "Speed 1.5×" })).toBeVisible();

  await page.getByRole("button", { name: /^Voice:/ }).click();
  const dialog = page.getByRole("dialog", { name: "Voice" });
  await expect(dialog.locator("select option")).toHaveCount(3);
  await dialog.getByRole("button", { name: "Male", exact: true }).click();
  await expect(dialog.locator("select")).toHaveValue("Test Daniel");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("the player fits the screen and words respond to taps", async ({ page, isMobile }) => {
  await open(page);
  await pasteAndListen(page, MARKDOWN);
  const player = page.locator("#rf-player");
  await expect(player).toBeVisible();
  const box = await player.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.x >= 0 && box.x + box.width <= viewport.width + 1).toBeTruthy();

  const target = page.locator(".rf-reader .w", { hasText: /^Final$/ });
  if (isMobile) await target.tap();
  else await target.click();
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe("Final words at the very end.");
});
