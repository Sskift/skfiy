import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const loadProcessMatching = () => import(pathToFileURL(path.join(process.cwd(), "scripts", "skfiy-process-matching.mjs")).href);

describe("smoke process matching", () => {
  it("matches real skfiy app bundle processes without matching runner command arguments", async () => {
    const { filterSkfiyAppProcessLines } = await loadProcessMatching();

    expect(filterSkfiyAppProcessLines([
      "80605 npm run smoke:ui -- --app /repo/dist/skfiy.app --output ui.json",
      "80673 node scripts/smoke-ui-product.mjs --app /repo/dist/skfiy.app --output ui.json",
      "80749 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310",
      "80750 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)"
    ])).toEqual([
      "80749 /repo/dist/skfiy.app/Contents/MacOS/skfiy --remote-debugging-port=9310",
      "80750 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper (GPU).app/Contents/MacOS/Electron Helper (GPU)"
    ]);
  });

  it("matches only skfiy-owned Ghostty smoke sessions", async () => {
    const {
      filterSkfiyGhosttySessionProcessLines,
      parseProcessIds
    } = await loadProcessMatching();
    const lines = [
      "24984 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell --shell-integration-features=no-title",
      "25020 /Applications/Ghostty.app/Contents/MacOS/ghostty --title=user-terminal",
      "25021 node scripts/smoke-field-blocker.mjs --lane ghostty --pattern /Applications/Ghostty.app/Contents/MacOS/ghostty --title=skfiy-shell",
      "25022 /Applications/Ghostty.app/Contents/MacOS/ghostty --shell-integration-features=no-title --title=skfiy-shell"
    ];

    const matches = filterSkfiyGhosttySessionProcessLines(lines);

    expect(matches).toEqual([
      lines[0],
      lines[3]
    ]);
    expect(parseProcessIds(matches)).toEqual([24984, 25022]);
  });

  it("reads pgrep process lines with an injectable runner", async () => {
    const { readProcessLines } = await loadProcessMatching();

    await expect(readProcessLines("skfiy.app", async (file: string, args: string[]) => ({
      stdout: [
        `${file} ${args.join(" ")}`,
        "101 /repo/dist/skfiy.app/Contents/MacOS/skfiy",
        "",
        "102 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper"
      ].join("\n")
    }))).resolves.toEqual([
      "pgrep -fl skfiy.app",
      "101 /repo/dist/skfiy.app/Contents/MacOS/skfiy",
      "102 /repo/dist/skfiy.app/Contents/Frameworks/Electron Helper"
    ]);
    await expect(readProcessLines("skfiy.app", async () => {
      throw new Error("no matches");
    })).resolves.toEqual([]);
  });

});
