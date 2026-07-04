import { Chrome, ShieldCheck } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import type {
  DashboardChromeAccessRecoveryRequest
} from "./contracts";
import type { DashboardChromeControlState } from "./chrome-control-model";
import type { Tone } from "./model";
import { StatusChip } from "./DashboardStatusChip";

export function DashboardBrowserSection({ chromeControl, onRefresh, onRunChromeAccessRecovery }: DashboardBrowserSectionProps) {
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
        <div className="skfiy-dashboard-card skfiy-dashboard-readiness-card card" data-variant="secondary">
          <div className="skfiy-dashboard-card-header">
            <div>
              <p className="card__description">Apps and sites</p>
              <h3 className="card__title">Browser control</h3>
            </div>
            <Chrome size={18} aria-hidden="true" />
          </div>
          <div className="skfiy-dashboard-card-content">
            <BrowserControlKeyValues chromeControl={chromeControl} />
            {[chromeControl.reason, chromeControl.browserContext.reason, chromeControl.browserContext.nextAction, chromeControl.nextAction]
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
          </div>
        </div>
      </div>
    </section>
  );
}

interface DashboardBrowserSectionProps {
  chromeControl: DashboardChromeControlState;
  onRefresh: () => Promise<void>;
  onRunChromeAccessRecovery: (request: DashboardChromeAccessRecoveryRequest) => Promise<Record<string, unknown>>;
}

function BrowserControlKeyValues({ chromeControl }: { chromeControl: DashboardChromeControlState }) {
  const rows: Array<[string, ReactNode]> = [
    ["State", <StatusChip tone={chromeControl.tone}>{chromeControl.label}</StatusChip>],
    ["Active tab", <strong>{chromeControl.host}</strong>],
    ["Browser Context", <StatusChip tone={chromeControl.browserContext.tone}>{chromeControl.browserContext.state}</StatusChip>],
    ["Chrome", <strong>{chromeControl.liveConnection}</strong>],
    ["Native host", <strong>{chromeControl.nativeHostState}</strong>],
    ["Script", <strong>{chromeControl.contentScript ?? "unknown"}</strong>],
    ["Site access", <strong>{chromeControl.siteAccessLane}</strong>],
    ["Capture permission", <strong>{chromeControl.capturePermissionLane}</strong>],
    ["Screenshot", <strong>{chromeControl.screenshotLane}</strong>],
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

function formatChromeOpenAccessFeedback(payload: Record<string, unknown>): string {
  const result = readPayloadString(payload.result) ?? "reported";
  const blockerReason = readPayloadString(payload.blockerReason);
  return blockerReason ? `Open access page: ${result} - ${blockerReason}` : `Open access page: ${result}`;
}

const readPayloadString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

const readErrorMessage = (value: unknown): string => value instanceof Error ? value.message : String(value);
