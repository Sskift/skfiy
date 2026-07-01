import { describe, expect, it } from "vitest";
import {
  buildCdpCommand
} from "./browser-control";

describe("buildCdpCommand", () => {
  it("builds a Page.navigate command", () => {
    expect(buildCdpCommand({
      type: "navigate",
      url: "https://example.com"
    })).toEqual({
      method: "Page.navigate",
      params: {
        url: "https://example.com"
      }
    });
  });

  it("builds a selector click command", () => {
    expect(buildCdpCommand({
      type: "click_selector",
      selector: "button.primary"
    })).toEqual({
      method: "Runtime.evaluate",
      params: {
        awaitPromise: true,
        returnByValue: true,
        expression: expect.stringContaining("button.primary")
      }
    });
  });

  it("builds a selector fill command with input and change events", () => {
    expect(buildCdpCommand({
      type: "fill_selector",
      selector: "input[name='query']",
      value: "skfiy"
    })).toEqual({
      method: "Runtime.evaluate",
      params: {
        awaitPromise: true,
        returnByValue: true,
        expression: expect.stringContaining("input[name='query']")
      }
    });
    expect(buildCdpCommand({
      type: "fill_selector",
      selector: "input[name='query']",
      value: "skfiy"
    }).params.expression).toEqual(expect.stringContaining("dispatchEvent"));
  });

  it("builds a text extraction command", () => {
    expect(buildCdpCommand({
      type: "extract_text",
      selector: "main"
    })).toEqual({
      method: "Runtime.evaluate",
      params: {
        awaitPromise: true,
        returnByValue: true,
        expression: expect.stringContaining("innerText")
      }
    });
  });

  it("builds a current page DOM snapshot command", () => {
    expect(buildCdpCommand({
      type: "extract_page_snapshot"
    })).toEqual({
      method: "Runtime.evaluate",
      params: {
        awaitPromise: true,
        returnByValue: true,
        expression: expect.stringContaining("window.location.href")
      }
    });
    expect(buildCdpCommand({
      type: "extract_page_snapshot"
    }).params.expression).toEqual(expect.stringContaining("document.title"));
    expect(buildCdpCommand({
      type: "extract_page_snapshot"
    }).params.expression).toEqual(expect.stringContaining("document.body"));
  });
});
