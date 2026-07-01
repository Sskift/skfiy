import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

async function loadSmokeLock() {
  return import(pathToFileURL(path.join(process.cwd(), "scripts", "smoke-lock.mjs")).href);
}

describe("product smoke lock", () => {
  it("prevents concurrent packaged-app smoke runs and releases cleanly", async () => {
    const { acquireSmokeLock } = await loadSmokeLock();
    const rootDir = await mkdtemp(path.join(os.tmpdir(), "skfiy-smoke-lock-"));
    let smokeLockParent: string | undefined;

    try {
      const first = await acquireSmokeLock({ rootDir, scriptName: "ghostty" });
      smokeLockParent = path.dirname(first.lockPath);

      expect(first.lockPath).not.toContain(rootDir);
      expect(first.lockPath).not.toContain(".skfiy-smoke");

      await expect(
        acquireSmokeLock({ rootDir, scriptName: "finder" })
      ).rejects.toThrow(/Another packaged-app smoke run is already active/);

      await first.release();
      const second = await acquireSmokeLock({ rootDir, scriptName: "finder" });
      expect(second).toMatchObject({
        lockPath: first.lockPath
      });
      await second.release();
    } finally {
      await rm(rootDir, { force: true, recursive: true });
      if (smokeLockParent) {
        await rm(smokeLockParent, { force: true, recursive: true });
      }
    }
  });
});
