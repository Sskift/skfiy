import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

describe("Electron build wiring", () => {
  it("loads the preload script as CommonJS so contextBridge is exposed in sandboxed windows", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");
    const tsconfig = readFileSync(path.join(process.cwd(), "tsconfig.electron.json"), "utf8");
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { scripts: Record<string, string> };

    expect(mainSource).toContain('"preload.cjs"');
    expect(tsconfig).toContain('"src/main/**/*.cts"');
    expect(packageJson.scripts["build:preload"]).toContain("esbuild src/main/preload.cts");
    expect(packageJson.scripts["build:preload"]).toContain("--bundle");
    expect(packageJson.scripts["build:preload"]).toContain("--format=cjs");
    expect(packageJson.scripts["build:preload"]).toContain("--external:electron");
    expect(packageJson.scripts.build).toContain("npm run build:preload");
  });

  it("defines a real macOS app bundle package plan for user-facing testing", async () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { bin?: Record<string, string>; scripts: Record<string, string> };
    const packagingModuleUrl = pathToFileURL(
      path.join(process.cwd(), "scripts/package-macos-app.mjs")
    ).href;
    const packaging = await import(packagingModuleUrl) as {
      ELECTRON_APP_COPY_OPTIONS: {
        recursive: boolean;
        verbatimSymlinks: boolean;
      };
      createPackagePlan: (options: {
        rootDir: string;
        electronAppPath: string;
      }) => {
        appBundlePath: string;
        adhocSignCommand: {
          command: string;
          args: string[];
        };
        verifyCodeSignCommand: {
          command: string;
          args: string[];
        };
        bundleIdentifier: string;
        bundledAppPath: string;
        bundledExecutablePath: string;
        bundledHelperPath: string;
        cliShimPath: string;
        nestedCodePaths: string[];
        sourceCliShimPath: string;
      };
      createAdhocCodeSignCommand: (appPath: string) => {
        command: string;
        args: string[];
      };
      createNativeMessagingSafeCliShim: (source: string, nodePath?: string) => string;
      setInfoPlistString: (plist: string, key: string, value: string) => string;
    };
    const packagePlan = packaging.createPackagePlan({
      rootDir: "/repo",
      electronAppPath: "/repo/node_modules/electron/dist/Electron.app"
    });

    expect(packageJson.scripts["package:mac"]).toBe("node scripts/package-macos-app.mjs");
    expect(packageJson.scripts["alpha:artifact"]).toBe("node scripts/create-alpha-artifact.mjs");
    expect(packageJson.scripts.build).toContain("npm run package:mac");
    expect(packageJson.bin?.skfiy).toBe("bin/skfiy.mjs");
    expect(packaging.ELECTRON_APP_COPY_OPTIONS).toMatchObject({
      recursive: true,
      verbatimSymlinks: true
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
      bundledAppPath: "/repo/dist/skfiy.app/Contents/Resources/app",
      bundledExecutablePath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy",
      bundledHelperPath: "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper",
      cliShimPath: "/repo/dist/skfiy",
      sourceCliShimPath: "/repo/bin/skfiy.mjs"
    });
    expect(packagePlan.verifyCodeSignCommand).toEqual({
      command: "codesign",
      args: [
        "--verify",
        "--deep",
        "--strict",
        "--verbose=4",
        "/repo/dist/skfiy.app"
      ]
    });
    expect(packagePlan.nestedCodePaths).toContain(
      "/repo/dist/skfiy.app/Contents/Frameworks/Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler"
    );
    expect(packagePlan.nestedCodePaths).toContain(
      "/repo/dist/skfiy.app/Contents/Frameworks/Electron Framework.framework"
    );
    expect(packagePlan.nestedCodePaths).toContain(
      "/repo/dist/skfiy.app/Contents/MacOS/skfiy-helper"
    );
    expect(packaging.createAdhocCodeSignCommand("/repo/dist/skfiy.app")).toEqual(
      packagePlan.adhocSignCommand
    );
    expect(packaging.createNativeMessagingSafeCliShim(
      "#!/usr/bin/env node\nconsole.log('ok');\n",
      "/opt/homebrew/bin/node"
    )).toBe("#!/opt/homebrew/bin/node\nconsole.log('ok');\n");
  });

  it("keeps the packaged app identity lowercase across bundle metadata and executable name", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { name: string };
    const packagingScript = readFileSync(
      path.join(process.cwd(), "scripts/package-macos-app.mjs"),
      "utf8"
    );

    expect(packageJson.name).toBe("skfiy");
    expect(packagingScript).toContain('setInfoPlistString(withoutObsoleteAudioPermissions, "CFBundleExecutable", "skfiy")');
    expect(packagingScript).toContain('setInfoPlistString(withAppleEventsUsage, "CFBundleIdentifier", BUNDLE_IDENTIFIER)');
    expect(packagingScript).toContain('"CFBundleName",\n      "skfiy"');
    expect(packagingScript).toContain('"CFBundleDisplayName",\n    "skfiy"');
    expect(packagingScript).toContain('name: "skfiy"');
    expect(packagingScript).toContain('path.join(plan.appBundlePath, "Contents", "MacOS", "Electron")');
    expect(packagingScript).toContain("await fs.rename(electronExecutablePath, plan.bundledExecutablePath)");
    expect(packagingScript).toContain("createNativeMessagingSafeCliShim(readTextSync(plan.sourceCliShimPath))");
    expect(packagingScript).toContain("await fs.chmod(plan.cliShimPath, 0o755)");
    expect(packagingScript).toContain("await clearMacosExtendedAttributes(plan.appBundlePath)");
    expect(packagingScript).toContain('await execFileAsync("xattr", ["-cr", targetPath])');
    expect(packagingScript).toContain("await execFileAsync(plan.adhocSignCommand.command, plan.adhocSignCommand.args)");
  });

  it("sets the Electron app name to lowercase skfiy before creating windows", () => {
    const mainSource = readFileSync(path.join(process.cwd(), "src/main/main.ts"), "utf8");

    expect(mainSource).toContain('app.setName("skfiy")');
  });

  it("removes obsolete voice permission usage descriptions from the packaged app identity", () => {
    const packagingScript = readFileSync(
      path.join(process.cwd(), "scripts/package-macos-app.mjs"),
      "utf8"
    );

    expect(packagingScript).toContain('removeInfoPlistString(current, "NSMicrophoneUsageDescription")');
    expect(packagingScript).toContain('removeInfoPlistString(');
    expect(packagingScript).toContain('"NSSpeechRecognitionUsageDescription"');
  });

  it("declares AppleEvents usage for Finder Automation prompts", () => {
    const packagingScript = readFileSync(
      path.join(process.cwd(), "scripts/package-macos-app.mjs"),
      "utf8"
    );
    const helperInfoPlist = readFileSync(
      path.join(process.cwd(), "macos-helper/Sources/skfiy-helper/Info.plist"),
      "utf8"
    );

    expect(packagingScript).toContain('"NSAppleEventsUsageDescription"');
    expect(packagingScript).toContain("skfiy needs permission to control Finder");
    expect(helperInfoPlist).toContain("<key>NSAppleEventsUsageDescription</key>");
    expect(helperInfoPlist).toContain("skfiy needs permission to control Finder");
  });

  it("rebuilds the Swift helper when its embedded Info.plist changes", () => {
    const buildHelperScript = readFileSync(
      path.join(process.cwd(), "scripts/build-helper.sh"),
      "utf8"
    );

    expect(buildHelperScript).toContain('swift package --package-path "$HELPER_DIR" clean');
  });

  it("keeps the Swift helper identity free of voice permission usage descriptions", () => {
    const packageManifest = readFileSync(
      path.join(process.cwd(), "macos-helper/Package.swift"),
      "utf8"
    );
    const helperInfoPlist = readFileSync(
      path.join(process.cwd(), "macos-helper/Sources/skfiy-helper/Info.plist"),
      "utf8"
    );

    expect(packageManifest).toContain("__info_plist");
    expect(packageManifest).toContain("Sources/skfiy-helper/Info.plist");
    expect(packageManifest).not.toContain('linkedFramework("Speech")');
    expect(helperInfoPlist).toContain("<key>CFBundleIdentifier</key>");
    expect(helperInfoPlist).toContain("<string>com.sskift.skfiy</string>");
    expect(helperInfoPlist).not.toContain("<key>NSMicrophoneUsageDescription</key>");
    expect(helperInfoPlist).not.toContain("<key>NSSpeechRecognitionUsageDescription</key>");
  });

  it("inserts new Info.plist strings at the root dictionary instead of nested dictionaries", async () => {
    const packagingModuleUrl = pathToFileURL(
      path.join(process.cwd(), "scripts/package-macos-app.mjs")
    ).href;
    const packaging = await import(packagingModuleUrl) as {
      setInfoPlistString: (plist: string, key: string, value: string) => string;
    };
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
\t<key>Nested</key>
\t<dict>
\t\t<key>hash</key>
\t\t<string>abc</string>
\t</dict>
</dict>
</plist>
`;

    const next = packaging.setInfoPlistString(
      plist,
      "LSMinimumSystemVersion",
      "13.0"
    );

    expect(next).toContain(
      "<key>hash</key>\n\t\t<string>abc</string>\n\t</dict>\n\t<key>LSMinimumSystemVersion</key>"
    );
  });
});
