import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("Electron build wiring", () => {
  it("defines a real macOS app bundle package plan for user-facing testing", async () => {
    const packaging = await loadPackagingModule();
    const packagePlan = packaging.createPackagePlan({
      rootDir: "/repo",
      electronAppPath: "/repo/node_modules/electron/dist/Electron.app"
    });

    expect(packagePlan).toMatchObject({
      appBundlePath: "/repo/dist/skfiy.app",
      adhocSignCommand: {
        command: "codesign",
        args: [
          "--force",
          "--sign",
          "-",
          "--requirements",
          '=designated => identifier "com.sskift.skfiy"',
          "/repo/dist/skfiy.app"
        ]
      },
      bundleIdentifier: "com.sskift.skfiy",
      bundledExecutablePath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy",
      bundledHelperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
      cliShimPath: "/repo/dist/skfiy"
    });
    expect(packagePlan.nestedCodePaths).toContain(
      "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
    );
    expect(packaging.createNativeMessagingSafeCliShim(
      "#!/usr/bin/env node\nconsole.log('ok');\n",
      "/opt/homebrew/bin/node"
    )).toBe("#!/opt/homebrew/bin/node\nconsole.log('ok');\n");
  });

  it("declares AppleEvents usage for Finder Automation prompts", () => {
    const helperInfoPlist = readFileSync(
      path.join(process.cwd(), "macos-helper/Sources/skfiy-helper/Info.plist"),
      "utf8"
    );

    expect(helperInfoPlist).toContain("<key>NSAppleEventsUsageDescription</key>");
    expect(helperInfoPlist).toContain("skfiy needs permission to control Finder");
  });

  it("inserts new Info.plist strings at the root dictionary instead of nested dictionaries", async () => {
    const packaging = await loadPackagingModule();
    const next = packaging.setInfoPlistString(
      "<plist><dict><key>Nested</key><dict><key>hash</key><string>abc</string></dict></dict></plist>",
      "LSMinimumSystemVersion",
      "13.0"
    );

    expect(next.indexOf("<key>LSMinimumSystemVersion</key>")).toBeGreaterThan(next.indexOf("</dict>"));
  });

  it("removes Info.plist string entries by key", async () => {
    const packaging = await loadPackagingModule();
    const next = packaging.removeInfoPlistString(
      "<plist><dict><key>NSMicrophoneUsageDescription</key><string>obsolete</string><key>CFBundleName</key><string>skfiy</string></dict></plist>",
      "NSMicrophoneUsageDescription"
    );

    expect(next).not.toContain("NSMicrophoneUsageDescription");
    expect(next).toContain("<key>CFBundleName</key>");
  });
});

async function loadPackagingModule() {
  return import(pathToFileURL(
    path.join(process.cwd(), "scripts/package-macos-app.mjs")
  ).href);
}
