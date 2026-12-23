import { Bot, CalendarDays, Clock3, CloudSun, LayoutGrid, ListMusic, Plane, Settings, Terminal, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WIDGET_FEATURE_FLAGS, type WidgetId } from "./widgetLayout";

const HIDE_DELAY_MS = 3_000;

const RAIL_WIDGETS: Array<{ id: WidgetId; title: string; icon: LucideIcon }> = [
  { id: "calendar", title: "Calendar", icon: CalendarDays },
  { id: "clock", title: "Clock", icon: Clock3 },
  { id: "spotify", title: "Spotify", icon: ListMusic },
  { id: "weather", title: "Weather", icon: CloudSun },
  { id: "aircraft", title: "Live aircraft", icon: Plane },
  { id: "codex", title: "Codex", icon: Bot },
  { id: "terminal", title: "Terminal", icon: Terminal },
];

/** The rail slides away once the pointer and focus have both left it for a few seconds. */
export function useRailPeek() {
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return {
    open,
    show() {
      window.clearTimeout(timer.current);
      setOpen(true);
    },
    scheduleHide() {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!document.querySelector(".rail")?.matches(":hover, :focus-within")) setOpen(false);
      }, HIDE_DELAY_MS);
    },
  };
}

export function Rail({ visible, arranging, peek, onToggleWidget, onToggleArranging, onOpenSettings }: {
  visible: WidgetId[];
  arranging: boolean;
  peek: ReturnType<typeof useRailPeek>;
  onToggleWidget: (widget: WidgetId) => void;
  onToggleArranging: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <aside
      className="rail"
      onPointerEnter={peek.show}
      onPointerLeave={peek.scheduleHide}
      onFocusCapture={peek.show}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) peek.scheduleHide(); }}
      onKeyDown={peek.show}
    >
      {RAIL_WIDGETS.filter(({ id }) => WIDGET_FEATURE_FLAGS[id]).map(({ id, title, icon: Icon }) => {
        const active = visible.includes(id);
        return (
          <button key={id} className={`rail-button ${active ? "active" : ""}`} title={title} aria-pressed={active} onClick={() => onToggleWidget(id)}>
            <Icon size={20} />
          </button>
        );
      })}
      <button className={`rail-button rail-arrange ${arranging ? "active" : ""}`} title="Arrange widgets" aria-pressed={arranging} onClick={onToggleArranging}>
        <LayoutGrid size={19} />
      </button>
      <button className="rail-button bottom rail-settings" title="Settings" onClick={onOpenSettings}>
        <Settings size={19} />
      </button>
    </aside>
  );
}
