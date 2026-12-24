import { Grip, X } from "lucide-react";
import type { ReactNode } from "react";
import type { useWidgetDrag } from "./useWidgetDrag";
import { WIDGET_LABELS, type buildDashboardEntries, type GridDropMode } from "./widgetLayout";

type WidgetDrag = ReturnType<typeof useWidgetDrag>;

const GRID_DROPS: Record<GridDropMode, { zone: string; title: string; hint: string }> = {
  "third-left": { zone: "drop-left", title: "1/3 width", hint: "Drop on the left" },
  "wide-centre": { zone: "drop-wide", title: "2/3 width", hint: "Drop in the middle" },
  "third-right": { zone: "drop-right", title: "1/3 width", hint: "Drop on the right" },
};

/** Column guides shown behind the widgets while one is being dragged. */
export function GridDropGuides({ preview }: { preview: WidgetDrag["preview"] }) {
  const drop = preview?.type === "grid" ? GRID_DROPS[preview.mode] : null;
  return (
    <div className="grid-drop-guides" aria-hidden="true">
      <div className="grid-empty-lanes">
        <span className="grid-empty-lane" />
        <span className="grid-empty-lane" />
        <span className="grid-empty-lane" />
      </div>
      {drop ? <span className={`grid-drop-zone active ${drop.zone}`}><strong>{drop.title}</strong><small>{drop.hint}</small></span> : null}
    </div>
  );
}

function slotDrop(preview: WidgetDrag["preview"]) {
  if (preview?.type === "bump") {
    return {
      slot: `bump-preview bump-${preview.side}`,
      indicator: `bump-drop-indicator ${preview.side}`,
      title: preview.side === "before" ? "Move before" : "Move after",
      hint: "Neighbours will shift",
    };
  }
  if (preview?.type === "split") {
    return {
      slot: `split-preview split-${preview.position}`,
      indicator: `split-drop-indicator ${preview.position}`,
      title: preview.position === "top" ? "Stack above" : "Stack below",
      hint: "Split this 1/3 column",
    };
  }
  return null;
}

/** One dashboard cell: positions a widget and adds the drag bar and drop hints while arranging. */
export function WidgetSlot({ entry: { widget, size, gridColumn, gridRow }, arranging, drag, onHide, children }: {
  entry: ReturnType<typeof buildDashboardEntries>[number];
  arranging: boolean;
  drag: WidgetDrag;
  onHide: () => void;
  children: ReactNode;
}) {
  const { dragged, preview } = drag;
  const drop = preview && preview.type !== "grid" && preview.target === widget ? slotDrop(preview) : null;
  const label = WIDGET_LABELS[widget];
  return (
    <div
      data-widget={widget}
      style={{ gridColumn, gridRow }}
      className={`widget-slot dashboard-widget widget-size-${size} ${dragged === widget ? "drag-source" : ""} ${drop?.slot || ""}`}
    >
      {drop ? <div className={drop.indicator}><span><strong>{drop.title}</strong><small>{drop.hint}</small></span></div> : null}
      {arranging ? (
        <div className="widget-layout-bar">
          <button className="drag-handle" title="Drag to move" aria-label="Drag to move" {...drag.handleProps(widget)}>
            <Grip size={16} />
          </button>
          <span>{label}</span>
          <button className="layout-hide-button" title={`Hide ${label}`} onClick={onHide}>
            <X size={15} />
          </button>
        </div>
      ) : null}
      {children}
    </div>
  );
}
