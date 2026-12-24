import { useLayoutEffect, useRef, useState } from "react";
import { type CalendarEvent, formatEventWhen } from "./calendarEvents";

const GAP = 8;
const clamp = (value: number, max: number) => Math.max(GAP, Math.min(value, max - GAP));

/** Sits beside the hovered event, on whichever side has room, without leaving the timeline. */
export function CalendarHoverPreview({ event, anchor, timeZone, onKeep, onLeave }: {
  event: CalendarEvent;
  anchor: HTMLElement;
  timeZone: string;
  onKeep: () => void;
  onLeave: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [position, setPosition] = useState({ left: GAP, top: GAP });

  useLayoutEffect(() => {
    const popup = ref.current, container = anchor.closest<HTMLElement>(".calendar-timeline");
    if (!popup || !container) return;
    const update = () => {
      const parent = container.getBoundingClientRect(), target = anchor.getBoundingClientRect();
      // Client rects include the app scale; offsets and styles do not.
      const zoom = parent.width / Math.max(1, container.offsetWidth);
      const right = (target.right - parent.left) / zoom + GAP;
      const left = (target.left - parent.left) / zoom - popup.offsetWidth - GAP;
      const fitsRight = right + popup.offsetWidth <= container.clientWidth - GAP;
      setPosition({
        left: clamp(fitsRight ? right : left, container.clientWidth - popup.offsetWidth),
        top: clamp((target.top - parent.top) / zoom, container.clientHeight - popup.offsetHeight),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(popup);
    return () => observer.disconnect();
  }, [anchor, event.id]);

  const { date, time } = formatEventWhen(event, timeZone);
  return (
    <section ref={ref} id="calendar-hover-preview" className="calendar-hover-preview" role="tooltip" style={position} onPointerEnter={onKeep} onPointerLeave={onLeave}>
      {event.calendarSummary ? <small>{event.calendarSummary}</small> : null}
      <h3>{event.summary || "Untitled event"}</h3>
      <p>{date}{time ? <><br />{time}</> : null}</p>
      {event.location ? <p className="calendar-preview-location">{event.location}</p> : null}
    </section>
  );
}
