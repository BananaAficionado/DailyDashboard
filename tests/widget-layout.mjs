import assert from "node:assert/strict";
import {
  addWidgetToLayout,
  buildDashboardEntries,
  DEFAULT_WIDGET_LAYOUT,
  DEFAULT_WIDGET_SIZES,
  dropOnWidget,
  moveWidgetBesideTarget,
  normalizeWidgetLayout,
  placeWidgetInGrid,
} from "../src/widgetLayout.ts";

const defaultOrder = DEFAULT_WIDGET_LAYOUT.order;
const defaultSizes = DEFAULT_WIDGET_SIZES;

// Layouts are normalized whenever they are saved, so that is the form the dashboard renders.
const arrange = (layout) => buildDashboardEntries(normalizeWidgetLayout(layout)).map(({ widget, size }) => ({ widget, size }));
const sizeIn = (layout, widget) => arrange(layout).find((entry) => entry.widget === widget).size;
const dropPreview = (layout, target, dragged, x) => dropOnWidget(dragged, target, sizeIn(layout, target), x, 0.6);

const stackedLayout = {
  order: defaultOrder,
  visible: ["calendar", "spotify", "weather"],
  sizes: defaultSizes,
  stacks: [["spotify", "weather"]],
};

assert.deepEqual(
  arrange(stackedLayout),
  [
    { widget: "calendar", size: "wide" },
    { widget: "spotify", size: "half" },
    { widget: "weather", size: "half" },
  ],
  "the default starts with calendar wide and Spotify/Weather sharing a 1/3 column"
);

assert.equal(
  dropPreview(stackedLayout, "calendar", "calendar", 0.5),
  null,
  "dragging a wide widget over itself does not offer a 2/3 or 1/3 resize preview"
);

assert.equal(
  dropPreview(stackedLayout, "calendar", "weather", 0.5),
  null,
  "dragging onto the centre of a 2/3 widget does not offer a split preview"
);

assert.equal(
  dropPreview(stackedLayout, "weather", "calendar", 0.5),
  null,
  "dragging onto a half-height widget does not offer a split preview"
);

const weatherRight = placeWidgetInGrid(stackedLayout, "weather", "third-right");
assert.deepEqual(weatherRight.stacks, [], "dragging a widget onto the grid pulls it out of the stacked column");
assert.deepEqual(
  arrange(weatherRight),
  [
    { widget: "calendar", size: "tall" },
    { widget: "spotify", size: "tall" },
    { widget: "weather", size: "tall" },
  ],
  "right grid drops make the dragged widget a 1/3 full-height widget"
);

const weatherCentre = placeWidgetInGrid(stackedLayout, "weather", "wide-centre");
assert.deepEqual(
  arrange(weatherCentre),
  [
    { widget: "calendar", size: "half" },
    { widget: "spotify", size: "half" },
    { widget: "weather", size: "wide" },
  ],
  "centre grid drops keep the dragged widget wide while stacking its neighbours into the remaining column"
);

const weatherLeft = placeWidgetInGrid(stackedLayout, "weather", "third-left");
assert.equal(arrange(weatherLeft)[0].widget, "weather", "left grid drops move the dragged widget to the left third");
assert.equal(arrange(weatherLeft)[0].size, "tall", "left grid drops keep the dragged widget at 1/3 width");

const threeThirdsLayout = {
  order: defaultOrder,
  visible: ["calendar", "spotify", "weather"],
  sizes: { calendar: "tall", spotify: "tall", weather: "tall", codex: "tall", terminal: "tall" },
  stacks: [],
};

assert.deepEqual(
  dropPreview(threeThirdsLayout, "weather", "calendar", 0.5),
  { type: "split", target: "weather", position: "bottom" },
  "dragging onto the centre of another full-height 1/3 widget offers a split preview"
);

const calendarAfterWeather = moveWidgetBesideTarget(threeThirdsLayout, "calendar", "weather", "after");
assert.deepEqual(
  arrange(calendarAfterWeather),
  [
    { widget: "spotify", size: "tall" },
    { widget: "weather", size: "tall" },
    { widget: "calendar", size: "tall" },
  ],
  "dragging the far-left 1/3 widget after the far-right widget bumps neighbours left"
);

const calendarBeforeWeather = moveWidgetBesideTarget(threeThirdsLayout, "calendar", "weather", "before");
assert.deepEqual(
  arrange(calendarBeforeWeather),
  [
    { widget: "spotify", size: "tall" },
    { widget: "calendar", size: "tall" },
    { widget: "weather", size: "tall" },
  ],
  "dropping before a target inserts the dragged widget and bumps the target right"
);

const weatherBeforeCalendar = moveWidgetBesideTarget(stackedLayout, "weather", "calendar", "before");
assert.deepEqual(weatherBeforeCalendar.stacks, [], "bumping out of a stacked column removes the dragged widget from its stack");
assert.deepEqual(
  arrange(weatherBeforeCalendar),
  [
    { widget: "weather", size: "tall" },
    { widget: "calendar", size: "tall" },
    { widget: "spotify", size: "tall" },
  ],
  "a stacked widget can be bumped into a normal 1/3 position"
);

const afterRemovingOneThird = {
  order: defaultOrder,
  visible: ["spotify", "weather"],
  sizes: { calendar: "tall", spotify: "tall", weather: "tall", codex: "tall", terminal: "tall" },
  stacks: [],
};
assert.deepEqual(
  arrange(afterRemovingOneThird),
  [
    { widget: "spotify", size: "wide" },
    { widget: "weather", size: "tall" },
  ],
  "two remaining 1/3 widgets repack into 2/3 + 1/3 after a removal"
);

const wideAndThird = {
  order: defaultOrder,
  visible: ["calendar", "weather"],
  sizes: { calendar: "wide", spotify: "tall", weather: "tall", codex: "tall", terminal: "tall" },
  stacks: [],
};
const threeThirds = addWidgetToLayout(wideAndThird, "spotify");
assert.deepEqual(
  arrange(threeThirds).map(({ size }) => size),
  ["tall", "tall", "tall"],
  "adding a widget to a 2/3 plus 1/3 layout gives all three a full-height third"
);
assert.deepEqual(threeThirds.stacks, [], "nothing is stacked while three widgets fit side by side");

const fourWidgets = addWidgetToLayout(threeThirds, "clock");
assert.deepEqual(
  arrange(fourWidgets).map(({ size }) => size).sort(),
  ["half", "half", "tall", "tall"],
  "a fourth widget shares a column with the far-right one"
);

const stackOnlyAfterRemoval = {
  order: defaultOrder,
  visible: ["spotify", "weather"],
  sizes: defaultSizes,
  stacks: [["spotify", "weather"]],
};
assert.deepEqual(
  arrange(stackOnlyAfterRemoval),
  [
    { widget: "spotify", size: "wide" },
    { widget: "weather", size: "tall" },
  ],
  "a lone half-height stack expands into full-height widgets when it has empty space"
);

const twoWidgetWideLayout = {
  order: defaultOrder,
  visible: ["calendar", "weather"],
  sizes: { calendar: "wide", spotify: "tall", weather: "tall", codex: "tall", terminal: "tall" },
  stacks: [],
};
const calendarShrunkLeft = placeWidgetInGrid(twoWidgetWideLayout, "calendar", "third-left");
assert.deepEqual(
  arrange(calendarShrunkLeft),
  [
    { widget: "calendar", size: "tall" },
    { widget: "weather", size: "wide" },
  ],
  "shrinking a 2/3 widget to 1/3 expands the neighbour to fill the remaining 2/3"
);

const releaseEnabledOrder = defaultOrder.filter((widget) => widget !== "codex");
for (const visible of [
  releaseEnabledOrder.slice(0, 4),
  releaseEnabledOrder.slice(0, 5),
  releaseEnabledOrder,
]) {
  const entries = arrange({
    order: defaultOrder,
    visible,
    sizes: defaultSizes,
    stacks: [],
  });
  const occupiedColumns = entries.reduce((total, entry) => total + (entry.size === "wide" ? 2 : entry.size === "full" ? 3 : entry.size === "tall" ? 1 : 0.5), 0);
  assert.equal(occupiedColumns, 3, `${visible.length} widgets stay packed into the three-column dashboard`);
  assert(entries.every((entry) => entry.size !== "wide"), `${visible.length} widgets do not retain a wide span that creates overflow`);
}

console.log("Widget layout checks passed");
