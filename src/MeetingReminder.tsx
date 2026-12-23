import { useState } from "react";
import { type CalendarEvent, formatEventTime } from "./calendarEvents";

export function MeetingReminder({ event, timeZone, onDismiss }: { event: CalendarEvent; timeZone: string; onDismiss: () => void }) {
  const [startX, setStartX] = useState<number | null>(null);
  const start = formatEventTime(event, timeZone);
  return (
    <div
      className="meeting-reminder"
      onPointerDown={(pointerEvent) => setStartX(pointerEvent.clientX)}
      onPointerUp={(pointerEvent) => {
        if (startX !== null && pointerEvent.clientX - startX < -80) {
          onDismiss();
        }
        setStartX(null);
      }}
    >
      <button className="reminder-dismiss" title="Dismiss meeting reminder" onClick={onDismiss}>×</button>
      <strong>{event.summary || "Upcoming meeting"}</strong>
      <span>{start}{event.location ? ` · ${event.location}` : ""}</span>
    </div>
  );
}
