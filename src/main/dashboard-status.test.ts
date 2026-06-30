import { describe, expect, it } from "vitest";
import { createDashboardDescriptor } from "./dashboard-status";

describe("dashboard status descriptor", () => {
  it("creates a loopback-only dashboard descriptor with no logged token", () => {
    const descriptor = createDashboardDescriptor({
      port: 8787,
      requestedHost: "0.0.0.0"
    });

    expect(descriptor).toMatchObject({
      schemaVersion: 1,
      bind: {
        host: "127.0.0.1",
        port: 8787
      },
      url: "http://127.0.0.1:8787/",
      auth: {
        mode: "optional-token",
        tokenPrinted: false
      },
      updates: {
        transport: "sse",
        scope: "local-http"
      },
      eventStore: {
        mode: "append-only",
        requiredForExecution: false
      }
    });
    expect(JSON.stringify(descriptor)).not.toContain("0.0.0.0");
    expect(JSON.parse(JSON.stringify(descriptor))).toEqual(descriptor);
  });

});
