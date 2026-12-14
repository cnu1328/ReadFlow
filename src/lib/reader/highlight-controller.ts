import type { HighlightListener } from "@/lib/speech/engine";
import { followStore, type Offscreen } from "./follow-store";

const SENTENCE_HIGHLIGHT = "rf-sentence";
/** After the user scrolls, wait this long before following the voice again. */
const USER_SCROLL_GRACE_MS = 1500;
/** Scroll events within this window after our own scrollTo are ours, not the user's. */
const PROGRAMMATIC_SCROLL_MS = 900;

interface HighlightRegistryLike {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}

function highlightRegistry(): { registry: HighlightRegistryLike; Highlight: new (...ranges: Range[]) => unknown } | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistryLike } }).CSS;
  const Highlight = (globalThis as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!css?.highlights || !Highlight) return null;
  ensureHighlightStyle();
  return { registry: css.highlights, Highlight };
}

/** Adds the ::highlight() rule at runtime (kept out of globals.css, see the note there). */
function ensureHighlightStyle(): void {
  const id = "rf-highlight-style";
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = `::highlight(${SENTENCE_HIGHLIGHT}) { background-color: var(--sentence); }`;
  document.head.appendChild(style);
}

export interface HighlightOptions {
  /** Auto-scroll to keep the spoken word in view. */
  follow: boolean;
  /** Tint the sentence being read. */
  sentence: boolean;
}

/**
 * Applies the engine's word and sentence updates to the rendered document
 * without re-rendering React: toggles classes on word spans, paints the
 * sentence with the CSS Custom Highlight API, moves the gutter pointer and
 * keeps the spoken word in view.
 */
export class HighlightController implements HighlightListener {
  private words: HTMLElement[] = [];
  private currentEl: HTMLElement | null = null;
  private current = -1;
  private sentenceFrom = -1;
  private sentenceTo = -1;
  private fallbackSentence: HTMLElement[] = [];
  private following = true;
  private offscreen: Offscreen = null;
  private lastUserScroll = -Infinity;
  private programmaticUntil = 0;
  private frame = 0;
  private recheck: ReturnType<typeof setTimeout> | undefined;
  private needsInitialScroll = true;
  private readonly highlights = highlightRegistry();
  private readonly reducedMotion: boolean;
  private readonly disposers: Array<() => void> = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly pointer: HTMLElement | null,
    private options: HighlightOptions,
  ) {
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.indexWords();

    const onUserScroll = () => this.userScrolled();
    const onKey = (event: KeyboardEvent) => {
      if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"].includes(event.key)) this.userScrolled();
    };
    const onScroll = () => {
      const now = performance.now();
      if (now < this.programmaticUntil) {
        // Our own smooth scroll is still running: extend the window while it lasts.
        this.programmaticUntil = now + 150;
      } else {
        this.lastUserScroll = now; // e.g. dragging the scrollbar
        if (this.following) this.setFollowing(false);
      }
      this.scheduleCheck();
    };
    const onResize = () => {
      this.placePointer();
      this.scheduleCheck();
    };
    window.addEventListener("wheel", onUserScroll, { passive: true });
    window.addEventListener("touchmove", onUserScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    observer?.observe(root);
    this.disposers.push(() => {
      window.removeEventListener("wheel", onUserScroll);
      window.removeEventListener("touchmove", onUserScroll);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
      cancelAnimationFrame(this.frame);
      clearTimeout(this.recheck);
    });
    followStore.setJumpHandler(() => this.jumpToCurrent());
    followStore.set({ following: true, offscreen: null });
  }

  setOptions(options: HighlightOptions): void {
    const sentenceChanged = options.sentence !== this.options.sentence;
    this.options = options;
    if (sentenceChanged) this.paintSentence();
    if (options.follow && this.following) this.keepInView(false);
  }

  destroy(): void {
    for (const dispose of this.disposers) dispose();
    this.highlights?.registry.delete(SENTENCE_HIGHLIGHT);
    this.clearFallbackSentence();
    this.currentEl?.classList.remove("is-current");
    followStore.setJumpHandler(null);
    followStore.set({ following: true, offscreen: null });
  }

  // ---------------------------------------------------------- engine events

  onWord(index: number): void {
    if (this.currentEl && !this.currentEl.isConnected) this.indexWords();
    this.current = index;
    this.currentEl?.classList.remove("is-current");
    this.currentEl = index >= 0 ? (this.words[index] ?? null) : null;
    this.currentEl?.classList.add("is-current");
    this.placePointer();
    if (!this.currentEl) {
      this.setOffscreen(null);
      return;
    }
    if (this.needsInitialScroll) {
      // First word after mounting (e.g. a restored position): bring it into view.
      this.needsInitialScroll = false;
      this.scrollToWord(this.currentEl, false);
      return;
    }
    this.keepInView(true);
    this.checkVisibility();
  }

  onSentence(from: number, to: number): void {
    this.sentenceFrom = from;
    this.sentenceTo = to;
    this.paintSentence();
  }

  /** Scrolls back to the spoken word and resumes following. */
  jumpToCurrent(): void {
    this.lastUserScroll = -Infinity;
    this.setFollowing(true);
    if (this.currentEl) this.scrollToWord(this.currentEl, !this.reducedMotion);
    this.setOffscreen(null);
  }

  // ------------------------------------------------------------- internals

  private indexWords(): void {
    this.words = [];
    for (const element of this.root.querySelectorAll<HTMLElement>("[data-w]")) {
      this.words[Number(element.dataset.w)] = element;
    }
    if (this.current >= 0) this.currentEl = this.words[this.current] ?? null;
  }

  private paintSentence(): void {
    const { sentenceFrom: from, sentenceTo: to } = this;
    const first = from >= 0 ? this.words[from] : undefined;
    const last = to > from ? this.words[to - 1] : undefined;
    const show = this.options.sentence && first && last;
    if (this.highlights) {
      if (!show) {
        this.highlights.registry.delete(SENTENCE_HIGHLIGHT);
        return;
      }
      const range = document.createRange();
      range.setStartBefore(first);
      range.setEndAfter(last);
      this.highlights.registry.set(SENTENCE_HIGHLIGHT, new this.highlights.Highlight(range));
      return;
    }
    this.clearFallbackSentence();
    if (!show) return;
    for (let i = from; i < to; i++) {
      const element = this.words[i];
      if (!element) continue;
      element.classList.add("in-sentence");
      this.fallbackSentence.push(element);
    }
  }

  private clearFallbackSentence(): void {
    for (const element of this.fallbackSentence) element.classList.remove("in-sentence");
    this.fallbackSentence = [];
  }

  private placePointer(): void {
    const pointer = this.pointer;
    if (!pointer) return;
    const element = this.currentEl;
    if (!element) {
      pointer.classList.remove("on");
      return;
    }
    const rootTop = this.root.getBoundingClientRect().top;
    const rect = element.getBoundingClientRect();
    pointer.style.transform = `translateY(${Math.round(rect.top - rootTop)}px)`;
    pointer.style.height = `${Math.round(rect.height)}px`;
    pointer.classList.add("on");
  }

  /** The part of the viewport not covered by the sticky header and the player bar. */
  private visibleBand(): { top: number; bottom: number } {
    const header = document.getElementById("rf-header")?.getBoundingClientRect();
    const player = document.getElementById("rf-player")?.getBoundingClientRect();
    const top = header ? Math.max(0, header.bottom) : 0;
    const bottom = player && player.height > 0 ? Math.min(window.innerHeight, player.top) : window.innerHeight;
    return { top, bottom: Math.max(bottom, top + 80) };
  }

  /** Scrolls only when the word leaves a comfortable reading zone, to avoid jitter. */
  private keepInView(smooth: boolean): void {
    if (!this.options.follow || !this.following || !this.currentEl) return;
    if (performance.now() - this.lastUserScroll < USER_SCROLL_GRACE_MS) return;
    const rect = this.currentEl.getBoundingClientRect();
    const band = this.visibleBand();
    const height = band.bottom - band.top;
    const zoneTop = band.top + height * 0.12;
    const zoneBottom = band.bottom - height * 0.25;
    if (rect.top >= zoneTop && rect.bottom <= zoneBottom) return;
    this.scrollToWord(this.currentEl, smooth && !this.reducedMotion);
  }

  private scrollToWord(element: HTMLElement, smooth: boolean): void {
    const rect = element.getBoundingClientRect();
    const band = this.visibleBand();
    const target = band.top + (band.bottom - band.top) * 0.32;
    const top = Math.max(0, window.scrollY + rect.top - target);
    if (Math.abs(top - window.scrollY) < 2) return;
    this.programmaticUntil = performance.now() + PROGRAMMATIC_SCROLL_MS;
    window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
  }

  private userScrolled(): void {
    this.lastUserScroll = performance.now();
    this.programmaticUntil = 0;
    if (this.following) this.setFollowing(false);
    this.scheduleCheck();
  }

  private scheduleCheck(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.checkVisibility());
  }

  /** Works out whether the spoken word is on screen; resumes following once the user brings it back. */
  private checkVisibility(): void {
    const element = this.currentEl;
    if (!element) {
      this.setOffscreen(null);
      return;
    }
    const rect = element.getBoundingClientRect();
    const band = this.visibleBand();
    const offscreen: Offscreen = rect.bottom < band.top ? "above" : rect.top > band.bottom ? "below" : null;
    // While auto-following, an off-screen word is about to be scrolled to: no need for the caption.
    this.setOffscreen(this.options.follow && this.following ? null : offscreen);
    if (this.following || offscreen !== null) return;
    if (performance.now() - this.lastUserScroll > USER_SCROLL_GRACE_MS) {
      this.setFollowing(true);
    } else {
      // Visible again, but the user only just scrolled: check once they have settled.
      clearTimeout(this.recheck);
      this.recheck = setTimeout(() => this.checkVisibility(), USER_SCROLL_GRACE_MS);
    }
  }

  private setFollowing(following: boolean): void {
    this.following = following;
    followStore.set({ following, offscreen: this.offscreen });
  }

  private setOffscreen(offscreen: Offscreen): void {
    this.offscreen = offscreen;
    followStore.set({ following: this.following, offscreen });
  }
}
