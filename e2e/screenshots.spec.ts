import { type Page, test } from "@playwright/test";
import { installFakeSpeech } from "../test/fake-speech";

/**
 * Visual snapshots for reviewing the design (light/dark, desktop/mobile).
 * Skipped unless SCREENSHOTS=1; images go to test-results/screens/.
 */
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture design screenshots");

async function capture(page: Page, name: string, projectName: string) {
  await page.screenshot({ path: `test-results/screens/${projectName}-${name}.png` });
}

for (const theme of ["light", "dark"] as const) {
  test(`screens in ${theme} mode`, async ({ page }, info) => {
    await page.addInitScript(installFakeSpeech, { msPerChar: 60 });
    await page.addInitScript((value) => localStorage.setItem("readflow:theme", JSON.stringify(value)), theme);
    await page.goto("/");
    await page.waitForTimeout(300);
    await capture(page, `${theme}-1-editor-empty`, info.project.name);

    await page.getByRole("button", { name: "Sample" }).click();
    await page.getByRole("button", { name: "Listen", exact: true }).click();
    await page.waitForTimeout(2200);
    await capture(page, `${theme}-2-reading`, info.project.name);

    await page.evaluate(() => {
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: 2000 }));
      window.scrollTo(0, document.body.scrollHeight);
    });
    await page.waitForTimeout(500);
    await capture(page, `${theme}-3-caption`, info.project.name);

    await page.locator(".rf-caption").click();
    await page.waitForTimeout(1200); // let the smooth scroll back finish
    await page.getByRole("button", { name: /^Voice:/ }).click();
    await page.waitForTimeout(300);
    await capture(page, `${theme}-4-voice`, info.project.name);

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.waitForTimeout(300);
    await capture(page, `${theme}-5-settings`, info.project.name);
  });
}
