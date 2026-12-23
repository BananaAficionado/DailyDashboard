import { Send, Terminal, X } from "lucide-react";
import { formatElapsed } from "./dates";
import type { TerminalSession } from "./useTerminal";

export function TerminalPanel({ session, compact, wide, workingDirectory, onClose }: {
  session: TerminalSession;
  compact: boolean;
  wide: boolean;
  workingDirectory?: string;
  onClose: () => void;
}) {
  const { entries, input, running, setInput, submit } = session;
  return (
    <section className={`widget-panel terminal-panel ${compact ? "compact" : ""} ${wide ? "wide" : ""}`}>
      <div className="terminal-header">
        <div>
          <span className="widget-title"><Terminal size={16} /><span>Command Line</span></span>
          <small>{workingDirectory?.trim() || "System shell"}</small>
        </div>
        <button className="icon-button" title="Hide Command Line" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="terminal-screen" aria-live="polite">
        {entries.length ? entries.map((entry) => (
          <div className="terminal-entry" key={entry.id}>
            <div className="terminal-prompt">
              <span>{entry.cwd}</span>
              <strong>$ {entry.command}</strong>
            </div>
            {entry.stdout ? <pre>{entry.stdout}</pre> : null}
            {entry.stderr ? <pre className="terminal-error">{entry.stderr}</pre> : null}
            <small>{entry.exitCode === null ? "failed" : `exit ${entry.exitCode}`} · {formatElapsed(entry.durationMs)}</small>
          </div>
        )) : (
          <div className="terminal-empty">
            <Terminal size={20} />
            <span>Ready</span>
          </div>
        )}
        {running ? <div className="terminal-running">Running...</div> : null}
      </div>
      <form className="terminal-composer" onSubmit={submit}>
        <span>$</span>
        <input
          value={input}
          onChange={(event) => setInput(event.currentTarget.value)}
          placeholder="Type a command"
          aria-label="Shell command"
          spellCheck={false}
        />
        <button className="play-button" title="Run command" disabled={!input.trim() || running}>
          <Send size={17} />
        </button>
      </form>
    </section>
  );
}
