import { openUrl } from "@tauri-apps/plugin-opener";
import { type FormEvent, useState } from "react";
import { codexPromptUrl, DEFAULT_CODEX_ACTIVITY, summarisePrompt } from "./codex";
import { isTauri } from "./platform";
import { normalizeCodexOpenUrl, normalizeCodexWebUrl, type StoredSettings } from "./settings";

export type CodexSession = ReturnType<typeof useCodex>;

/** Hands prompts to the Codex desktop app, falling back to the web app when it is not installed. */
export function useCodex({ codexOpenUrl, codexWebUrl }: StoredSettings, onError: (error: unknown) => void) {
  const [prompt, setPrompt] = useState("");
  const [activity, setActivity] = useState(DEFAULT_CODEX_ACTIVITY);

  async function open(text = "") {
    const withPrompt = (url: string) => text ? codexPromptUrl(url, text) : url;
    const desktopUrl = withPrompt(normalizeCodexOpenUrl(codexOpenUrl));
    const webUrl = withPrompt(normalizeCodexWebUrl(codexWebUrl));
    try {
      if (isTauri()) await openUrl(desktopUrl).catch(() => openUrl(webUrl));
      else if (!window.open(desktopUrl, "_blank", "noopener,noreferrer")) window.open(webUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      onError(error);
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    setActivity({ prompt: text, summary: summarisePrompt(text), phase: "Opening Codex", startedAt: Date.now() });
    setPrompt("");
    await open(text);
  }

  return { prompt, setPrompt, activity, open, submit };
}
