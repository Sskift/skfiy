import { describe, expect, it } from "vitest";
import {
  normalizeChromeBrowserMessage
} from "./chrome-browser-action-schema";

describe("Chrome browser action schema", () => {
  it.each([
    [
      "observe default payload",
      message("skfiy.page.observe", "observe-1"),
      {
        payload: {
          mode: "current_page",
          include: ["title", "url", "visible_text", "forms", "interactive_elements"]
        }
      }
    ],
    [
      "safe click action",
      message("skfiy.page.action", "action-1", {
        action: {
          kind: "click",
          text: "Continue"
        }
      }),
      {
        payload: {
          action: {
            kind: "click",
            text: "Continue"
          }
        }
      }
    ],
    [
      "screenshot default format",
      message("skfiy.page.screenshot", "screenshot-1"),
      {
        payload: {
          format: "png"
        }
      }
    ]
  ])("normalizes %s", (_name, input, expected) => {
    expect(normalizeChromeBrowserMessage(input)).toEqual({
      ok: true,
      message: {
        schemaVersion: 1,
        type: input.type,
        requestId: input.requestId,
        ...expected
      }
    });
  });

  it.each([
    [
      "missing action target",
      message("skfiy.page.action", "missing-target", {
        action: {
          kind: "click"
        }
      }),
      "invalid",
      "missing_action_target"
    ],
    [
      "unsafe navigation URL",
      message("skfiy.page.action", "unsafe-url", {
        action: {
          kind: "navigate",
          url: "javascript:alert(1)"
        }
      }),
      "blocked",
      "unsafe_navigation_url"
    ],
    [
      "sensitive form fill",
      message("skfiy.page.action", "password-fill", {
        action: {
          kind: "fill",
          selector: "#password",
          value: "hunter2"
        }
      }),
      "blocked",
      "sensitive_form_action"
    ],
    [
      "unconfirmed submit",
      message("skfiy.page.action", "submit-click", {
        action: {
          kind: "submit",
          selector: "form"
        }
      }),
      "blocked",
      "form_submission_requires_confirmation"
    ]
  ])("rejects %s", (_name, input, result, reason) => {
    expect(normalizeChromeBrowserMessage(input)).toEqual({
      ok: false,
      result,
      reason
    });
  });
});

function message(type: string, requestId: string, payload?: unknown) {
  return {
    schemaVersion: 1 as const,
    type,
    requestId,
    ...(payload ? { payload } : {})
  };
}
