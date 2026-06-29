import type { IncomingMessage } from "node:http";

export function formatDashboardChromeControlCommand(binaryPath: string, args: string[]): string {
  return [binaryPath, ...args].map((part, index) => {
    if (index > 0 && args[index - 1] === "--text") {
      return "<redacted>";
    }
    return /^[A-Za-z0-9_./:=@%+-]+$/.test(part) ? part : JSON.stringify(part);
  }).join(" ");
}

export function readRequestBody(request: IncomingMessage, maxBytes = 32_768): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body, "utf8") > maxBytes) {
        request.destroy();
        reject(new Error("Dashboard request body exceeded 32768 bytes."));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

export function parseJsonObject(text: string): {
  ok: true;
  value: Record<string, unknown>;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        error: "Request body must be a JSON object."
      };
    }

    return {
      ok: true,
      value: parsed as Record<string, unknown>
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
