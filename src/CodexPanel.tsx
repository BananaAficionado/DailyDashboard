import { Bot, ExternalLink, Send, ShieldCheck, X } from "lucide-react";
import { formatElapsed } from "./dates";
import { CODEX_APPROVAL_LABELS, type CodexApprovalMode, normalizeCodexApprovalMode } from "./settings";
import type { CodexSession } from "./useCodex";

export function CodexPanel({ session, now, accountEmail, approvalMode, compact, onApprovalModeChange, onClose }: {
  session: CodexSession;
  now: Date;
  accountEmail?: string;
  approvalMode: CodexApprovalMode;
  compact: boolean;
  onApprovalModeChange: (mode: CodexApprovalMode) => void;
  onClose: () => void;
}) {
  const { activity, prompt, setPrompt, submit, open } = session;
  const workingFor = activity.startedAt ? formatElapsed(now.getTime() - activity.startedAt) : "0m";

  return (
    <section className={`widget-panel codex-panel ${compact ? "compact" : ""}`}>
      <div className="codex-header">
        <div>
          <span className="widget-title"><Bot size={16} /><span>Codex</span></span>
          <small>{accountEmail || "OpenAI account"}</small>
        </div>
        <div className="codex-header-actions">
          <button className="icon-button" title="Open Codex" onClick={() => open()}>
            <ExternalLink size={17} />
          </button>
          <button className="icon-button" title="Hide Codex" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="codex-content" role="region" aria-label="Codex activity" tabIndex={0}>
        <div className="codex-usage">
          <div>
            <span>5h limit</span>
            <strong>Sign in</strong>
          </div>
          <div>
            <span>Reset</span>
            <strong>--</strong>
          </div>
          <div>
            <span>Weekly</span>
            <strong>Sign in</strong>
          </div>
        </div>

        <div className="codex-progress">
          <div className="codex-phase">
            <Bot size={17} />
            <div>
              <strong>{activity.phase}</strong>
              <span>{activity.startedAt ? `Working ${workingFor}` : "Waiting"}</span>
            </div>
          </div>
          <p>{activity.summary}</p>
          {activity.prompt ? <small>{activity.prompt}</small> : null}
        </div>

        <div className="codex-approvals">
          <label>
            <span><ShieldCheck size={14} /> Action approvals</span>
            <select value={approvalMode} onChange={(event) => onApprovalModeChange(normalizeCodexApprovalMode(event.currentTarget.value))}>
              {Object.entries(CODEX_APPROVAL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <div className="codex-approval-card">
            <strong>No approvals waiting</strong>
            <span>{CODEX_APPROVAL_LABELS[approvalMode]}</span>
          </div>
        </div>
      </div>

      <form className="codex-composer" onSubmit={submit}>
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="Ask Codex"
        />
        <button className="play-button" title="Send to Codex" disabled={!prompt.trim()}>
          <Send size={18} />
        </button>
      </form>
    </section>
  );
}
