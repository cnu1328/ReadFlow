"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Editor } from "@/components/editor/Editor";
import { Header } from "@/components/Header";
import { Notice } from "@/components/Notice";
import { PlayerBar } from "@/components/player/PlayerBar";
import { NowReadingCaption } from "@/components/reader/NowReadingCaption";
import { Reader } from "@/components/reader/Reader";
import { SettingsPanel } from "@/components/SettingsPanel";
import { Sheet } from "@/components/ui/Sheet";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { useEngineSelector, useHydrated, usePersisted, useVoices } from "@/hooks/use-stores";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { getDoc } from "@/lib/document/parse";
import type { InputFormat } from "@/lib/document/types";
import { getEngine } from "@/lib/speech/instance";
import { pickVoice } from "@/lib/speech/voices";
import {
  positionStore,
  RATE_MAX,
  RATE_MIN,
  sessionStore,
  type Settings,
  settingsStore,
} from "@/lib/stores/app-state";

const updateSettings = (patch: Partial<Settings>) => settingsStore.set((settings) => ({ ...settings, ...patch }));
const nudgeRate = (delta: number) =>
  settingsStore.set((settings) => ({
    ...settings,
    rate: Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round((settings.rate + delta) * 100) / 100)),
  }));
const seek = (index: number) => getEngine().seek(index);

export function ReadFlowApp() {
  const hydrated = useHydrated();
  const session = usePersisted(sessionStore);
  const settings = usePersisted(settingsStore);
  const voices = useVoices();
  // Only what this component shows: subscribing to the whole state would re-render the app on every word.
  const status = useEngineSelector((state) => state.status);
  const engineError = useEngineSelector((state) => state.error);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dismissedError, setDismissedError] = useState<string | null>(null);

  const reading = session.view === "read" && session.text.trim().length > 0;
  const doc = useMemo(
    () => (reading ? getDoc(session.text, settings.format) : null),
    [reading, session.text, settings.format],
  );

  const locale = hydrated ? navigator.language : "en-US";
  const selectedVoice = useMemo(
    () => pickVoice(voices.options, { preferredId: settings.voiceId, gender: settings.gender, locale }),
    [voices.options, settings.voiceId, settings.gender, locale],
  );

  // Keep the engine in step with the settings.
  useEffect(() => {
    getEngine().setVoice(selectedVoice?.voice ?? null);
  }, [selectedVoice]);
  useEffect(() => {
    getEngine().setRate(settings.rate);
  }, [settings.rate]);
  useEffect(() => {
    getEngine().setSkipCode(!settings.readCode);
  }, [settings.readCode]);

  // Show the document in the engine; after a reload this restores the saved reading position.
  useEffect(() => {
    if (!doc) return;
    const engine = getEngine();
    if (engine.document === doc) return;
    const saved = positionStore.get();
    engine.load(doc, saved.key === doc.key ? saved.index : 0);
  }, [doc]);

  // Remember where the reader is, and stop talking when the page goes away.
  useEffect(() => {
    const engine = getEngine();
    const unsubscribe = engine.subscribe(() => {
      const loaded = engine.document;
      if (!loaded) return; // e.g. a voice change before the document is shown
      const { status, current, position } = engine.getSnapshot();
      const index = status === "idle" || status === "finished" ? 0 : current >= 0 ? current : position;
      const saved = positionStore.get();
      if (saved.key !== loaded.key || saved.index !== index) positionStore.set({ key: loaded.key, index });
    });
    const onPageHide = () => {
      engine.silence();
      positionStore.flush();
      sessionStore.flush();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  useWakeLock(status === "playing");

  useShortcuts(reading, {
    toggle: () => getEngine().toggle(),
    stop: () => getEngine().stop(),
    next: () => getEngine().next(),
    previous: () => getEngine().previous(),
    faster: () => nudgeRate(0.1),
    slower: () => nudgeRate(-0.1),
  });

  const setText = useCallback((text: string) => {
    sessionStore.set((current) => ({ ...current, text }));
  }, []);

  const setFormat = useCallback((format: InputFormat) => updateSettings({ format }), []);

  const listen = useCallback(() => {
    const { text } = sessionStore.get();
    if (!text.trim()) return;
    const next = getDoc(text, settingsStore.get().format);
    const engine = getEngine();
    if (engine.document !== next) engine.load(next, 0);
    sessionStore.set((current) => ({ ...current, view: "read" }));
    window.scrollTo({ top: 0 });
    // Start speaking inside the click: iOS only allows speech that begins in a user gesture.
    engine.play(0);
  }, []);

  const openReader = useCallback(() => {
    sessionStore.set((current) => ({ ...current, view: "read" }));
    window.scrollTo({ top: 0 });
  }, []);

  const edit = useCallback(() => {
    getEngine().pause();
    sessionStore.set((current) => ({ ...current, view: "edit" }));
    window.scrollTo({ top: 0 });
  }, []);

  const error = engineError && engineError !== dismissedError ? engineError : null;
  const unsupported = hydrated && !getEngine().supported;

  return (
    <div className="flex min-h-dvh flex-col">
      <Header
        view={reading ? "read" : "edit"}
        title={doc?.title}
        canRead={session.text.trim().length > 0}
        settingsOpen={settingsOpen}
        onEdit={edit}
        onRead={openReader}
        onToggleSettings={() => setSettingsOpen((open) => !open)}
      />
      <Sheet id="rf-settings" title="Settings" placement="top" open={settingsOpen} onClose={() => setSettingsOpen(false)}>
        <SettingsPanel settings={settings} onChange={updateSettings} />
      </Sheet>

      <main className="flex flex-1 flex-col">
        {!hydrated ? null : reading && doc ? (
          <>
            {unsupported || error || voices.status === "none" ? (
              <div className="mx-auto mt-4 w-full max-w-[46rem] space-y-2 px-5 sm:px-10">
                {unsupported ? (
                  <Notice tone="warning">
                    This browser cannot read aloud. You can still read here; for listening, open ReadFlow in Chrome,
                    Edge or Safari.
                  </Notice>
                ) : null}
                {!unsupported && voices.status === "none" ? (
                  <Notice>No English voices were found on this device, so the browser&apos;s default voice is used.</Notice>
                ) : null}
                {error ? (
                  <Notice tone="warning" onDismiss={() => setDismissedError(error)}>
                    {error}
                  </Notice>
                ) : null}
              </div>
            ) : null}
            <Reader doc={doc} settings={settings} onWordClick={seek} />
          </>
        ) : (
          <Editor
            text={session.text}
            format={settings.format}
            onTextChange={setText}
            onFormatChange={setFormat}
            onListen={listen}
            onOpenReader={openReader}
          />
        )}
      </main>

      {hydrated && reading && doc ? (
        <>
          <NowReadingCaption doc={doc} />
          <PlayerBar
            doc={doc}
            settings={settings}
            voices={voices}
            selectedVoice={selectedVoice}
            onSettingsChange={updateSettings}
          />
        </>
      ) : null}
    </div>
  );
}
