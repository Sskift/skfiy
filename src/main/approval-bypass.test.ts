import { describe, expect, it } from "vitest";
import { readDefaultApprovalBypass } from "./approval-bypass";

describe("approval bypass defaults", () => {
  it("requires approval by default for normal pet launches", () => {
    expect(readDefaultApprovalBypass({})).toBe(false);
  });

  it.each(["0", "false", "strict", "ask", "anything-else"])(
    "keeps %s in strict approval mode",
    (value) => {
      expect(readDefaultApprovalBypass({ SKFIY_BYPASS_APPROVAL: value })).toBe(false);
    }
  );

  it.each(["1", "true", "bypass"])(
    "lets explicit %s opt into bypass mode",
    (value) => {
      expect(readDefaultApprovalBypass({ SKFIY_BYPASS_APPROVAL: value })).toBe(true);
    }
  );
});
