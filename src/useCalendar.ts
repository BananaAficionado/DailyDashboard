import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { selectedSources, type CalendarEvent, type CalendarSource } from "./calendarEvents";
import { calendarViewDays, type CalendarViewMode } from "./calendarLayout";
import { loadGoogleEvents, loadMicrosoftEvents } from "./calendarProviders";
import { addDays, dateFromKey, dateKeyInTimeZone, startOfDay } from "./dates";
import { normalizeIcalCalendarUrl, parseIcalendarFeed } from "./icalFeed";
import { mockCalendarEvents, mockCalendarSources } from "./mocks";
import { isMockMode, isTauri } from "./platform";
import type { StoredSettings } from "./settings";
import type { Accounts } from "./useAccounts";
import { useLocalClock } from "./useLocalClock";

async function fetchIcalFeed(url: string, signal: AbortSignal) {
  if (isTauri()) return invoke<string>("fetch_icalendar", { url });
  const response = await fetch(url, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error(`iCalendar feed returned HTTP ${response.status}`);
  return response.text();
}

/** Calendar data plus the visible date range, which follows today until the user browses elsewhere. */
export function useCalendar({ settings, viewMode, timeZone, ready, accounts, onError }: {
  settings: StoredSettings;
  viewMode: CalendarViewMode;
  timeZone: string;
  ready: boolean;
  accounts: Accounts;
  onError: (error: unknown) => void;
}) {
  const { now, refresh: refreshClock } = useLocalClock(timeZone);
  const today = dateKeyInTimeZone(now, timeZone);
  const [browsedDate, setBrowsedDate] = useState<Date | null>(null);
  const date = useMemo(() => browsedDate || dateFromKey(today), [browsedDate, today]);
  const days = useMemo(() => calendarViewDays(date, viewMode), [date, viewMode]);

  const [loadedEvents, setLoadedEvents] = useState<CalendarEvent[]>([]);
  const [sources, setSources] = useState<CalendarSource[]>([]);
  const { calendarId = "primary" } = settings;
  // Saving any setting copies this list, so compare its contents before refetching.
  const selectionKey = JSON.stringify(settings.selectedCalendarIds);
  const selectedIds = useMemo<string[] | undefined>(() => selectionKey && JSON.parse(selectionKey), [selectionKey]);
  const feedUrl = normalizeIcalCalendarUrl(settings.icalCalendarUrl);
  const { clients, ensureToken } = accounts;
  const { google: googleToken, microsoft: microsoftToken } = accounts.tokens;

  const load = useCallback(async (signal: AbortSignal) => {
    const publish = (events: CalendarEvent[], nextSources?: CalendarSource[]) => {
      if (signal.aborted) return;
      if (nextSources) setSources(nextSources);
      setLoadedEvents(events);
    };
    const onSources = (next: CalendarSource[]) => { if (!signal.aborted) setSources(next); };

    if (isMockMode()) return publish(mockCalendarEvents(), mockCalendarSources());
    if (feedUrl) {
      const { source, events } = parseIcalendarFeed(await fetchIcalFeed(feedUrl, signal), feedUrl, days);
      return publish(events, [source]);
    }

    const microsoft = await ensureToken("microsoft", microsoftToken);
    if (signal.aborted) return;
    if (microsoft && clients.microsoft.id) {
      return publish(await loadMicrosoftEvents({ accessToken: microsoft.accessToken, days, timeZone, selectedIds, signal, onSources }));
    }
    const google = await ensureToken("google", googleToken);
    if (signal.aborted) return;
    if (google && clients.google.id) {
      return publish(await loadGoogleEvents({ accessToken: google.accessToken, days, timeZone, selectedIds, signal, onSources }, calendarId));
    }
    publish([], []);
  }, [calendarId, clients, days, ensureToken, feedUrl, googleToken, microsoftToken, selectedIds, timeZone]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let pending = false, lastCompleted = -Infinity, retry: number | undefined;
    const refresh = async () => {
      const elapsed = Date.now() - lastCompleted;
      if (controller.signal.aborted || pending || (elapsed >= 0 && elapsed < 5_000)) return;
      pending = true;
      window.clearTimeout(retry);
      try {
        await load(controller.signal);
        lastCompleted = Date.now();
      } catch (error) {
        if (!controller.signal.aborted) {
          onError(error);
          retry = window.setTimeout(refresh, 60_000);
        }
      } finally { pending = false; }
    };
    const resume = () => {
      // A new local day will re-render and request its new range. Do not start
      // an obsolete-range request from the previous render's event listener.
      if (dateKeyInTimeZone(new Date(), timeZone) === today) void refresh();
    };
    const visible = () => { if (document.visibilityState === "visible") resume(); };
    void refresh();
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load, onError, ready, timeZone, today]);

  const activeIds = useMemo(() => new Set(selectedSources(sources, selectedIds).map((source) => source.id)), [sources, selectedIds]);
  const events = useMemo(() => loadedEvents.filter((event) => !event.calendarId || activeIds.has(event.calendarId)), [loadedEvents, activeIds]);

  return {
    now,
    days,
    events,
    sources,
    activeIds,
    goToToday: () => { refreshClock(); setBrowsedDate(null); },
    goToDate: (next: Date) => setBrowsedDate(startOfDay(next)),
    step: (direction: 1 | -1) => setBrowsedDate(addDays(date, direction * (viewMode === "day" ? 1 : 7))),
  };
}

export type Calendar = ReturnType<typeof useCalendar>;
