import type { DashboardBuildIdentity } from "./dashboard-runtime-identity.js";

export interface DashboardDescriptorInput {
  port?: number;
  requestedHost?: string;
  buildIdentity?: DashboardBuildIdentity;
}

export interface DashboardDescriptor {
  schemaVersion: 1;
  bind: {
    host: "127.0.0.1";
    port: number;
  };
  url: string;
  auth: {
    mode: "optional-token";
    tokenPrinted: false;
  };
  updates: {
    transport: "sse";
    scope: "local-http";
  };
  eventStore: {
    mode: "append-only";
    requiredForExecution: false;
  };
  runtime: {
    buildIdentity: DashboardBuildIdentity;
  };
}

export function createDashboardDescriptor(
  input: DashboardDescriptorInput = {}
): DashboardDescriptor {
  const port = normalizeDashboardPort(input.port);

  return {
    schemaVersion: 1,
    bind: {
      host: "127.0.0.1",
      port
    },
    url: `http://127.0.0.1:${port}/`,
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
    },
    runtime: {
      buildIdentity: input.buildIdentity ?? {
        schemaVersion: 1,
        fingerprint: "unknown"
      }
    }
  };
}

function normalizeDashboardPort(port = 0): number {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid dashboard port: ${String(port)}`);
  }

  return port;
}
