export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface WorkArea extends Point, Size {}

export interface DisplayLike {
  bounds?: WorkArea;
  workArea: WorkArea;
}

export interface CalculatePetWindowBoundsOptions {
  cursorPoint: Point;
  displays: readonly DisplayLike[];
  windowSize: Size;
  margin: number;
  positionOverride?: Point;
}

export interface PetWindowBounds extends Point, Size {}

export interface VisiblePetRect extends Point, Size {}

export type PetPanelPlacement =
  | "above-left"
  | "above-right"
  | "below-left"
  | "below-right";

export interface CalculatePetPanelWindowLayoutOptions {
  anchor: Point;
  desiredWindowSize: Size;
  displays: readonly DisplayLike[];
  margin?: number;
  petSize: Size;
}

export interface PetPanelWindowLayout {
  bounds: PetWindowBounds;
  petAnchor: Point;
  petOffset: Point;
  placement: PetPanelPlacement;
  windowSize: Size;
}

export interface PetAnchorMoveOptions {
  anchor: Point;
  delta: Point;
  petSize: Size;
  displays: readonly DisplayLike[];
}

export interface CalculatePetWindowDragMoveOptions {
  currentBounds: PetWindowBounds;
  delta: Point;
  visiblePetRect?: VisiblePetRect;
  displays: readonly DisplayLike[];
}

export type PetWindowDragMove =
  | {
    kind: "window-position";
    position: Point;
  }
  | {
    kind: "visible-pet-bounds";
    bounds: PetWindowBounds;
    petAnchor: Point;
    petSize: Size;
  };

export type PetWindowOffsetMode = "compact" | "expanded";

export interface CalculatePetWindowOffsetForModeOptions {
  mode: PetWindowOffsetMode;
  windowSize: Size;
  petSize: Size;
  margin?: number;
}

export interface ResizePetWindowBoundsKeepingPetAnchorOptions {
  anchor: Point;
  nextSize: Size;
  nextOffset: Point;
  displays: readonly DisplayLike[];
}

export function resizePetWindowBoundsKeepingBottom(
  currentBounds: PetWindowBounds,
  nextSize: Size
): PetWindowBounds {
  return {
    x: currentBounds.x,
    y: currentBounds.y + currentBounds.height - nextSize.height,
    ...nextSize
  };
}

export function calculatePetWindowOffsetForMode({
  margin = 1
}: CalculatePetWindowOffsetForModeOptions): Point {
  return { x: margin, y: margin };
}

export function resizePetWindowBoundsKeepingPetAnchor({
  anchor,
  nextSize,
  nextOffset,
  displays
}: ResizePetWindowBoundsKeepingPetAnchorOptions): PetWindowBounds {
  return clampWindowBoundsToNearestDisplay({
    x: Math.round(anchor.x - nextOffset.x),
    y: Math.round(anchor.y - nextOffset.y),
    ...nextSize
  }, displays);
}

export function calculatePetWindowBounds({
  cursorPoint,
  displays,
  windowSize,
  margin,
  positionOverride
}: CalculatePetWindowBoundsOptions): PetWindowBounds {
  if (positionOverride) {
    return clampWindowBoundsToNearestDisplay({
      ...positionOverride,
      ...windowSize
    }, displays);
  }

  const display = findDisplayContainingPoint(displays, cursorPoint) ?? findNearestDisplay(displays, cursorPoint);
  const workArea = display?.workArea ?? { x: 0, y: 0, width: windowSize.width, height: windowSize.height };
  const requestedX = workArea.x + Math.max(margin, workArea.width - windowSize.width - margin);
  const requestedY = workArea.y + Math.max(margin, workArea.height - windowSize.height - margin);

  return {
    x: Math.round(clamp(requestedX, workArea.x, workArea.x + workArea.width - windowSize.width)),
    y: Math.round(clamp(requestedY, workArea.y, workArea.y + workArea.height - windowSize.height)),
    ...windowSize
  };
}

export function calculatePetPanelWindowLayout({
  anchor,
  desiredWindowSize,
  displays,
  margin = 0,
  petSize
}: CalculatePetPanelWindowLayoutOptions): PetPanelWindowLayout {
  const safePetSize = {
    width: Math.max(1, petSize.width),
    height: Math.max(1, petSize.height)
  };
  const petCenter = {
    x: anchor.x + safePetSize.width / 2,
    y: anchor.y + safePetSize.height / 2
  };
  const display = findDisplayContainingPoint(displays, petCenter)
    ?? findNearestDisplay(displays, petCenter);
  const area = readDisplayBounds(display);

  if (!area) {
    const windowSize = {
      width: Math.max(1, Math.ceil(desiredWindowSize.width)),
      height: Math.max(1, Math.ceil(desiredWindowSize.height))
    };
    const petOffset = { x: margin, y: margin };
    const bounds = {
      x: Math.round(anchor.x - petOffset.x),
      y: Math.round(anchor.y - petOffset.y),
      ...windowSize
    };

    return {
      bounds,
      petAnchor: {
        x: bounds.x + petOffset.x,
        y: bounds.y + petOffset.y
      },
      petOffset,
      placement: "below-right",
      windowSize
    };
  }

  const requestedLayout = createPetPanelLayoutForAnchor({
    anchor,
    area,
    desiredWindowSize,
    margin,
    petSize: safePetSize
  });
  if (
    isRectangleCoveredByDisplays(requestedLayout.bounds, displays)
    && isRectangleCoveredByDisplays({ ...anchor, ...safePetSize }, displays)
  ) {
    return requestedLayout;
  }

  const containedPetAnchor = {
    x: clamp(anchor.x, area.x, area.x + area.width - safePetSize.width),
    y: clamp(anchor.y, area.y, area.y + area.height - safePetSize.height)
  };

  return createPetPanelLayoutForAnchor({
    anchor: containedPetAnchor,
    area,
    desiredWindowSize,
    margin,
    petSize: safePetSize
  });
}

function createPetPanelLayoutForAnchor({
  anchor,
  area,
  desiredWindowSize,
  margin,
  petSize
}: {
  anchor: Point;
  area: WorkArea;
  desiredWindowSize: Size;
  margin: number;
  petSize: Size;
}): PetPanelWindowLayout {
  const horizontal = choosePanelAxis({
    anchor: anchor.x,
    areaStart: area.x,
    areaSize: area.width,
    desiredSize: desiredWindowSize.width,
    margin,
    petSize: petSize.width
  });
  const vertical = choosePanelAxis({
    anchor: anchor.y,
    areaStart: area.y,
    areaSize: area.height,
    desiredSize: desiredWindowSize.height,
    margin,
    petSize: petSize.height
  });
  const petOffset = {
    x: horizontal.direction === "after"
      ? margin
      : Math.max(0, horizontal.size - petSize.width - margin),
    y: vertical.direction === "after"
      ? margin
      : Math.max(0, vertical.size - petSize.height - margin)
  };
  const bounds = {
    x: Math.round(anchor.x - petOffset.x),
    y: Math.round(anchor.y - petOffset.y),
    width: horizontal.size,
    height: vertical.size
  };
  const placement = `${vertical.direction === "before" ? "above" : "below"}-${
    horizontal.direction === "before" ? "left" : "right"
  }` as PetPanelPlacement;

  return {
    bounds,
    petAnchor: {
      x: bounds.x + petOffset.x,
      y: bounds.y + petOffset.y
    },
    petOffset,
    placement,
    windowSize: {
      width: bounds.width,
      height: bounds.height
    }
  };
}

export function movePetAnchorByDelta({
  anchor,
  delta,
  petSize,
  displays
}: PetAnchorMoveOptions): Point {
  const requestedAnchor = {
    x: anchor.x + delta.x,
    y: anchor.y + delta.y
  };
  if (isRectangleCoveredByDisplays({
    ...requestedAnchor,
    width: petSize.width,
    height: petSize.height
  }, displays)) {
    return requestedAnchor;
  }
  const movementProbe = {
    x: delta.x > 0
      ? requestedAnchor.x + petSize.width - 1
      : delta.x < 0
        ? requestedAnchor.x
        : requestedAnchor.x + petSize.width / 2,
    y: delta.y > 0
      ? requestedAnchor.y + petSize.height - 1
      : delta.y < 0
        ? requestedAnchor.y
        : requestedAnchor.y + petSize.height / 2
  };
  const requestedCenter = {
    x: requestedAnchor.x + petSize.width / 2,
    y: requestedAnchor.y + petSize.height / 2
  };
  const display = findDisplayContainingPoint(displays, movementProbe)
    ?? findDisplayContainingPoint(displays, requestedCenter)
    ?? findNearestDisplay(displays, movementProbe);
  const area = readDisplayBounds(display) ?? {
    x: 0,
    y: 0,
    width: petSize.width,
    height: petSize.height
  };

  return {
    x: clamp(requestedAnchor.x, area.x, area.x + area.width - petSize.width),
    y: clamp(requestedAnchor.y, area.y, area.y + area.height - petSize.height)
  };
}

export function calculatePetWindowDragMove({
  currentBounds,
  delta,
  visiblePetRect,
  displays
}: CalculatePetWindowDragMoveOptions): PetWindowDragMove {
  if (!visiblePetRect) {
    const bounds = clampWindowBoundsToNearestDisplay({
      ...currentBounds,
      x: Math.round(currentBounds.x + delta.x),
      y: Math.round(currentBounds.y + delta.y)
    }, displays);
    return {
      kind: "window-position",
      position: {
        x: bounds.x,
        y: bounds.y
      }
    };
  }

  const petSize = {
    width: visiblePetRect.width,
    height: visiblePetRect.height
  };
  const petAnchor = movePetAnchorByDelta({
    anchor: {
      x: currentBounds.x + visiblePetRect.x,
      y: currentBounds.y + visiblePetRect.y
    },
    delta,
    petSize,
    displays
  });

  return {
    kind: "visible-pet-bounds",
    bounds: {
      ...currentBounds,
      x: Math.round(petAnchor.x - visiblePetRect.x),
      y: Math.round(petAnchor.y - visiblePetRect.y)
    },
    petAnchor,
    petSize
  };
}

export function readWindowPositionOverride(env: Record<string, string | undefined>): Point | undefined {
  const x = readFiniteEnvNumber(env.SKFIY_WINDOW_X);
  const y = readFiniteEnvNumber(env.SKFIY_WINDOW_Y);

  return x === undefined || y === undefined ? undefined : { x, y };
}

function findDisplayContainingPoint(
  displays: readonly DisplayLike[],
  point: Point
): DisplayLike | undefined {
  return displays.find((display) => {
    const area = readDisplayBounds(display);

    if (!area) {
      return false;
    }

    return (
      point.x >= area.x
      && point.x < area.x + area.width
      && point.y >= area.y
      && point.y < area.y + area.height
    );
  });
}

function findNearestDisplay(
  displays: readonly DisplayLike[],
  point: Point
): DisplayLike | undefined {
  return displays.reduce<DisplayLike | undefined>((nearest, display) => {
    if (!nearest) {
      return display;
    }

    const displayArea = readDisplayBounds(display);
    const nearestArea = readDisplayBounds(nearest);

    if (!displayArea) {
      return nearest;
    }

    if (!nearestArea) {
      return display;
    }

    return distanceToCenter(displayArea, point) < distanceToCenter(nearestArea, point)
      ? display
      : nearest;
  }, undefined);
}

function readDisplayBounds(display: DisplayLike | undefined): WorkArea | undefined {
  return display?.workArea ?? display?.bounds;
}

function isRectangleCoveredByDisplays(
  rectangle: WorkArea,
  displays: readonly DisplayLike[]
): boolean {
  if (rectangle.width <= 0 || rectangle.height <= 0) {
    return false;
  }

  const rectangleEndX = rectangle.x + rectangle.width;
  const rectangleEndY = rectangle.y + rectangle.height;
  const areas = displays
    .map((display) => readDisplayBounds(display))
    .filter((area): area is WorkArea => Boolean(area))
    .filter((area) => (
      area.x < rectangleEndX
      && area.x + area.width > rectangle.x
      && area.y < rectangleEndY
      && area.y + area.height > rectangle.y
    ));
  const xBoundaries = Array.from(new Set([
    rectangle.x,
    rectangleEndX,
    ...areas.flatMap((area) => [
      clamp(area.x, rectangle.x, rectangleEndX),
      clamp(area.x + area.width, rectangle.x, rectangleEndX)
    ])
  ])).sort((left, right) => left - right);

  for (let index = 0; index < xBoundaries.length - 1; index += 1) {
    const startX = xBoundaries[index];
    const endX = xBoundaries[index + 1];
    if (endX <= startX) continue;

    const probeX = startX + (endX - startX) / 2;
    const yIntervals = areas
      .filter((area) => probeX >= area.x && probeX < area.x + area.width)
      .map((area) => ({
        start: Math.max(rectangle.y, area.y),
        end: Math.min(rectangleEndY, area.y + area.height)
      }))
      .filter((interval) => interval.end > interval.start)
      .sort((left, right) => left.start - right.start);
    let coveredThrough = rectangle.y;

    for (const interval of yIntervals) {
      if (interval.start > coveredThrough) break;
      coveredThrough = Math.max(coveredThrough, interval.end);
      if (coveredThrough >= rectangleEndY) break;
    }

    if (coveredThrough < rectangleEndY) {
      return false;
    }
  }

  return xBoundaries.length > 1;
}

function choosePanelAxis({
  anchor,
  areaSize,
  areaStart,
  desiredSize,
  margin,
  petSize
}: {
  anchor: number;
  areaSize: number;
  areaStart: number;
  desiredSize: number;
  margin: number;
  petSize: number;
}): {
  direction: "before" | "after";
  size: number;
} {
  const safeAreaSize = Math.max(1, Math.floor(areaSize));
  const minimumSize = Math.min(safeAreaSize, Math.ceil(petSize + margin * 2));
  const requestedSize = Math.min(
    safeAreaSize,
    Math.max(minimumSize, Math.ceil(desiredSize))
  );
  const areaEnd = areaStart + safeAreaSize;
  const afterCapacity = Math.max(1, Math.floor(areaEnd - (anchor - margin)));
  const beforeCapacity = Math.max(
    1,
    Math.floor(anchor + petSize + margin - areaStart)
  );

  if (requestedSize <= afterCapacity) {
    return { direction: "after", size: requestedSize };
  }

  if (requestedSize <= beforeCapacity) {
    return { direction: "before", size: requestedSize };
  }

  return afterCapacity >= beforeCapacity
    ? { direction: "after", size: Math.min(requestedSize, afterCapacity) }
    : { direction: "before", size: Math.min(requestedSize, beforeCapacity) };
}

function clampWindowBoundsToNearestDisplay(
  bounds: PetWindowBounds,
  displays: readonly DisplayLike[]
): PetWindowBounds {
  const center = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2
  };
  const display = findDisplayContainingPoint(displays, center) ?? findNearestDisplay(displays, center);
  const area = readDisplayBounds(display);

  if (!area) {
    return bounds;
  }

  return {
    ...bounds,
    x: Math.round(clamp(bounds.x, area.x, area.x + area.width - bounds.width)),
    y: Math.round(clamp(bounds.y, area.y, area.y + area.height - bounds.height))
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}

function distanceToCenter(workArea: WorkArea, point: Point): number {
  const centerX = workArea.x + workArea.width / 2;
  const centerY = workArea.y + workArea.height / 2;
  return Math.hypot(point.x - centerX, point.y - centerY);
}

function readFiniteEnvNumber(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}
