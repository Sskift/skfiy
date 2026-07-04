import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const extensionRoot = path.join(process.cwd(), "chrome-extension");

describe("Chrome extension manifest", () => {
  it("declares MV3 wiring without broad default host permissions", () => {
    const manifest = JSON.parse(readFileSync(path.join(extensionRoot, "manifest.json"), "utf8"));

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background).toMatchObject({
      service_worker: "background.js",
      type: "module"
    });
    expect(manifest.action).toMatchObject({ default_popup: "popup.html" });
    expect(manifest.permissions).toEqual(
      expect.arrayContaining(["activeTab", "nativeMessaging", "scripting", "storage", "tabs"])
    );
    expect(manifest.permissions).not.toContain("downloads");
    expect(manifest.host_permissions ?? []).toEqual([]);
    expect(manifest.optional_host_permissions).toEqual(expect.arrayContaining(["http://*/*", "https://*/*", "<all_urls>"]));
  });
});
