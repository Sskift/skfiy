# skfiy 拯救计划

> 2026-08-19 · 基于 8 维并行诊断（537k tokens / 264 次工具调用 / 11.6 分钟），关键结论经主线程二次验证。

## 结论：不是烂尾，是窒息

核心代码是干净的 —— strict TypeScript 零 `any`、1580 个测试 45 秒全绿、构建链路全绿（今日已亲验 `tsc --noEmit` 零错误）。项目死于**流程膨胀与优先级倒挂**：25.8k LOC 的 dogfood 演戏程序、15+ 个产品面、72 个提交的"整个下版本"躺在本地分支上**没有任何远程备份**、零 CI。

拯救方式是**截肢 + 备份 + 合并皇冠分支 + 上 CI**，不是重写。

## 诊断总览

| 维度 | 状态 | 核心发现 |
|---|---|---|
| 产品方向 | 差 | 愿景清晰但膨胀到 15+ 产品面；M4 自动化监控已上 main，路线图自封的 #1 优先级（M1 first-run）在 main 上**零代码** |
| 架构 | 中 | 微观干净（155 源文件零 any），宏观失调：dashboard 占源码 39%（~22k LOC）且有**双前端**（React + 1674 行字符串内嵌 vanilla JS） |
| 测试 | 中 | 1580 全绿 / 45s；但 27% 测试代码在测工具而非产品，Electron 主进程（1247 行）**零覆盖**，且没有任何 CI 在跑它们 |
| 构建发布 | 中 | 装完依赖全绿（typecheck/vite/electron/swift/package 全过）；Apple 签名凭据全丢，签名路径是死的；lockfile 锁死 bnpm 内网源 |
| 分支卫生 | 差 | 21 分支 = 1 个皇冠（本地唯一副本）+ 2 个 678/679 提交的怪物死分支 + 13 个已合并可删 + 4 个子集分支 |
| 脚本工具 | 差 | smoke 是真 E2E（CDP 驱动真 app + 真 Chrome 扩展）；dogfood 是演戏：12 个 GitHub issue 全是 synthetic 自跑、全部 permission-blocked，零真实运行 |
| 依赖 | 中 | 8+8 极简且全部在用；但 Electron 39 已 EOL 四个大版本，带高危漏洞（GHSA-jmr9-qjv8-65gv） |
| 开发流程 | 差 | 最近 60 提交：3 个 feat、32 个 normalize/trim/slim churn；`.agentframe/` 是一次 50 分钟会话的废弃脚手架 |

## 保住什么（救援核心，~21k LOC）

- **产品核心**：renderer 6.5k + orchestrator 3.4k + computer-use 7.1k + assistant/personal 3.9k —— 小而干净，一个人能完全拥有
- **类型纪律**：strict TS、零 any/ts-ignore，tsc + vite + build 今日亲验全绿
- **测试网**：1580 测试 45s，82% 主源文件有同位测试 —— 大胆删代码的安全网
- **smoke-chrome**：真 E2E，CDP 驱动打包后的 app + 真 Chrome 扩展，断言真实提取文本/填表/敏感页暂停
- **皇冠分支** `codex/computer-use-loop`：72 提交整个下版本，merge-base = main 顶端（已亲验），零冲突
- **unsigned alpha 链路**：`alpha:artifact` → GitHub pre-release，gh 已认证，今天就能发
- **文档**：roadmap、non-goals、安全模型、readiness matrix —— 质量在 solo 项目里罕见

## 砍掉什么（~50k LOC 流程脂肪）

- **dogfood 全家桶**：13 脚本 12.4k + 13 测试 13.4k + 12 npm scripts + 12 个 synthetic issues（注意 dashboard 有 7 处引用要连带清）
- **`.agentframe/`**：未跟踪的废弃脚手架 —— 先把 `knowledge-gaps.json` 抢救成 `docs/known-gaps.md` 再删
- **2 个怪物分支**：`repair-gate` (678 commits) 与 `dashboard/skfiy-20260706200243` (679)，已被 main 的 ce588ab0 取代 —— 打 archive tag 后删
- **13 个已合并分支** + 3 个 stale worktree（其中 1 个有 ~200 行独有 delta 要先摘出来）
- **dashboard 内嵌 vanilla JS**：`dashboard-server.ts` 里 1674 行字符串前端，与 React 版双份维护
- **死文件**：`scripts/skfiy-cli.mjs`（bin 的死重复）、`plan-doc-status.test.ts`（测一个计划文档文件名，churn 22 次）
- **`KnowledgeGraph.tsx`**（1073 行）：没人能说出用户场景就删；`smoke:v2` 等 2 个无文档 smoke 目标补文档或删

## 拯救路线图

### P0 · 今天 · 保命：备份皇冠分支

72 个提交 / +71k LOC 的整个下版本只存在这台机器上，origin 上只有 main。

1. `git push origin codex/computer-use-loop` —— 全计划里**不可替代的一步**，磁盘坏了就全没了
2. `npm ci` —— 诊断期间实测 node_modules 曾缺 108 个包（@heroui 整个目录空过），以 lockfile 为准重装
3. `npm audit fix` —— 非 breaking，清掉 5 个漏洞里的 4 个
4. 验证三件套绿：typecheck（✓ 今日已亲验）+ `vitest run`（1580）+ `npm run build`

### P1 · 1–2 天 · 截肢：删掉 ~50k LOC 演戏代码

每一刀都有测试网兜底（死代码扫描全仓只发现 1 个孤儿模块）。

1. **删 dogfood**：13 脚本 + 13 测试 + 12 npm scripts + issue template，关闭 12 个 synthetic GitHub issues；连带清 dashboard 的 7 处 dogfood 引用
2. **删 `.agentframe/`**：先把 `knowledge-gaps.json` 的 7 个 gap 落成受 git 跟踪的 `docs/known-gaps.md`（这份诊断比任何现有文档都准）
3. **清分支**：给两个怪物分支打 archive tag 后删除；删 13 个已合并分支；皇冠合并后删 4 个子集分支
4. **清 worktree**：从 `agent-owned-executor-lifecycle` 摘出 ~200 行独有 delta（executor completeToolCall）落成小提交，然后移除全部 3 个 stale worktree
5. **删死文件**：`scripts/skfiy-cli.mjs`、`plan-doc-status.test.ts`

### P2 · 2–3 天 · 地基：让"绿"成为可验证的事实

诊断中最大的教训：typecheck 曾经挂了无人知晓，因为没有任何东西在跑它。

1. **上 CI**（全计划杠杆最高的一步）：GitHub Actions macOS runner，`npm ci && npm run typecheck && vitest run && npm run build`，on push/PR。gh token 已有 workflow scope，不需要新凭据
2. `.nvmrc` 写 22 + package.json 加 `engines` 和 `packageManager` 字段
3. 补 `.env.example`（Apple 发布凭据，仅签名时需要）
4. `npm run clean` 改成 `rm -rf dist`（现在留着 256MB 旧 .app 不清）
5. 27 个工具测试文件挪进独立 vitest project，让 `npm test` 反映产品健康

### P3 · 3–5 天 · 解冻：合并皇冠分支

`computer-use-loop` = first-run readiness + conversation continuity + clear task control + pet experience + bounded CU agent loop。已验证 merge-base 就是 main 顶端，无冲突。

1. CI 绿后**整体合并**（solo 项目把 72 提交切成可评审 PR 会再拖死一次；合并后用全套 smoke 验证兜底）
2. 合并后跑 smoke:cli / smoke:ui / smoke:chrome / smoke:dashboard 四件套
3. 这一步直接解决优先级倒挂：M1 功能上 main，删掉 4 个子集分支
4. **M4/M5 范围冻结**：已在 main 的 automation monitors 不删，但不再扩张，直到 M1+M2 验收标准通过

### P4 · 合并后 · 结构债：收敛重复，拆分巨石

43 个 "fix: normalize route outcome" 提交证明：不收敛契约，churn 会复发。

1. route-outcome 5 份拷贝收敛到 `shared/route-outcome.ts` 唯一实现，CI 加 grep 门禁禁止新增 `sanitize*RouteOutcome*`
2. 砍 dashboard 双前端：删字符串内嵌 vanilla JS，React 是唯一生产路径
3. god files 按面板域拆分：`model.ts` 4.6k / `dashboard-data.ts` 4.4k / `DashboardApp.tsx` 4k（有 3k+ 行测试网，低风险机械活）
4. **范围冻结**：Chrome 扩展（stock Chrome 146 有 live blocker）、MCP server、Codex plugin、money-run、KnowledgeGraph 全部 defer；agent provider 收敛到 Codex 一个，砍掉 claude-code/hermes 直到核心发布

### P5 · P3 稳定后 · 现代化：运行时升级

单独一个 pass，不和救援混在一起。

1. **Electron 39 → 43**：39 已 EOL 且带 extract-zip 高危路径穿越漏洞；依赖只有 8 个 prod，爆炸半径小，用 smoke 套件验证
2. TypeScript 5.9 → 7、Vite 7 → 8、jsdom 27 → 30、lucide 1.0 图标迁移

## 需要拍板的 4 个决策

这些是方向选择，不是技术问题。

1. **Dashboard 是产品还是内部工具？** —— 决定 ~22k LOC（39% 源码）的去向，也决定 P4 工作量
2. **computer-use-loop 怎么合？** —— 整体合并（推荐，速度本身就是风险控制）还是切片评审（稳但可能再拖数周）
3. **仓库受众是内部还是公开？** —— 现在 337 个包全部锁死 bnpm.byted.org，外网 `npm ci` 必挂
4. **Apple 签名怎么办？** —— 四个凭据全丢；unsigned-alpha 路径已端到端可用（推荐先走起来）

## 预期效果

- **−50k LOC**（~38%）演戏/死代码删除，核心 21k 全保留
- **分支 21 → 2**，皇冠上 origin 有备份
- **CI 0 → 1** 全绿门禁，typecheck 漂移不再无人知晓
- **72 commits** 整个下版本从本地唯一副本 → main，项目解冻，可发 alpha

---

方法论：8 个调查 agent 并行（产品/架构/测试/构建/分支/脚本/依赖/流程），全部结论要求 file:line 或命令输出作证。三条关键结论经主线程亲验：`tsc --noEmit` 零错误、`git merge-base main codex/computer-use-loop = 4157d32b`、dogfood 在 dashboard 有 7 处产品引用。
