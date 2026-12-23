import { invoke } from "@tauri-apps/api/core";
import { type FormEvent, useState } from "react";
import { mockTerminalCommand } from "./mocks";
import { isTauri } from "./platform";

export type TerminalRunResult = {
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
};
export type TerminalSession = ReturnType<typeof useTerminal>;

const HISTORY_LIMIT = 25;

/** Shell history and input. Lives above the panel so hiding the widget keeps its output. */
export function useTerminal(workingDirectory?: string) {
  const [input, setInput] = useState("");
  const [entries, setEntries] = useState<Array<TerminalRunResult & { id: string }>>([]);
  const [running, setRunning] = useState(false);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const command = input.trim();
    if (!command || running) return;
    const cwd = workingDirectory?.trim();
    setInput("");
    setRunning(true);
    let result: TerminalRunResult;
    try {
      result = isTauri()
        ? await invoke<TerminalRunResult>("run_terminal_command", { request: { command, cwd: cwd || undefined } })
        : mockTerminalCommand(command);
    } catch (error) {
      result = { command, cwd: cwd || "~", stdout: "", stderr: String(error), exitCode: null, durationMs: 0 };
    }
    setEntries((current) => [...current, { ...result, id: `terminal-${Date.now()}` }].slice(-HISTORY_LIMIT));
    setRunning(false);
  }

  return { input, setInput, entries, running, submit };
}
