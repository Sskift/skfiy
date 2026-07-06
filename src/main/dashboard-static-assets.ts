import { readFile as fsReadFile } from "node:fs/promises";
import path from "node:path";
import type { DashboardHttpResponse } from "./dashboard-server.js";
import { textResponse } from "./dashboard-server-utils.js";

const DASHBOARD_ASSET_CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

export async function createBuiltDashboardHttpResponse({
  method,
  url,
  rootDir
}: {
  method: string;
  url: URL;
  rootDir?: string;
}): Promise<DashboardHttpResponse | undefined> {
  if (!rootDir || (method !== "GET" && method !== "HEAD")) {
    return undefined;
  }

  const rendererDir = path.resolve(rootDir, "dist", "renderer");
  if (url.pathname === "/" || url.pathname === "/index.html") {
    return readStaticDashboardFile({
      targetPath: path.join(rendererDir, "dashboard.html"),
      contentType: "text/html; charset=utf-8",
      cacheControl: "no-store",
      method
    });
  }

  if (!url.pathname.startsWith("/assets/")) {
    return undefined;
  }

  let relativePath: string;
  try {
    relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  } catch {
    return textResponse(400, "Bad Request\n", {}, method === "HEAD" ? "" : undefined);
  }

  const targetPath = path.resolve(rendererDir, relativePath);
  const rendererPrefix = `${rendererDir}${path.sep}`;
  if (!targetPath.startsWith(rendererPrefix)) {
    return textResponse(403, "Forbidden\n", {}, method === "HEAD" ? "" : undefined);
  }

  return readStaticDashboardFile({
    targetPath,
    contentType: DASHBOARD_ASSET_CONTENT_TYPES[path.extname(targetPath).toLowerCase()]
      ?? "application/octet-stream",
    cacheControl: "public, max-age=31536000, immutable",
    method
  });
}

async function readStaticDashboardFile({
  targetPath,
  contentType,
  cacheControl,
  method
}: {
  targetPath: string;
  contentType: string;
  cacheControl: string;
  method: string;
}): Promise<DashboardHttpResponse | undefined> {
  try {
    const body = await fsReadFile(targetPath, "utf8");
    return {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": cacheControl,
        "x-content-type-options": "nosniff"
      },
      body: method === "HEAD" ? "" : body
    };
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
    if (code === "ENOENT" || code === "ENOTDIR") {
      return undefined;
    }
    throw error;
  }
}
