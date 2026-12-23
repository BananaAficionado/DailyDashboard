import { DEFAULT_CODEX_OPEN_URL } from "./settings";

export type CodexActivity = {
  prompt: string;
  summary: string;
  phase: string;
  startedAt?: number;
};

export const DEFAULT_CODEX_ACTIVITY: CodexActivity = {
  prompt: "",
  summary: "Ready for a Codex prompt.",
  phase: "Idle",
};

export function codexPromptUrl(baseUrl: string, prompt: string) {
  const url = new URL(baseUrl);
  if (url.protocol === "codex:" && (url.hostname === "threads" || url.hostname === "new")) {
    url.pathname = url.hostname === "threads" ? "/new" : url.pathname;
    url.searchParams.set("prompt", prompt);
    return url.toString();
  }
  if (url.protocol === "codex:") {
    const next = new URL(DEFAULT_CODEX_OPEN_URL);
    next.searchParams.set("prompt", prompt);
    return next.toString();
  }
  url.searchParams.set("prompt", prompt);
  return url.toString();
}

export function summarisePrompt(prompt: string) {
  const singleLine = prompt.replace(/\s+/g, " ").trim();
  return singleLine.length > 92 ? `${singleLine.slice(0, 89)}...` : singleLine;
}
