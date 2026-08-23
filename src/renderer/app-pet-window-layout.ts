import type { CSSProperties } from "react";

import type { VisiblePetRect } from "./app-types";

export type PetPanelPlacement =
  | "above-left"
  | "above-right"
  | "below-left"
  | "below-right";

export interface PetWindowLayout {
  placement: PetPanelPlacement;
  petOffset: { x: number; y: number };
  windowSize: { width: number; height: number };
}

export interface PetWindowModeMeasurement {
  visiblePetRect?: VisiblePetRect;
  panelSize?: { width: number; height: number };
}

type PetWindowLayoutStyle = CSSProperties & Record<`--${string}`, string>;

export function readPetWindowModeMeasurement(
  pet: HTMLElement | null,
  panel: HTMLElement | null
): PetWindowModeMeasurement {
  const visiblePetRect = readPositiveDomRect(pet?.getBoundingClientRect());
  const panelRect = readPositiveDomRect(panel?.getBoundingClientRect());
  const preferredPanelWidth = panel
    ? readPositiveNumber(Number(panel.dataset.panelPreferredWidth))
    : 0;
  const panelWidth = Math.max(
    panelRect?.width ?? 0,
    readPositiveNumber(panel?.scrollWidth),
    preferredPanelWidth
  );
  const panelHeight = Math.max(panelRect?.height ?? 0, readPositiveNumber(panel?.scrollHeight));

  return {
    ...(visiblePetRect ? { visiblePetRect } : {}),
    ...(panelWidth > 0 && panelHeight > 0
      ? { panelSize: { width: panelWidth, height: panelHeight } }
      : {})
  };
}

export function createPetWindowLayoutStyle(
  layout: PetWindowLayout
): PetWindowLayoutStyle {
  return {
    "--pet-offset-x": `${layout.petOffset.x}px`,
    "--pet-offset-y": `${layout.petOffset.y}px`,
    "--pet-window-width": `${layout.windowSize.width}px`,
    "--pet-window-height": `${layout.windowSize.height}px`
  };
}

function readPositiveDomRect(rect: DOMRect | undefined): VisiblePetRect | undefined {
  if (!rect) return undefined;

  const x = readFiniteNumber(rect.x);
  const y = readFiniteNumber(rect.y);
  const width = readPositiveNumber(rect.width);
  const height = readPositiveNumber(rect.height);

  return x === undefined || y === undefined || width === 0 || height === 0
    ? undefined
    : { x, y, width, height };
}

function readFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readPositiveNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}
