import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PetSkinSettingsPanel } from "./app-components";
import {
  DEFAULT_PET_SKIN_ID,
  PET_ATLAS,
  type PetAtlas
} from "./pet-atlas";

const INSTALLED_SKIN: PetAtlas = {
  ...PET_ATLAS,
  displayName: "本地像素猫",
  slug: "local-pixel-cat",
  asset: "file:///Users/tester/Library/Application%20Support/skfiy/skins/local/origin.png",
  assetUrl: "file:///Users/tester/Library/Application%20Support/skfiy/skins/local/origin.png",
  source: "custom-user"
};

function createCallbacks() {
  return {
    onSelectCandidate: vi.fn(),
    onBeginImport: vi.fn(),
    onApplyPreview: vi.fn(),
    onCancelPreview: vi.fn(),
    onReset: vi.fn()
  };
}

describe("PetSkinSettingsPanel", () => {
  it("renders an accessible native skin chooser and local-only import guidance", () => {
    const callbacks = createCallbacks();

    render(
      <PetSkinSettingsPanel
        activeAtlas={PET_ATLAS}
        installedAtlas={INSTALLED_SKIN}
        previewAtlas={null}
        busy={false}
        feedback={null}
        {...callbacks}
      />
    );

    const panel = screen.getByLabelText("Pet skin 设置");
    const choices = within(panel).getByRole("radiogroup", { name: "皮肤候选" });
    const defaultChoice = within(choices).getByRole("radio", { name: /默认黑猫/ });
    const localChoice = within(choices).getByRole("radio", { name: /本地像素猫/ });

    expect(defaultChoice).toBeChecked();
    expect(localChoice).not.toBeChecked();
    expect(within(panel).getByText(/当前.*skfiy black cat/i)).toBeInTheDocument();
    expect(within(panel).getByText(/PNG.*GIF.*SVG.*JPEG/i)).toBeInTheDocument();
    expect(within(panel).getByText(/16 MB/)).toBeInTheDocument();
    expect(within(panel).getByText(/仅保存在本机/)).toBeInTheDocument();
    expect(within(panel).getByText(/有权使用/)).toBeInTheDocument();

    fireEvent.click(localChoice);
    expect(callbacks.onSelectCandidate).toHaveBeenCalledWith(INSTALLED_SKIN.slug);
    expect(callbacks.onApplyPreview).not.toHaveBeenCalled();

    fireEvent.click(within(panel).getByRole("button", { name: "选择本地图片" }));
    expect(callbacks.onBeginImport).toHaveBeenCalledTimes(1);
  });

  it("keeps preview artwork separate and exposes explicit apply, cancel, and reset actions", () => {
    const callbacks = createCallbacks();

    render(
      <PetSkinSettingsPanel
        activeAtlas={PET_ATLAS}
        installedAtlas={INSTALLED_SKIN}
        previewAtlas={INSTALLED_SKIN}
        busy={false}
        feedback={{ kind: "status", message: "图片验证通过。" }}
        {...callbacks}
      />
    );

    const panel = screen.getByLabelText("Pet skin 设置");
    const preview = within(panel).getByRole("img", { name: "皮肤预览" });
    const artwork = preview.querySelector(`[data-pet-artwork="${INSTALLED_SKIN.slug}"]`);

    expect(panel).toHaveAttribute("data-active-skin", DEFAULT_PET_SKIN_ID);
    expect(panel).toHaveAttribute("data-preview-skin", INSTALLED_SKIN.slug);
    expect(preview).toHaveAttribute("data-pet-skin", INSTALLED_SKIN.slug);
    expect(within(panel).getByText("预览中，尚未应用")).toBeInTheDocument();
    expect(artwork).toHaveAttribute("data-atlas-state", "idle");
    expect(artwork).toHaveAttribute("data-frame-count", "6");
    expect(artwork?.getAttribute("style")).toContain(INSTALLED_SKIN.assetUrl);

    fireEvent.click(within(panel).getByRole("button", { name: "应用并保存" }));
    fireEvent.click(within(panel).getByRole("button", { name: "取消预览" }));
    fireEvent.click(within(panel).getByRole("button", { name: "恢复默认外观" }));

    expect(callbacks.onApplyPreview).toHaveBeenCalledTimes(1);
    expect(callbacks.onCancelPreview).toHaveBeenCalledTimes(1);
    expect(callbacks.onReset).toHaveBeenCalledTimes(1);
    expect(within(panel).getByText(/不会删除已导入皮肤/)).toBeInTheDocument();
    expect(within(panel).getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(within(panel).getByRole("status")).toHaveTextContent("图片验证通过。");
  });

  it("announces errors and prevents duplicate interaction while busy", () => {
    const callbacks = createCallbacks();

    const { rerender } = render(
      <PetSkinSettingsPanel
        activeAtlas={PET_ATLAS}
        installedAtlas={INSTALLED_SKIN}
        previewAtlas={INSTALLED_SKIN}
        busy={true}
        feedback={{ kind: "error", message: "图片内容无效。" }}
        {...callbacks}
      />
    );

    const panel = screen.getByLabelText("Pet skin 设置");
    expect(within(panel).getByRole("alert")).toHaveTextContent("图片内容无效。");
    for (const radio of within(panel).getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
    for (const button of within(panel).getAllByRole("button")) {
      expect(button).toBeDisabled();
    }

    rerender(
      <PetSkinSettingsPanel
        activeAtlas={INSTALLED_SKIN}
        installedAtlas={INSTALLED_SKIN}
        previewAtlas={null}
        busy={false}
        feedback={null}
        {...callbacks}
      />
    );

    const defaultChoice = within(screen.getByLabelText("Pet skin 设置"))
      .getByRole("radio", { name: /默认黑猫/ });
    expect(defaultChoice).not.toBeChecked();
    fireEvent.click(defaultChoice);
    expect(callbacks.onSelectCandidate).toHaveBeenLastCalledWith(DEFAULT_PET_SKIN_ID);
  });

  it("keeps the settings card compact, focus-visible, and motion-safe", () => {
    const styles = readFileSync(path.join(process.cwd(), "src/renderer/styles.css"), "utf8");

    expect(styles).toContain(".pet-skin-panel");
    expect(styles).toContain("overflow-x: clip");
    expect(styles).toContain("repeat(auto-fit, minmax(min(116px, 100%), 1fr))");
    expect(styles).toContain(".pet-skin-choice:has(input:focus-visible)");
    expect(styles).toContain("@media (max-width: 240px)");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".pet-motion-frame,\n  .pet-sprite-frame");
  });
});
