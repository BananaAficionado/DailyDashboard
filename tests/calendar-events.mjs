import assert from "node:assert/strict";
import { eventOnDay, eventStartKey, matchesSearch, meetingLink, selectedSources } from "../src/calendarEvents.ts";
import { zonedMidnight } from "../src/dates.ts";

const ids = (sources) => sources.map(({ id }) => id);
const sources = [{ id: "mine", summary: "Mine" }, { id: "team", summary: "Team", selected: true }, { id: "hidden", summary: "Hidden", selected: false }];
assert.deepEqual(ids(selectedSources(sources)), ["mine", "team"], "without a saved choice, the provider's own selection applies");
assert.deepEqual(ids(selectedSources(sources, ["hidden"])), ["hidden"], "a saved choice overrides the provider");
assert.deepEqual(ids(selectedSources(sources, [])), [], "hiding every calendar shows none, not all");
assert.deepEqual(ids(selectedSources(sources, ["old-account"])), ["mine", "team"], "choices saved for another account are ignored");

assert.equal(zonedMidnight("2026-12-23", "Australia/Melbourne").toISOString(), "2026-12-22T13:00:00.000Z", "midnight during daylight saving");
assert.equal(zonedMidnight("2026-07-01", "Australia/Melbourne").toISOString(), "2026-06-30T14:00:00.000Z", "midnight in standard time");
assert.equal(zonedMidnight("2026-11-01", "America/New_York").toISOString(), "2026-11-01T04:00:00.000Z", "midnight on the day the clocks go back");
assert.equal(zonedMidnight("2026-03-08", "America/New_York").toISOString(), "2026-03-08T05:00:00.000Z", "midnight on the day the clocks go forward");

const late = { id: "late", start: { dateTime: "2026-12-22T22:00:00Z" }, end: { dateTime: "2026-12-22T23:00:00Z" } };
assert.equal(eventStartKey(late, "Australia/Melbourne"), "2026-12-23", "events belong to the calendar's local day");
assert(eventOnDay(late, "2026-12-23", "Australia/Melbourne") && !eventOnDay(late, "2026-12-22", "Australia/Melbourne"));
const leave = { id: "leave", start: { date: "2026-12-23" }, end: { date: "2026-12-25" } };
assert.deepEqual(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"].map((day) => eventOnDay(leave, day, "UTC")), [false, true, true, false], "all-day end dates are exclusive");
assert(eventOnDay({ id: "open", start: { date: "2026-12-23" }, end: {} }, "2026-12-23", "UTC"), "an all-day event without an end lasts one day");

const event = { id: "e", start: {}, end: {} };
assert.equal(meetingLink({ ...event, hangoutLink: "https://meet.google.com/abc-defg-hij" }), "https://meet.google.com/abc-defg-hij");
assert.equal(meetingLink({ ...event, location: "Room 4", description: '<a href="https://us02web.zoom.us/j/123?pwd=a&amp;b=1">Join</a>' }), "https://us02web.zoom.us/j/123?pwd=a&b=1", "links are found in HTML notes");
assert.equal(meetingLink({ ...event, description: "https://zoom.us.example.com/j/1 https://example.com/zoom.us/" }), undefined, "lookalike hosts are not offered as meetings");
assert.equal(meetingLink(event), undefined);
assert(matchesSearch({ ...event, summary: "Design Review" }, " review ") && !matchesSearch({ ...event, summary: "Design Review" }, "standup"));

console.log("Calendar event checks passed");
