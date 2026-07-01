import { describe, expect, it } from "vitest";
import { selectCommandRoute } from "./task-routing";

describe("selectCommandRoute", () => {
  it.each([
    ["Chrome test page", "打开 Chrome 测试页面 file:///tmp/skfiy-chrome.html 并提取正文", { kind: "chrome", bundleId: "com.google.Chrome" }],
    ["Chromium page intent", "用 Chromium 打开 https://example.test/skfiy 并读取正文内容", { kind: "chrome", bundleId: "com.google.Chrome" }],
    ["Chrome test form", "填写 Chrome 测试表单 file:///tmp/skfiy-form.html 字段 #name=skfiy 点击 #submit 并提取正文", { kind: "chrome", bundleId: "com.google.Chrome" }],
    ["current Chrome page", "观察 Chrome 当前页面并提取正文", { kind: "chrome", bundleId: "com.google.Chrome" }],
    ["Finder target folder", "整理 Finder 测试文件夹 /tmp/skfiy-demo", { kind: "finder", bundleId: "com.apple.finder" }],
    ["current Finder folder", "整理 Finder 当前文件夹", { kind: "finder", bundleId: "com.apple.finder" }],
    ["selected Finder folder", "整理 Finder 选中文件夹", { kind: "finder", bundleId: "com.apple.finder" }],
    ["Finder drag probe", "探测 Finder 拖拽测试文件夹 /tmp/skfiy-demo", { kind: "finder", bundleId: "com.apple.finder" }],
    ["Finder item drag/drop", "拖放 Finder 测试文件夹 /tmp/skfiy-demo", { kind: "finder", bundleId: "com.apple.finder" }],
    ["tmux money-run", "监督 tmux money-run-goal 这个 session", { kind: "tmux_supervision", sessionName: "money-run-goal" }],
    ["explicit Ghostty", "在 Ghostty 执行 pwd", { kind: "ghostty", bundleId: "com.mitchellh.ghostty" }]
  ])("routes verified lane: %s", (_name, command, expected) => {
    expect(selectCommandRoute(command)).toEqual(expected);
  });

  it("treats generic visible-app control as a staged readiness gap", () => {
    for (const command of [
      "用 TextEdit 输入 hello",
      "在 Safari 点击登录按钮",
      "点当前屏幕可见按钮",
      "观察当前可见 app"
    ]) {
      const route = selectCommandRoute(command);

      expect(route).toMatchObject({ kind: "needs_clarification" });
      if (route.kind !== "needs_clarification") {
        throw new Error(`Expected needs_clarification route, got ${route.kind}`);
      }
      expect(route.reason).toContain("staged Computer Use readiness gap");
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

  it("separates chat from ambiguous shell-like text", () => {
    for (const command of ["pbpaste", "pwd", "执行 pwd", "创建 skfiy-demo 文件夹"]) {
      expect(selectCommandRoute(command)).toEqual({
        kind: "needs_clarification",
        reason: "No supported desktop control route matched this request."
      });
    }

    for (const prompt of ["hello", "你好 skfiy，请用一句话回复。", "你是谁，能做什么"]) {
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
