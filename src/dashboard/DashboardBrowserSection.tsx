import { Chrome, RefreshCw, RotateCcw, ShieldCheck, TriangleAlert } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Card } from "./DashboardPrimitives";
import type {
  DashboardChromeAccessRecoveryRequest,
  DashboardChromeHostPolicyAction,
  DashboardChromeHostPolicyActionRequest,
  DashboardChromeHostPolicyResponse
} from "./contracts";
import type { DashboardChromeControlState, Tone } from "./model";
import { StatusChip } from "./DashboardStatusChip";

type ChromeHostPolicyControlAction = DashboardChromeHostPolicyAction | "refresh";

const CHROME_HOST_POLICY_ACTIONS: Array<{ action: ChromeHostPolicyControlAction; label: string; icon: typeof RefreshCw }> = [
  { action: "refresh", label: "Refresh policy", icon: RefreshCw },
  { action: "always-allow", label: "Always allow", icon: ShieldCheck },
  { action: "allow-current-turn", label: "Allow current turn", icon: ShieldCheck },
  { action: "block", label: "Block", icon: TriangleAlert },
  { action: "ask", label: "Ask", icon: ShieldCheck },
  { action: "reset", label: "Reset policy", icon: RotateCcw }
];

export function DashboardBrowserSection({ chromeControl, onLoadChromeHostPolicy, onRefresh, onRunChromeAccessRecovery, onSaveChromeHostPolicyAction }: DashboardBrowserSectionProps) {
  return (
    <section
      id="browser"
      className="skfiy-dashboard-section skfiy-dashboard-grid skfiy-dashboard-grid--main"
      aria-labelledby="browser-title"
    >
      <div className="skfiy-dashboard-section-heading">
        <div>
          <span>Bridge</span>
          <h2 id="browser-title">Browser</h2>
        </div>
      </div>
      <div className="skfiy-dashboard-grid skfiy-dashboard-grid--main">
        <Card.Root className="skfiy-dashboard-card skfiy-dashboard-readiness-card" variant="secondary">
          <Card.Header className="skfiy-dashboard-card-header">
            <div>
              <Card.Description>Apps and sites</Card.Description>
              <Card.Title>Browser control</Card.Title>
            </div>
            <Chrome size={18} aria-hidden="true" />
          </Card.Header>
          <Card.Content className="skfiy-dashboard-card-content">
            <BrowserControlKeyValues chromeControl={chromeControl} />
            {[chromeControl.reason, chromeControl.browserContext.reason, chromeControl.browserContext.nextAction, chromeControl.nextAction, chromeControl.tabDiscoveryReason]
              .filter((message): message is string => Boolean(message))
              .map((message, index) => <p key={`${index}-${message}`} className="skfiy-dashboard-muted-message">{message}</p>)}
            {chromeControl.browserContextAccessSteps.length > 0 ? (
              <div className="skfiy-dashboard-control-panel">
                <h4>Browser Context access checklist</h4>
                <ul aria-label="Browser Context access checklist">
                  {chromeControl.browserContextAccessSteps.map((step) => (
                    <li key={step.id}>
                      <StatusChip tone={step.tone}>{step.label}</StatusChip>
                      <span>{step.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <ChromeHostPolicyState chromeControl={chromeControl} />
            <ChromeAccessRecoveryAction
              chromeControl={chromeControl}
              onRefresh={onRefresh}
              onRunAction={onRunChromeAccessRecovery}
            />
            <ChromeHostPolicyControls
              chromeControl={chromeControl}
              onLoadPolicy={onLoadChromeHostPolicy}
              onRefresh={onRefresh}
              onSavePolicyAction={onSaveChromeHostPolicyAction}
            />
          </Card.Content>
        </Card.Root>
      </div>
    </section>
  );
}

interface DashboardBrowserSectionProps {
  chromeControl: DashboardChromeControlState;
  onLoadChromeHostPolicy: () => Promise<DashboardChromeHostPolicyResponse>;
  onRefresh: () => Promise<void>;
  onRunChromeAccessRecovery: (request: DashboardChromeAccessRecoveryRequest) => Promise<Record<string, unknown>>;
  onSaveChromeHostPolicyAction: (request: DashboardChromeHostPolicyActionRequest) => Promise<DashboardChromeHostPolicyResponse>;
}

function BrowserControlKeyValues({ chromeControl }: { chromeControl: DashboardChromeControlState }) {
  const rows: Array<[string, ReactNode]> = [
    ["State", <StatusChip tone={chromeControl.tone}>{chromeControl.label}</StatusChip>],
    ["Extension id", <strong>{chromeControl.extensionId ?? "unknown"}</strong>],
    ["Active tab", <strong>{chromeControl.activeTabLabel}</strong>],
    ["Browser Context", <StatusChip tone={chromeControl.browserContext.tone}>{chromeControl.browserContext.state}</StatusChip>],
    ["Page title", <strong>{chromeControl.browserContext.title ?? "unknown"}</strong>],
    ["Page URL", <strong>{chromeControl.browserContext.url ?? "unknown"}</strong>],
    ["Chrome", <strong>{chromeControl.liveConnection}</strong>],
    ["Native host", <strong>{chromeControl.nativeHostState}</strong>],
    ["Script", <strong>{chromeControl.contentScript ?? "unknown"}</strong>],
    ["Site access", <strong>{chromeControl.siteAccessLane}</strong>],
    ["Capture permission", <strong>{chromeControl.capturePermissionLane}</strong>],
    ["Screenshot", <strong>{chromeControl.screenshotLane}</strong>],
    ["Tab discovery", <strong>{chromeControl.tabDiscoveryLabel}</strong>],
    ["Host policy", <StatusChip tone={chromeControl.hostPolicy.tone}>{chromeControl.hostPolicy.state}</StatusChip>]
  ];

  return (
    <div className="skfiy-dashboard-key-value">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <span>{label}</span>
          {value}
        </Fragment>
      ))}
    </div>
  );
}

function ChromeHostPolicyState({ chromeControl }: { chromeControl: DashboardChromeControlState }) {
  return (
    <div className="skfiy-dashboard-control-panel" aria-label="Chrome host policy state">
      <div className="skfiy-dashboard-key-value">
        <span>Reason</span>
        <strong>{chromeControl.hostPolicy.reason ?? "No host policy reason reported."}</strong>
        <span>Default</span>
        <strong>{chromeControl.hostPolicy.defaultMode}</strong>
      </div>
      <div className="skfiy-dashboard-inline-list">
        {chromeControl.hostPolicy.entries.length > 0 ? (
          chromeControl.hostPolicy.entries.map((entry) => (
            <StatusChip key={entry} tone="neutral">{entry}</StatusChip>
          ))
        ) : (
          <StatusChip tone="neutral">none</StatusChip>
        )}
      </div>
    </div>
  );
}

function ChromeAccessRecoveryAction({ chromeControl, onRefresh, onRunAction }: {
  chromeControl: DashboardChromeControlState;
  onRefresh: () => Promise<void>;
  onRunAction: (request: DashboardChromeAccessRecoveryRequest) => Promise<Record<string, unknown>>;
}) {
  const [isOpening, setIsOpening] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackTone, setFeedbackTone] = useState<Tone>("neutral");
  const canOpenAccessPage = chromeControl.browserContextAccessSteps.some(
    (step) => step.id === "open-skfiy-chrome-popup"
  )
    && Boolean(chromeControl.extensionId)
    && Number.isInteger(chromeControl.tabId);

  if (!canOpenAccessPage && !chromeControl.actionUnavailableReason) {
    return null;
  }

  const openAccessPage = async () => {
    const targetTabId = Number.isInteger(chromeControl.tabId) ? chromeControl.tabId : undefined;
    if (!canOpenAccessPage || !chromeControl.extensionId || targetTabId === undefined) {
      setFeedbackTone("warning");
      setFeedback("Chrome access page is not available for the current tab.");
      return;
    }

    const request: DashboardChromeAccessRecoveryRequest = {
      action: "open-popup",
      extensionId: chromeControl.extensionId,
      ...(chromeControl.chromeAppName ? { chromeAppName: chromeControl.chromeAppName } : {}),
      targetTabId
    };

    setIsOpening(true);
    setFeedbackTone("neutral");
    setFeedback("Opening Chrome access page...");
    try {
      const payload = await onRunAction(request);
      setFeedbackTone("success");
      setFeedback(formatChromeOpenAccessFeedback(payload));
      await onRefresh();
    } catch (error) {
      setFeedbackTone("danger");
      setFeedback(readErrorMessage(error));
    } finally {
      setIsOpening(false);
    }
  };

  return (
    <div className="skfiy-dashboard-control-panel">
      <div className="skfiy-dashboard-control-actions">
        {canOpenAccessPage ? (
          <button
            className="skfiy-dashboard-button button"
            disabled={isOpening}
            onClick={() => void openAccessPage()}
            type="button"
          >
            <ShieldCheck size={15} aria-hidden="true" />
            {isOpening ? "Opening access page" : "Open access page"}
          </button>
        ) : null}
      </div>
      {chromeControl.actionUnavailableReason ? (
        <p className="skfiy-dashboard-muted-message">{chromeControl.actionUnavailableReason}</p>
      ) : null}
      <p aria-live="polite" className="skfiy-dashboard-control-feedback" data-tone={feedbackTone}>
        {feedback}
      </p>
    </div>
  );
}

function ChromeHostPolicyControls({ chromeControl, onLoadPolicy, onRefresh, onSavePolicyAction }: {
  chromeControl: DashboardChromeControlState;
  onLoadPolicy: () => Promise<DashboardChromeHostPolicyResponse>;
  onRefresh: () => Promise<void>;
  onSavePolicyAction: (request: DashboardChromeHostPolicyActionRequest) => Promise<DashboardChromeHostPolicyResponse>;
}) {
  const [host, setHost] = useState("");
  const [busyAction, setBusyAction] = useState<ChromeHostPolicyControlAction | null>(null);
  const [feedback, setFeedback] = useState("");
  const [feedbackTone, setFeedbackTone] = useState<Tone>("neutral");

  const updatePolicy = async (action: ChromeHostPolicyControlAction) => {
    const trimmedHost = host.trim();
    if (action !== "refresh" && action !== "reset" && !trimmedHost) {
      setFeedbackTone("warning");
      setFeedback("Enter a host before setting policy.");
      return;
    }

    setBusyAction(action);
    setFeedbackTone("neutral");
    setFeedback(action === "refresh" ? "Refreshing policy..." : "Updating policy...");
    try {
      if (action === "refresh") {
        await onLoadPolicy();
        setFeedbackTone("success");
        setFeedback("Policy refreshed.");
        await onRefresh();
        return;
      }

      const payload = await onSavePolicyAction(
        action === "reset" ? { action } : { action, host: trimmedHost }
      );
      setFeedbackTone("success");
      setFeedback(formatChromePolicyFeedback(payload));
      await onRefresh();
    } catch (error) {
      setFeedbackTone("danger");
      setFeedback(readErrorMessage(error));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <form
      aria-label="Chrome host policy controls"
      className="skfiy-dashboard-control-form"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="skfiy-dashboard-control-fields skfiy-dashboard-control-fields--policy">
        <div className="skfiy-dashboard-field">
          <label htmlFor="chrome-host-policy-host">Host</label>
          <input
            id="chrome-host-policy-host"
            aria-label="Chrome host policy host"
            autoComplete="off"
            onChange={(event) => setHost(event.target.value)}
            placeholder={chromeControl.host === "No active ordinary page" ? "example.com" : chromeControl.host}
            spellCheck={false}
            type="text"
            value={host}
          />
        </div>
      </div>
      <div className="skfiy-dashboard-control-actions">
        {CHROME_HOST_POLICY_ACTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.action}
              className="skfiy-dashboard-button button"
              disabled={busyAction !== null}
              onClick={() => void updatePolicy(item.action)}
              type="button"
            >
              <Icon size={15} aria-hidden="true" />
              {busyAction === item.action ? "Working" : item.label}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="skfiy-dashboard-control-feedback" data-tone={feedbackTone}>
        {feedback}
      </p>
    </form>
  );
}

function formatChromeOpenAccessFeedback(payload: Record<string, unknown>): string {
  const result = readPayloadString(payload.result) ?? "reported";
  const blockerReason = readPayloadString(payload.blockerReason);
  return blockerReason ? `Open access page: ${result} - ${blockerReason}` : `Open access page: ${result}`;
}

function formatChromePolicyFeedback(payload: DashboardChromeHostPolicyResponse): string {
  const result = payload.result === "reset" ? "reset" : payload.result ?? "updated";
  return `Policy ${result}.`;
}

const readPayloadString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

const readErrorMessage = (value: unknown): string => value instanceof Error ? value.message : String(value);
