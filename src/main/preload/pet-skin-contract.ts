export interface PetAnimationState {
  row: number;
  frames: number;
  frameMs: number;
}

export interface PetSkinManifest {
  displayName: string;
  slug: string;
  asset: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  source: "custom-user";
  rendering?: {
    mode: "sprite-atlas" | "animated-raster";
    ambientMotion?: boolean;
    failureShake?: boolean;
  };
  layout?: {
    hitboxWidth: number;
    hitboxHeight: number;
    visualScale?: number;
  };
  states: Record<string, PetAnimationState>;
}

export interface PetSkinState {
  selectedSkinId: string;
  installedSkin: PetSkinManifest | null;
}

export type PetSkinBlockedReason =
  | "invalid-source"
  | "too-large"
  | "unsupported-format"
  | "source-selection-failed"
  | "unknown-preview"
  | "stale-preview"
  | "write-failed"
  | "selection-unavailable";

export interface PetSkinBlockedResult {
  result: "blocked";
  reason: PetSkinBlockedReason;
  message: string;
}

export type BeginPetSkinImportResult =
  | { result: "cancelled" }
  | { result: "preview-ready"; previewId: string; manifest: PetSkinManifest }
  | PetSkinBlockedResult;

export type ConfirmPetSkinImportResult =
  | { result: "imported"; state: PetSkinState }
  | PetSkinBlockedResult;

export type CancelPetSkinImportResult =
  | { result: "cancelled" }
  | PetSkinBlockedResult;

export type SelectPetSkinResult =
  | { result: "selected"; state: PetSkinState }
  | PetSkinBlockedResult;

export type ResetPetSkinResult =
  | { result: "reset"; state: PetSkinState }
  | PetSkinBlockedResult;

const DEFAULT_PET_SKIN_ID = "skfiy-black-cat";
const PET_SKIN_STATE_NAMES = [
  "idle",
  "running-right",
  "running-left",
  "waving",
  "jumping",
  "failed",
  "waiting",
  "running",
  "review"
] as const;
const PET_SKIN_BLOCKED_REASONS = new Set<PetSkinBlockedReason>([
  "invalid-source",
  "too-large",
  "unsupported-format",
  "source-selection-failed",
  "unknown-preview",
  "stale-preview",
  "write-failed",
  "selection-unavailable"
]);
const PET_SKIN_BLOCKED_MESSAGES: Record<PetSkinBlockedReason, string> = {
  "invalid-source": "无法验证此皮肤文件，请选择有效的本地图像。",
  "too-large": "皮肤图片超过 16 MB，请选择更小的文件。",
  "unsupported-format": "不支持此图片格式，请选择 PNG、GIF、SVG 或单扫描基线 JPEG。",
  "source-selection-failed": "无法打开本地图片选择器，请重试。",
  "unknown-preview": "皮肤预览已失效，请重新选择本地图片。",
  "stale-preview": "皮肤预览已过期，请重新选择本地图片。",
  "write-failed": "无法在本机保存皮肤，请检查磁盘后重试。",
  "selection-unavailable": "此皮肤当前不可用。"
};

export function readPetSkinManifest(value: unknown): PetSkinManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const manifest = value as Record<string, unknown>;
  const displayName = typeof manifest.displayName === "string"
    ? manifest.displayName.trim()
    : "";
  const slug = typeof manifest.slug === "string" ? manifest.slug.trim() : "";
  const asset = typeof manifest.asset === "string" ? manifest.asset.trim() : "";
  const columns = manifest.columns;
  const rows = manifest.rows;
  if (
    !displayName
    || displayName.length > 160
    || !/^[a-zA-Z0-9._-]{1,128}$/.test(slug)
    || !isSafeRendererPetSkinAsset(asset)
    || manifest.source !== "custom-user"
    || !isBoundedPositiveInteger(manifest.frameWidth, 4_096)
    || !isBoundedPositiveInteger(manifest.frameHeight, 4_096)
    || !isBoundedPositiveInteger(columns, 64)
    || !isBoundedPositiveInteger(rows, 64)
  ) {
    return null;
  }

  const rendering = readPetSkinRendering(manifest.rendering);
  if (manifest.rendering !== undefined && !rendering) return null;
  const layout = readPetSkinLayout(manifest.layout);
  if (manifest.layout !== undefined && !layout) return null;
  if (!manifest.states || typeof manifest.states !== "object" || Array.isArray(manifest.states)) {
    return null;
  }

  const states: Record<string, PetAnimationState> = {};
  for (const stateName of PET_SKIN_STATE_NAMES) {
    const state = readPetAnimationState(
      (manifest.states as Record<string, unknown>)[stateName],
      Number(columns),
      Number(rows)
    );
    if (!state) return null;
    states[stateName] = state;
  }

  return {
    displayName,
    slug,
    asset,
    frameWidth: Number(manifest.frameWidth),
    frameHeight: Number(manifest.frameHeight),
    columns: Number(columns),
    rows: Number(rows),
    source: "custom-user",
    ...(rendering ? { rendering } : {}),
    ...(layout ? { layout } : {}),
    states
  };
}

export function readPetSkinState(value: unknown): PetSkinState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state = value as Record<string, unknown>;
  const selectedSkinId = readPetSkinIdentifier(state.selectedSkinId);
  const installedSkin = state.installedSkin === null
    ? null
    : readPetSkinManifest(state.installedSkin);
  if (
    !selectedSkinId
    || (state.installedSkin !== null && !installedSkin)
    || (selectedSkinId !== DEFAULT_PET_SKIN_ID && selectedSkinId !== installedSkin?.slug)
  ) return null;
  return { selectedSkinId, installedSkin };
}

export function readBeginPetSkinImportResult(value: unknown): BeginPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "cancelled") return { result: "cancelled" };
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const previewId = readPetSkinIdentifier(result.previewId);
  const manifest = readPetSkinManifest(result.manifest);
  return result.result === "preview-ready" && previewId && manifest
    ? { result: "preview-ready", previewId, manifest }
    : null;
}

export function readConfirmPetSkinImportResult(value: unknown): ConfirmPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "imported" && state ? { result: "imported", state } : null;
}

export function readCancelPetSkinImportResult(value: unknown): CancelPetSkinImportResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "cancelled") return { result: "cancelled" };
  return result.result === "blocked" ? readPetSkinBlockedResult(result) : null;
}

export function readSelectPetSkinResult(value: unknown): SelectPetSkinResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "selected" && state ? { result: "selected", state } : null;
}

export function readResetPetSkinResult(value: unknown): ResetPetSkinResult | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as Record<string, unknown>;
  if (result.result === "blocked") return readPetSkinBlockedResult(result);
  const state = readPetSkinState(result.state);
  return result.result === "reset" && state ? { result: "reset", state } : null;
}

export function createPetSkinBlockedResult(reason: PetSkinBlockedReason): PetSkinBlockedResult {
  return { result: "blocked", reason, message: PET_SKIN_BLOCKED_MESSAGES[reason] };
}

export function createDefaultPetSkinState(): PetSkinState {
  return { selectedSkinId: DEFAULT_PET_SKIN_ID, installedSkin: null };
}

export function readPetSkinIdentifier(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = value.trim();
  return /^[a-zA-Z0-9._-]{1,128}$/.test(normalized) ? normalized : "";
}

function readPetAnimationState(
  value: unknown,
  columns: number,
  rows: number
): PetAnimationState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const state = value as Record<string, unknown>;
  if (
    !Number.isInteger(state.row)
    || Number(state.row) < 0
    || Number(state.row) >= rows
    || !isBoundedPositiveInteger(state.frames, columns)
    || !isBoundedPositiveInteger(state.frameMs, 60_000)
  ) {
    return null;
  }
  return {
    row: Number(state.row),
    frames: Number(state.frames),
    frameMs: Number(state.frameMs)
  };
}

function readPetSkinRendering(value: unknown): PetSkinManifest["rendering"] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rendering = value as Record<string, unknown>;
  if (
    rendering.mode !== "sprite-atlas"
    && rendering.mode !== "animated-raster"
  ) return null;
  if (
    rendering.ambientMotion !== undefined
    && typeof rendering.ambientMotion !== "boolean"
  ) return null;
  if (
    rendering.failureShake !== undefined
    && typeof rendering.failureShake !== "boolean"
  ) return null;
  return {
    mode: rendering.mode,
    ...(typeof rendering.ambientMotion === "boolean"
      ? { ambientMotion: rendering.ambientMotion }
      : {}),
    ...(typeof rendering.failureShake === "boolean"
      ? { failureShake: rendering.failureShake }
      : {})
  };
}

function readPetSkinLayout(value: unknown): PetSkinManifest["layout"] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const layout = value as Record<string, unknown>;
  if (
    !isBoundedPositiveInteger(layout.hitboxWidth, 4_096)
    || !isBoundedPositiveInteger(layout.hitboxHeight, 4_096)
    || (layout.visualScale !== undefined && !isPositiveNumber(layout.visualScale))
  ) return null;
  return {
    hitboxWidth: Number(layout.hitboxWidth),
    hitboxHeight: Number(layout.hitboxHeight),
    ...(typeof layout.visualScale === "number" ? { visualScale: layout.visualScale } : {})
  };
}

function readPetSkinBlockedResult(value: Record<string, unknown>): PetSkinBlockedResult | null {
  const reason = value.reason;
  return typeof reason === "string" && PET_SKIN_BLOCKED_REASONS.has(reason as PetSkinBlockedReason)
    ? createPetSkinBlockedResult(reason as PetSkinBlockedReason)
    : null;
}

function isSafeRendererPetSkinAsset(value: string): boolean {
  try {
    const assetUrl = new URL(value);
    return assetUrl.protocol === "file:"
      && assetUrl.hostname === ""
      && assetUrl.username === ""
      && assetUrl.password === "";
  } catch {
    return false;
  }
}

function isBoundedPositiveInteger(value: unknown, maximum: number): boolean {
  return isPositiveInteger(value) && Number(value) <= maximum;
}

function isPositiveInteger(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) > 0;
}

function isPositiveNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
