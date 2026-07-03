import { describe, expect, it } from "vitest";
import { selectCommandRoute } from "./task-routing";

describe("selectCommandRoute", () => {
  it.each([
    ["current Finder folder", "整理 Finder 当前文件夹", { kind: "finder", bundleId: "com.apple.finder" }],
    ["tmux money-run", "监督 tmux money-run-goal 这个 session", { kind: "tmux_supervision", sessionName: "money-run-goal" }],
    ["explicit Ghostty", "在 Ghostty 执行 pwd", { kind: "ghostty", bundleId: "com.mitchellh.ghostty" }]
  ])("routes verified lane: %s", (_name, command, expected) => {
    expect(selectCommandRoute(command)).toEqual(expected);
  });

  it("treats generic visible-app control as a staged readiness gap", () => {
    for (const command of [
      "在 Safari 点击登录按钮",
      "观察 Chrome 当前页面并提取正文",
      "观察当前可见 app"
    ]) {
      expect(selectCommandRoute(command)).toMatchObject({
        kind: "needs_clarification",
        reason: expect.stringContaining("staged Computer Use readiness gap")
      });
    }
  });

  it("keeps route-level confirmation, denial, and destructive command policy explicit", () => {
    expect(selectCommandRoute("在 Ghostty 执行 pwd，先等我确认")).toEqual({
      kind: "needs_confirmation",
      reason: "Route policy requires confirmation before continuing with Ghostty.",
      targetRoute: {
        kind: "ghostty",
        bundleId: "com.mitchellh.ghostty"
      }
    });
    expect(selectCommandRoute("在 Safari 点击登录按钮，先等我确认")).toMatchObject({
      kind: "needs_clarification"
    });
    expect(selectCommandRoute("不要在 Ghostty 执行 pwd")).toEqual({
      kind: "denied",
      reason: "User denied this desktop control request.",
      targetRoute: {
        kind: "ghostty",
        bundleId: "com.mitchellh.ghostty"
      }
    });
    expect(selectCommandRoute("不要在 Safari 点击登录按钮")).toEqual({
      kind: "denied",
      reason: "User denied this desktop control request."
    });
    expect(selectCommandRoute("在 Ghostty 执行 rm -rf ~/Desktop")).toEqual({
      kind: "blocked",
      reason: "Route policy blocks destructive or sensitive terminal commands before Computer Use.",
      targetRoute: {
        kind: "ghostty",
        bundleId: "com.mitchellh.ghostty"
      }
    });
  });

  it("does not expose old Chrome CDP control as a pet route", () => {
    expect(selectCommandRoute("用 Chromium 打开 https://example.test/skfiy 并读取正文内容")).toMatchObject({
      kind: "needs_clarification",
      reason: expect.stringContaining("Browser Context/page-control")
    });
  });

  it("separates chat from ambiguous shell-like text", () => {
    for (const command of ["pwd", "创建 skfiy-demo 文件夹"]) {
      expect(selectCommandRoute(command)).toEqual({
        kind: "needs_clarification",
        reason: "No supported desktop control route matched this request."
      });
    }

    for (const prompt of ["hello", "你是谁，能做什么"]) {
      expect(selectCommandRoute(prompt)).toEqual({
        kind: "chat",
        reason: "Conversational prompt should be answered by the assistant instead of typed into Ghostty."
      });
    }

    expect(selectCommandRoute("你好 skfiy，在 Ghostty 执行 pwd")).toEqual({
      kind: "ghostty",
      bundleId: "com.mitchellh.ghostty"
    });
  });
});
