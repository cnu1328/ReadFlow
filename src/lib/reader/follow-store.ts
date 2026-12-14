/**
 * Whether the reader is auto-following the voice, and where the spoken word is
 * when it is scrolled out of view. Written by the HighlightController, read by
 * the "Now reading" caption.
 */
export type Offscreen = "above" | "below" | null;

export interface FollowState {
  following: boolean;
  offscreen: Offscreen;
}

export const SERVER_FOLLOW_STATE: FollowState = { following: true, offscreen: null };

let state: FollowState = SERVER_FOLLOW_STATE;
let jumpHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

export const followStore = {
  get: (): FollowState => state,
  set(next: FollowState) {
    if (next.following === state.following && next.offscreen === state.offscreen) return;
    state = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Scrolls back to the spoken word and resumes following. */
  jump() {
    jumpHandler?.();
  },
  setJumpHandler(handler: (() => void) | null) {
    jumpHandler = handler;
  },
};
