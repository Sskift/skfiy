import { readFile as fsReadFile } from "node:fs/promises";
import path from "node:path";
import type { DashboardHttpResponse } from "./dashboard-server.js";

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

  const relativePath = decodeStaticDashboardPath(url.pathname);
  if (!relativePath) {
    return textResponse(400, "Bad Request\n", {}, method === "HEAD" ? "" : undefined);
  }

  const targetPath = path.resolve(rendererDir, relativePath);
  const rendererPrefix = `${rendererDir}${path.sep}`;
  if (!targetPath.startsWith(rendererPrefix)) {
    return textResponse(403, "Forbidden\n", {}, method === "HEAD" ? "" : undefined);
  }

  return readStaticDashboardFile({
    targetPath,
    contentType: readDashboardAssetContentType(targetPath),
    cacheControl: "public, max-age=31536000, immutable",
    method
  });
}

function decodeStaticDashboardPath(pathname: string): string | undefined {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.replace(/^\/+/, "");
  } catch {
    return undefined;
  }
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

function readDashboardAssetContentType(targetPath: string): string {
  const extension = path.extname(targetPath).toLowerCase();
  if (extension === ".js" || extension === ".mjs") {
    return "text/javascript; charset=utf-8";
  }
  if (extension === ".css") {
    return "text/css; charset=utf-8";
  }
  if (extension === ".svg") {
    return "image/svg+xml";
  }
  if (extension === ".json") {
    return "application/json; charset=utf-8";
  }
  return "application/octet-stream";
}

function textResponse(
  status: number,
  text: string,
  headers: Record<string, string> = {},
  bodyOverride?: string
): DashboardHttpResponse {
  return {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...headers
    },
    body: bodyOverride ?? text
  };
}
