"use client";

import { useSyncExternalStore } from "react";
import { followStore, SERVER_FOLLOW_STATE, type FollowState } from "@/lib/reader/follow-store";
import type { EngineSnapshot } from "@/lib/speech/engine";
import { getEngine, SERVER_ENGINE_SNAPSHOT } from "@/lib/speech/instance";
import { getVoiceState, SERVER_VOICE_STATE, subscribeVoices, type VoiceState } from "@/lib/speech/voice-store";
import type { PersistedStore } from "@/lib/stores/persisted";

export function usePersisted<T>(store: PersistedStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, () => store.defaults);
}

const noopSubscribe = () => () => {};

/** False during prerendering and hydration, true once running in the browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

const subscribeEngine = (listener: () => void) => getEngine().subscribe(listener);
const getEngineSnapshot = () => getEngine().getSnapshot();

/** The whole engine state: re-renders on every spoken word. */
export function useEngineState(): EngineSnapshot {
  return useSyncExternalStore(subscribeEngine, getEngineSnapshot, () => SERVER_ENGINE_SNAPSHOT);
}

/**
 * One value of the engine state (return a primitive): re-renders only when
 * that value changes, not on every word.
 */
export function useEngineSelector<T>(select: (snapshot: EngineSnapshot) => T): T {
  return useSyncExternalStore(
    subscribeEngine,
    () => select(getEngine().getSnapshot()),
    () => select(SERVER_ENGINE_SNAPSHOT),
  );
}

export function useVoices(): VoiceState {
  return useSyncExternalStore(subscribeVoices, getVoiceState, () => SERVER_VOICE_STATE);
}

export function useFollowState(): FollowState {
  return useSyncExternalStore(followStore.subscribe, followStore.get, () => SERVER_FOLLOW_STATE);
}
