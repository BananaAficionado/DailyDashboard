export type WidgetId = "calendar" | "clock" | "spotify" | "weather" | "aircraft" | "codex" | "terminal";
export type WidgetSize = "full" | "wide" | "tall" | "half";

type DashboardEntry = {
  widget: WidgetId;
  size: WidgetSize;
  gridColumn: string;
  gridRow: string;
};

type WidgetDropPosition = "top" | "bottom";
type WidgetBumpSide = "before" | "after";
export type GridDropMode = "third-left" | "wide-centre" | "third-right";

export type DragPreview =
  | { type: "grid"; mode: GridDropMode }
  | { type: "bump"; target: WidgetId; side: WidgetBumpSide }
  | { type: "split"; target: WidgetId; position: WidgetDropPosition }
  | null;

export type WidgetLayout = {
  order: WidgetId[];
  visible: WidgetId[];
  sizes?: Partial<Record<WidgetId, WidgetSize>>;
  stacks?: WidgetId[][];
};

// Node runs these helpers directly in tests, where Vite has not defined import.meta.env.
const env = import.meta.env ?? {};

const featureFlag = (value: unknown, defaultEnabled = true) => {
  if (value == null || value === "") return defaultEnabled;
  return String(value).toLowerCase() !== "false" && String(value) !== "0";
};

export const WIDGET_FEATURE_FLAGS: Record<WidgetId, boolean> = {
  calendar: featureFlag(env.VITE_FEATURE_WIDGET_CALENDAR),
  clock: featureFlag(env.VITE_FEATURE_WIDGET_CLOCK),
  spotify: featureFlag(env.VITE_FEATURE_WIDGET_SPOTIFY),
  weather: featureFlag(env.VITE_FEATURE_WIDGET_WEATHER),
  aircraft: featureFlag(env.VITE_FEATURE_WIDGET_AIRCRAFT),
  codex: featureFlag(env.VITE_FEATURE_WIDGET_CODEX, false),
  terminal: featureFlag(env.VITE_FEATURE_WIDGET_TERMINAL),
};

export const DEFAULT_WIDGET_SIZES: Record<WidgetId, WidgetSize> = {
  calendar: "wide",
  clock: "tall",
  spotify: "half",
  weather: "half",
  aircraft: "tall",
  codex: "tall",
  terminal: "tall",
};

export const DEFAULT_WIDGET_LAYOUT: WidgetLayout = {
  order: ["calendar", "clock", "spotify", "weather", "aircraft", "codex", "terminal"],
  visible: ["calendar", "spotify", "weather"],
  sizes: DEFAULT_WIDGET_SIZES,
  stacks: [["spotify", "weather"]],
};

export function normalizeWidgetLayout(layout?: WidgetLayout): WidgetLayout {
  const order = (layout?.order || DEFAULT_WIDGET_LAYOUT.order).filter(isEnabledWidgetId);
  const legacyLayout = Boolean(layout) && !layout?.order?.includes("calendar");
  const visible = (layout?.visible || DEFAULT_WIDGET_LAYOUT.visible).filter(isEnabledWidgetId);
  if (legacyLayout && !visible.includes("calendar")) {
    visible.unshift("calendar");
  }
  const enabledDefaults = DEFAULT_WIDGET_LAYOUT.order.filter(isEnabledWidgetId);
  const withMissing = [...order, ...enabledDefaults.filter((widget) => !order.includes(widget))];
  const visibleWithOrder = withMissing.filter((widget) => visible.includes(widget));
  const sizes = withMissing.reduce<Partial<Record<WidgetId, WidgetSize>>>((next, widget) => {
    const size = layout?.sizes?.[widget];
    next[widget] = isWidgetSize(size) ? size : DEFAULT_WIDGET_SIZES[widget];
    return next;
  }, {});
  const normalizedVisible = layout ? visibleWithOrder : DEFAULT_WIDGET_LAYOUT.visible.filter(isEnabledWidgetId);
  const stacks = packWidgetStacks(withMissing, normalizedVisible, layout?.stacks || DEFAULT_WIDGET_LAYOUT.stacks, sizes);
  return {
    order: withMissing.slice(0, enabledDefaults.length),
    visible: normalizedVisible,
    sizes,
    stacks,
  };
}

export function buildDashboardEntries(layout: WidgetLayout): DashboardEntry[] {
  const visible = layout.order.filter((widget) => layout.visible.includes(widget));
  const stacks = cleanWidgetStacks(layout.stacks, visible);
  const stackedWidgets = new Set(stacks.flat());
  const groups: WidgetId[][] = [];

  visible.forEach((widget) => {
    if (stackedWidgets.has(widget)) {
      const stack = stacks.find((pair) => pair.includes(widget));
      if (stack && stack[0] === widget) {
        groups.push(stack);
      }
      return;
    }
    groups.push([widget]);
  });

  if (!groups.length) {
    return [];
  }
  const requestedWide = (widget: WidgetId) => layout.sizes?.[widget] === "wide";
  const singleEntry = (widget: WidgetId, size: WidgetSize, column: number, row = 1): DashboardEntry => ({
    widget,
    size,
    gridColumn: size === "full" ? "1 / -1" : size === "wide" ? `${column} / span 2` : String(column),
    gridRow: size === "half" ? String(row) : "1 / span 2",
  });
  const stackedEntries = (group: WidgetId[], column: number) => (
    group.map((widget, index) => singleEntry(widget, "half", column, index + 1))
  );

  if (groups.length === 1 && groups[0].length === 1) {
    return [singleEntry(groups[0][0], "full", 1)];
  }
  if (groups.length === 1 && groups[0].length === 2) {
    return [
      singleEntry(groups[0][0], "wide", 1),
      singleEntry(groups[0][1], "tall", 3),
    ];
  }
  if (groups.length === 2 && groups.every((group) => group.length === 1)) {
    const requestedWideIndex = groups.findIndex((group) => requestedWide(group[0]));
    const wideIndex = requestedWideIndex === -1 ? 0 : requestedWideIndex;
    return groups.map((group, index) => (
      index === wideIndex
        ? singleEntry(group[0], "wide", index === 0 ? 1 : 2)
        : singleEntry(group[0], "tall", index === 0 ? 1 : 3)
    ));
  }
  if (groups.length === 2 && groups.some((group) => group.length === 2) && groups.some((group) => group.length === 1)) {
    return groups.flatMap((group, index) => (
      group.length === 2
        ? stackedEntries(group, index === 0 ? 1 : 3)
        : [singleEntry(group[0], "wide", index === 0 ? 1 : 2)]
    ));
  }

  return groups.flatMap((group, index) => (
    group.length === 2
      ? stackedEntries(group, index + 1)
      : [singleEntry(group[0], "tall", index + 1)]
  ));
}

export function addWidgetToLayout(layout: WidgetLayout, widget: WidgetId): WidgetLayout {
  if (layout.visible.includes(widget)) {
    return normalizeWidgetLayout(layout);
  }
  const visible = [...layout.visible, widget];
  const activeBefore = buildDashboardEntries(layout);
  const stacks = cleanWidgetStacks(layout.stacks, visible);

  const wideEntry = activeBefore.find((entry) => entry.size === "wide");
  const tallEntry = activeBefore.find((entry) => entry.size === "tall");
  if (activeBefore.length === 2 && wideEntry && tallEntry) {
    const sizes = { ...layout.sizes };
    [...layout.visible, widget].forEach((item) => {
      sizes[item] = "tall";
    });
    return normalizeWidgetLayout({ ...layout, visible, sizes, stacks: [] });
  }

  const isThreeFullHeightThirds = activeBefore.length === 3 && activeBefore.every((entry) => entry.size === "tall");
  if (isThreeFullHeightThirds) {
    const farRight = activeBefore[activeBefore.length - 1].widget;
    return stackWidgets({ ...layout, visible, stacks }, farRight, widget, "bottom");
  }

  return normalizeWidgetLayout({ ...layout, visible, stacks });
}

export function placeWidgetInGrid(layout: WidgetLayout, dragged: WidgetId, mode: GridDropMode): WidgetLayout {
  const visible = Array.from(new Set([...layout.visible, dragged])).filter(isWidgetId);
  const remainingVisible = visible.filter((widget) => widget !== dragged);
  const remainingOrder = layout.order.filter((widget) => widget !== dragged);
  const orderedRemaining = remainingOrder.filter((widget) => remainingVisible.includes(widget));
  const insertIndex = mode === "third-left" ? 0 : mode === "third-right" ? orderedRemaining.length : Math.min(1, orderedRemaining.length);
  const visibleOrder = [
    ...orderedRemaining.slice(0, insertIndex),
    dragged,
    ...orderedRemaining.slice(insertIndex),
  ];
  const order = [
    ...visibleOrder,
    ...DEFAULT_WIDGET_LAYOUT.order.filter((widget) => !visibleOrder.includes(widget)),
  ];
  const sizes = { ...layout.sizes };
  visibleOrder.forEach((widget) => {
    if (widget === dragged) {
      sizes[widget] = mode === "wide-centre" ? "wide" : "tall";
      return;
    }
    sizes[widget] = mode !== "wide-centre" && visibleOrder.length === 2 ? "wide" : "tall";
  });

  return normalizeWidgetLayout({
    ...layout,
    order,
    visible: visibleOrder,
    sizes,
    stacks: cleanWidgetStacks(layout.stacks, remainingVisible),
  });
}

export function moveWidgetBesideTarget(layout: WidgetLayout, dragged: WidgetId, target: WidgetId, side: WidgetBumpSide): WidgetLayout {
  const visible = Array.from(new Set([...layout.visible, dragged, target])).filter(isWidgetId);
  const remainingVisible = visible.filter((widget) => widget !== dragged);
  const remainingOrder = layout.order.filter((widget) => widget !== dragged);
  const orderedRemaining = remainingOrder.filter((widget) => remainingVisible.includes(widget));
  const targetStack = cleanWidgetStacks(layout.stacks, remainingVisible).find((stack) => stack.includes(target));
  const targetIndexes = targetStack
    ? targetStack.map((widget) => orderedRemaining.indexOf(widget)).filter((index) => index >= 0)
    : [orderedRemaining.indexOf(target)];
  const fallbackIndex = side === "before" ? 0 : orderedRemaining.length;
  const insertIndex = targetIndexes.length
    ? side === "before" ? Math.min(...targetIndexes) : Math.max(...targetIndexes) + 1
    : fallbackIndex;
  const visibleOrder = [
    ...orderedRemaining.slice(0, insertIndex),
    dragged,
    ...orderedRemaining.slice(insertIndex),
  ];
  const sizes = { ...layout.sizes };
  visibleOrder.forEach((widget) => {
    sizes[widget] = "tall";
  });

  return normalizeWidgetLayout({
    ...layout,
    order: [
      ...visibleOrder,
      ...DEFAULT_WIDGET_LAYOUT.order.filter((widget) => !visibleOrder.includes(widget)),
    ],
    visible: visibleOrder,
    sizes,
    stacks: cleanWidgetStacks(layout.stacks, remainingVisible),
  });
}

export function stackWidgets(layout: WidgetLayout, target: WidgetId, dragged: WidgetId, position: WidgetDropPosition): WidgetLayout {
  const visible = Array.from(new Set([...layout.visible, target, dragged])).filter(isWidgetId);
  const pair: WidgetId[] = position === "top" ? [dragged, target] : [target, dragged];
  const orderWithoutDragged = layout.order.filter((widget) => widget !== dragged);
  const targetIndex = orderWithoutDragged.indexOf(target);
  const order = targetIndex === -1
    ? [...orderWithoutDragged, dragged]
    : [
        ...orderWithoutDragged.slice(0, targetIndex),
        ...pair,
        ...orderWithoutDragged.slice(targetIndex + 1).filter((widget) => !pair.includes(widget)),
      ];
  const stacks = cleanWidgetStacks(layout.stacks, visible)
    .filter((stack) => !stack.includes(target) && !stack.includes(dragged));
  stacks.push(pair);
  return normalizeWidgetLayout({ ...layout, order, visible, stacks });
}

/** Where a widget would land when dropped on another. `x` and `y` are 0–1 across the target. */
export function dropOnWidget(dragged: WidgetId, target: WidgetId, targetSize: WidgetSize, x: number, y: number): DragPreview {
  if (target === dragged) return null;
  if (x < 0.26) return { type: "bump", target, side: "before" };
  if (x > 0.74) return { type: "bump", target, side: "after" };
  if (targetSize !== "tall") return null;
  return { type: "split", target, position: y < 0.5 ? "top" : "bottom" };
}

export function cleanWidgetStacks(stacks: WidgetId[][] | undefined, visible: WidgetId[]) {
  const visibleSet = new Set(visible);
  const used = new Set<WidgetId>();
  return (stacks || [])
    .map((stack) => stack.filter((widget): widget is WidgetId => isWidgetId(widget) && visibleSet.has(widget)))
    .filter((stack) => stack.length === 2)
    .filter((stack) => {
      if (stack.some((widget) => used.has(widget))) {
        return false;
      }
      stack.forEach((widget) => used.add(widget));
      return true;
    });
}

function packWidgetStacks(
  order: WidgetId[],
  visible: WidgetId[],
  stacks: WidgetId[][] | undefined,
  sizes?: Partial<Record<WidgetId, WidgetSize>>,
) {
  const packed = cleanWidgetStacks(stacks, visible);
  const visibleInOrder = order.filter((widget) => visible.includes(widget));

  if (visibleInOrder.length === 3 && packed.length === 0) {
    const wide = visibleInOrder.filter((widget) => sizes?.[widget] === "wide");
    const neighbours = visibleInOrder.filter((widget) => widget !== wide[0]);
    if (wide.length === 1 && neighbours.length === 2) {
      packed.push(neighbours);
    }
  }

  while (visibleInOrder.length - packed.length > 3) {
    const stacked = new Set(packed.flat());
    const singles = visibleInOrder.filter((widget) => !stacked.has(widget));
    if (singles.length < 2) {
      break;
    }
    packed.push(singles.slice(-2));
  }

  return packed;
}

export function isWidgetId(value: unknown): value is WidgetId {
  return DEFAULT_WIDGET_LAYOUT.order.includes(value as WidgetId);
}

function isEnabledWidgetId(value: unknown): value is WidgetId {
  return isWidgetId(value) && WIDGET_FEATURE_FLAGS[value];
}

export function isWidgetSize(value: unknown): value is WidgetSize {
  return value === "full" || value === "wide" || value === "tall" || value === "half";
}

export const WIDGET_LABELS: Record<WidgetId, string> = {
  calendar: "Calendar",
  clock: "Clock",
  spotify: "Spotify",
  weather: "Weather",
  aircraft: "Live Aircraft",
  codex: "Codex",
  terminal: "Command Line",
};
