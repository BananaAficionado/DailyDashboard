import type { PointerEvent } from "react";
import { useState } from "react";
import {
  dropOnWidget,
  isWidgetId,
  moveWidgetBesideTarget,
  placeWidgetInGrid,
  stackWidgets,
  type DragPreview,
  type WidgetId,
  type WidgetLayout,
  type WidgetSize,
} from "./widgetLayout";

/** Pointer-driven widget rearranging: tracks the dragged widget and where it would land. */
export function useWidgetDrag(layout: WidgetLayout, sizeOf: (widget: WidgetId) => WidgetSize, onDrop: (layout: WidgetLayout) => void) {
  const [dragged, setDragged] = useState<WidgetId | null>(null);
  const [preview, setPreview] = useState<DragPreview>(null);

  function previewAt({ clientX, clientY }: PointerEvent, widget: WidgetId): DragPreview {
    const element = document.elementFromPoint(clientX, clientY);
    const slot = element?.closest<HTMLElement>(".widget-slot");
    const surface = slot || element?.closest<HTMLElement>(".dashboard-grid");
    if (!surface) return null;

    const rect = surface.getBoundingClientRect();
    const x = rect.width ? (clientX - rect.left) / rect.width : 0.5;
    const target = slot?.dataset.widget;
    if (!isWidgetId(target)) {
      return { type: "grid", mode: x < 0.3 ? "third-left" : x > 0.7 ? "third-right" : "wide-centre" };
    }
    const y = rect.height ? (clientY - rect.top) / rect.height : 0.5;
    return dropOnWidget(widget, target, sizeOf(target), x, y);
  }

  function end() {
    setDragged(null);
    setPreview(null);
  }

  const handleProps = (widget: WidgetId) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointer streams have no active pointer to capture.
      }
      setDragged(widget);
      setPreview(null);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!dragged) return;
      event.preventDefault();
      const next = previewAt(event, dragged);
      setPreview((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (!dragged) return;
      event.preventDefault();
      const drop = previewAt(event, dragged);
      if (drop?.type === "grid") onDrop(placeWidgetInGrid(layout, dragged, drop.mode));
      if (drop?.type === "bump") onDrop(moveWidgetBesideTarget(layout, dragged, drop.target, drop.side));
      if (drop?.type === "split") onDrop(stackWidgets(layout, drop.target, dragged, drop.position));
      end();
    },
    onPointerCancel: end,
  });

  return { dragged, preview, handleProps };
}
