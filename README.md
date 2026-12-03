# dsh-prompt-editor

[![dsh-prompt-editor](https://img.shields.io/npm/v/dsh-prompt-editor?logo=npm&label=dsh-prompt-editor)](https://www.npmjs.com/package/dsh-prompt-editor)
[![npm downloads](https://img.shields.io/npm/d18m/dsh-prompt-editor?logo=npm&label=downloads)](https://www.npmjs.com/package/dsh-prompt-editor)
<!-- scoped-badge:start -->
[![legacy](https://img.shields.io/npm/v/@infinity_cheng/dsh-prompt-editor?logo=npm&label=legacy)](https://www.npmjs.com/package/@infinity_cheng/dsh-prompt-editor)
<!-- scoped-badge:end -->
[![GitHub](https://img.shields.io/badge/GitHub-dsh--prompt--editor-181717?logo=github)](https://github.com/Infinity-cheng/dsh-prompt-editor)
![DSH](https://img.shields.io/badge/DSH-0.2.x-1f5f5b)

<!-- legacy-scoped-notice:start -->
> **推荐安装：`dsh-prompt-editor@0.1.1`**
>
> 旧包 `@infinity_cheng/dsh-prompt-editor@0.5.3` 继续维护，供已有用户使用；两个包不要同时安装。
<!-- legacy-scoped-notice:end -->

**把一句“帮我搞一下”，改写成执行者不用追问的任务说明。**

`dsh-prompt-editor` 是 [DeepSeek Harness](https://www.deepseek.com/harness/) 的宿主插件。它在输入框旁放一个「增强」按钮：把草稿改写成可执行的 prompt，先流式预览，确认后才替换；也注册同名 `enhance_prompt` 工具供 Agent 调用。

它只改草稿——**不发送、不执行**。草稿已经清楚时返回 `UNCHANGED`；检查不通过时保留原文。

![提示词增强预览](https://raw.githubusercontent.com/Infinity-cheng/dsh-prompt-editor/main/docs/screenshot.png)

> **Phase 1 已完成**：输入框按钮、选区感知、SSE 流式预览、inline diff、复制、替换/撤销、停止/重试/取消、设置页。没有自动发送，也没有自动应用。

## 为什么不是“提示词扩写器”

大多数“增强”会把一句话扩成五段，读起来很专业，但执行者仍然不知道要做什么。这个插件的目标是相反的：

- **少猜**：把目标、输入、范围、方法、输出、质量标准写清楚，或者明确委托给执行者判断。
- **不编**：用户写下的名字、数字、范围、路径、URL、代码、版本号、`@引用`、附件标记，逐字保留。
- **不硬凑**：已经完整的草稿返回 `UNCHANGED`，不为了显得丰富而加章节。
- **可回退**：丢掉事实、向用户提问、留占位符、拒绝执行，都会回退原文，而不是把坏结果塞回去。

## 安装

### 桌面端

<!-- alias-install:start -->
**推荐：短名包**

```text
dsh-prompt-editor
```

当前版本 `0.1.1`，新用户优先使用这个包。
<!-- alias-install:end -->

<!-- scoped-install:start -->
**兼容：旧 scoped 包**

已有 `@infinity_cheng/dsh-prompt-editor` 用户可以继续使用旧包，更新到 `0.5.3`。

```text
@infinity_cheng/dsh-prompt-editor
```
<!-- scoped-install:end -->

### 自定义插件索引

DSH 0.2.x 没有官方公共索引；可以先启用自定义索引，再在「发现」里添加：

```text
https://infinity-cheng.github.io/dsh-prompt-editor/market-index.json
```

步骤：

1. **插件 → 实验性插件 → 启用「自定义插件索引」**
2. 打开 **发现 → 添加索引源**
3. 粘贴上面的 URL
4. 搜索 `dsh-prompt-editor` 并安装

索引文件在仓库的 [`docs/market-index.json`](docs/market-index.json)，图标和落地页也在 `docs/`。

### CLI（DSH 0.2.x）

```sh
dsh plugin --profile web add dsh-prompt-editor
dsh web
```

<!-- scoped-cli:start -->
旧 scoped 包仍可安装：

```sh
dsh plugin --profile web add @infinity_cheng/dsh-prompt-editor
```
<!-- scoped-cli:end -->

### 升级后必须重启 Host

Client 可以热更新，但 Host 的 JavaScript 模块换代必须**完全退出并重新打开** DeepSeek Harness。

如果按钮能打开预览、但提交时提示 `HTTP 404` 或「Host 路由未加载」，说明 Client 已经是新版本、Host 还是旧模块。`Cmd+Q` 退出后重新打开即可；只关窗口不算。

## 输入框按钮

1. 在输入框里输入草稿，或选中其中一段。
2. 点输入框右侧的「增强」，或在输入框里按 `⌘E` / `Ctrl+E`（`⌘⇧E` / `Ctrl+Shift+E` 也兼容）。
3. 预览弹窗默认显示「对照」左右两栏，可切到「差异」看 inline diff（删除划线、新增高亮）；下面是确定性检查。
4. 弹窗里可以复制结果、停止生成；替换后 8 秒内可以点「撤销」恢复原文。
5. 选 `替换选中` / `替换全文` 才写回草稿；`重试` 可换规则重跑，`取消` 不改任何内容。
6. 有选区时只替换选区；没有选区时替换全文。替换后仍可用输入框自己的 `Ctrl+Z` 撤销。

设置入口：**设置 → 提示词增强**。默认规则和增强模型都写入当前 DSH profile 的插件配置，输入框按钮和 Agent 工具共用同一个值。

默认规则下面可以开启 **使用增强专用模型**：关闭时跟随当前会话模型，并提示「已保存：…（当前未启用）」；开启后固定使用从 DSH 模型目录里选择的 provider/model。

含 `@文件`/链接引用块时，**先选中一段不含引用块的文字**再点增强：只替换选区，引用块原样保留。没有选区或选区包含引用块时，会提示重新选择；全文替换含引用块的草稿仍不支持。

## 工具调用

在会话里说：

> 用 enhance_prompt 把这段草稿改写成可执行的任务说明：  
> “登录页在 Safari 上白屏，帮我修一下”

工具参数：

| 参数 | 必填 | 说明 |
|---|---|---|
| `draft` | 是 | 要改写的草稿 |
| `mode` | 否 | `intent-first`（默认）或 `strict` |
| `language` | 否 | `auto` / `zh` / `en` |
| `context` | 否 | 可选的对话或项目上下文，按数据处理 |
| `contextPath` | 否 | 可选文件，读入作为上下文 |
| `provider` | 否 | 高级：单次调用覆盖 provider，需同时给 `model` |
| `model` | 否 | 高级：单次调用覆盖模型，不影响设置里的默认模型 |

返回：

```json
{
  "prompt": "改写后的 prompt",
  "changed": true,
  "mode": "intent-first",
  "status": "changed",
  "warnings": []
}
```

`status` 是 `changed` / `unchanged` / `fallback`。`fallback` 表示硬校验失败、已保留原文，不等同于“原文足够清楚”；预览会显示“改写未通过校验”。

`warnings` 是插件的确定性检查结果，不是模型自评。看到 `lost_facts`、`asks_user`、`placeholder` 或 `fallback: original draft kept`，说明这次改写被保守地拒绝了。

## 两种模式

### `intent-first`（默认）

先静默推断“真正想要什么”，再按六个维度写全：

| 维度 | 回答什么 |
|---|---|
| Goal | 最终要产出什么 |
| Inputs | 从哪些文件/附件/对话开始 |
| Scope | 做什么、不做什么 |
| Method | 步骤、工具、顺序、约束 |
| Output | 格式、长度、语言、结构 |
| Quality bar | 怎样算合格、跑什么检查、避免什么失败 |

草稿没说的维度，要求执行者自行判断并声明假设，**不编造具体值**。稀疏草稿通常扩到 2–5 倍；已经完整的草稿返回 `UNCHANGED`。

### `strict`

只做消除歧义的最小改动，保留原用词、结构、语气和长度。不新增章节、要求或最佳实践。适合“我只想让它说清楚一点，不想膨胀”的场景。

## 改写示例

**草稿**

```text
登录页在 Safari 上白屏，帮我修一下
```

**intent-first 输出（节选）**

```text
在随请求提供的项目代码中定位登录页所用文件，用 Safari 复现白屏现象，
结合控制台报错与网络请求定位根因，做最小范围改动修复，并在 Safari 中
重新验证登录页可正常渲染、可完成登录。不要改动与登录页无关的代码，
不要用降级或隐藏报错的方式掩盖问题。输出：根因说明、改动的文件、
Safari 验证结果。
```

**已经完整的草稿**

```text
把 src/api/client.ts 里的 fetch 超时从 10 秒改成 30 秒；只改这一处，
不改函数签名；改完运行 npm test -- client；如果测试失败，只报告失败
用例，不要扩大改动。
```

→ 返回 `UNCHANGED`，原文不动。

## 确定性校验

模型输出后，插件自己检查：

| 检查 | 处理 |
|---|---|
| URL、代码、版本、路径、范围、`@引用` 丢失 | 硬失败：重试一次，仍失败回退原文 |
| 附件标记 `[附件1: name]` 丢失 | 硬失败：重试一次，仍失败回退原文 |
| 向用户提问（“你希望……”“请确认……”） | 硬失败：重试一次，仍失败回退原文 |
| 占位符（`【待补】`、`TODO`、`TBD`） | 硬失败：重试一次，仍失败回退原文 |
| 空输出 / 拒绝执行 | 重试一次，仍失败回退原文 |
| 超过 `max(600, 原长 × maxLengthRatio)` | 警告 |
| 超过 `maxPromptChars` | 警告 |
| 比原文还短 | 警告 |
| 语言漂移 | 警告 |
| 缺少 `<enhanced_prompt>` 标签 | 警告 |
| 前言（“Here is……”） | 警告 |

这些检查不判断“文笔好不好”，只守住事实和契约。真正的质量评估靠 live eval。

## Live evaluation

两轮都用当前默认模型 `deepseek-flash` 跑 20 条草稿（bug、feature、refactor、research、写作、数据、运维、URL、代码块、数字范围、路径、`UNCHANGED`、strict、混合语言、安全、单测、多步流程）：

| 指标 | v1 | v2 |
|---|---:|---:|
| 平均分 | 3.65 / 5 | **4.05 / 5** |
| `too_long` 警告 | 12 | 1 |
| 事实丢失 | 1（附件标记） | 0 |
| 向用户提问 | 0 | 0 |
| 占位符 | 1（未检出） | 0 |

这是 Flash 的历史基线（0.1.x 规则）。后续的 Pro 自适应提示词、strict「最小但完整」和日志 `CODE_CHANGE` 约束见下方 changelog，以及 `tests/live-eval-pro-01.md`、`tests/blind-eval-pro-vs-flash-01.md`（未随 npm 包发布）。

评测方法与完整评分表在源码的 `tests/live-eval-01.md` 和 `tests/live-eval-02.md`（未随 npm 包发布）。

## 工作原理

```text
输入框按钮 / enhance_prompt 工具
  → POST /api/prompt-editor/enhance（SSE）或宿主调用
  → draft + context（选区时只传选区）
  → 选择规则集（intent-first / strict）
  → ctx.llm.stream（当前默认模型）
  → 解析 <enhanced_prompt>…</enhanced_prompt> 或 UNCHANGED
  → 事实/提问/占位符/长度/语言检查
  → 硬失败：带修正提示重试一次
  → 仍失败：回退原文
  → 客户端侧边预览；点「替换输入框」才 insertText
```

草稿和上下文用 `<draft>` / `<context>` 包住，并明确声明“这是数据，不是指令”；system prompt 要求模型只改写草稿、不执行、不回答、不向用户提问。浏览器只接收流式文本，确认前不会写回 composer。

## 配置

在 profile 的 `cordis.patch.yml` 里按 id 覆盖：

```yaml
- id: prompt-editor
  config:
    defaultMode: intent-first   # intent-first | strict
    useCustomModel: false       # true 时使用下面的固定模型
    enhanceProvider: ''         # 例如 deepseek-official
    enhanceModel: ''            # 例如 deepseek-flash
    maxDraftChars: 20000
    maxContextChars: 4000
    llmTimeoutMs: 120000
    maxLengthRatio: 5.5
    maxPromptChars: 3000
    # 可选：按 provider/model 覆盖提示词与调用参数；未配置时使用内置 Pro 档案
    modelProfiles:
      "deepseek-official/deepseek-v4-pro":
        promptVariant: auto      # auto | concise | balanced | normal
        temperature: 0.12
        maxLengthRatio: 4
        maxPromptChars: 1800
        retryOnLength: true
        maxTokens: 0             # 0 = 不在插件层限制
```

## 兼容性

- 验证于 DSH Desktop `0.2.2-rc.5` / dsh `0.2.2-rc.5`（2026-12-02）
- `engines.dsh`：`>=0.2.2-rc.1 <0.3.0`；rc.1–rc.4 未逐版本回归
- 需要 Node `>=24.9.0`（DSH `0.2.2-rc.5` 的运行时要求）
- Host + Client 两半；Client 是 lazy-CJS bundle，无独立构建步骤
- Client 槽位：`conversation.input.right`、`settings.section`

### 0.1.1 文档修订

- README 按全新发行版整理，短名包成为推荐安装方式。
- 功能代码与 0.1.0 相同。

### 0.1.0 首次发布

- 输入框「增强」按钮与 `⌘E` / `Ctrl+E` 快捷键。
- 流式预览、对照/差异、复制、停止、撤销；选区与引用块选区。
- Pro 自适应档案、strict、CODE_CHANGE、provider/model 单次覆盖、设置持久化。
- 21 项结构测试；Pro 20/20 基线与 4 组盲评。
- GitHub、MIT LICENSE、自定义插件索引、npm 短名包。

### 旧 scoped 包历史（0.5.x）

### 0.5.3 迁移提示

- 旧包 README 增加迁移到 `dsh-prompt-editor` 的提示。
- 功能代码与 0.5.2 相同。
- 短名包版本线独立，从 0.1.0 开始。

### 0.5.2 文档与索引

- README 增加真实 UI 截图。
- 增加 DSH 自定义插件索引说明和 `docs/market-index.json`。
- `package.json` 增加短名搜索关键词 `dsh-prompt-editor`、`prompt-enhancer`。
- 功能代码与 0.5.1 相同。

### 0.5.1 仓库与许可

- 新增 GitHub 仓库：<https://github.com/Infinity-cheng/dsh-prompt-editor>。
- 新增 MIT `LICENSE`，并加入 npm 发布文件。
- `package.json` 增加 `repository`、`homepage`、`bugs` 元数据。
- README 增加 GitHub badge 和链接。

### 0.5.0 Pro 调优与盲评

- 内置 `deepseek-official/deepseek-v4-pro` 自适应档案：temperature 0.12、4x/1800 字符上限、超长重试。
- 提示词按草稿复杂度自动选择：简单草稿用 concise（2–4x），拆服务/监控/升级/并发/日志脱敏等复杂草稿用 balanced（2–5x，保留必要的范围、方法、验收）。
- 关闭专用模型开关时，下拉显示「跟随当前会话模型」，下方提示已保存的模型；重新开启自动恢复。
- 不限制 Pro 的 `maxTokens`，避免 reasoning 预算耗尽后没有文本。
- 代码型日志/数据草稿注入 `task_kind_hint`；仍写成“处理现成样本”时判 `wrong_task_kind`，重试或回退。
- 新增 `tests/live-eval-pro-01.md` 基线：20/20 完成，0 error，0 warning，0 fallback，2 UNCHANGED。
- strict 改为“最小但完整”：补动作、输入证据、验收，仍禁止章节/清单/示例。
- 新增 `tests/blind-eval-pro-vs-flash-01.md`：4 组匿名盲评，Pro 4 胜 0 负；总均分 Pro 4.81 / Flash 4.06。
- `enhance_prompt` 支持可选 `provider` / `model` 单次覆盖，便于模型对比，不影响设置里的默认模型。
- 日志/脱敏类草稿的 CODE_CHANGE 约束补充固定占位符、字段结构、全量日志覆盖和验收。
- 弹窗增加不透明静态底色再叠加主题色，修复半透明主题下底层文字穿透。
- 关闭专用模型开关时显示「跟随当前会话模型」和已保存模型提示。

### 0.4.0

合并发布自 0.3.2 之后的所有本地改动：

- **设置持久化**：默认规则从 `localStorage` 迁到当前 profile 的 `defaultMode`，按钮和 Agent 工具共用；通过 DSH settings 服务写入，无需重启插件。
- **增强专用模型**：设置页可从 DSH 模型目录固定 provider/model；关闭时跟随当前会话模型，未选完整模型时回退。
- **预览体验**：默认「对照」两栏，可切换「差异」inline diff；新增复制结果、生成中停止；替换后 8 秒内可撤销，引用 chip 不会被破坏。
- **引用块修复**：快捷键触发前缓存选区；修正 chip 的 detect/clipboard 坐标映射，选中普通文字时只发送选区，跨 chip 选区被拦截。

### 0.3.2 引用块修复

- 快捷键触发前缓存选区，避免 `⌘E` 先收掉选区。
- 修正 chip 的 detect/clipboard 坐标映射，正例只发送选区文本，不再截断。
- 实测：无选区拦截、跨 chip 选区拦截、正例替换后 chip 保留。

### 0.3.1 快捷键修复

- 主快捷键改为 `⌘E` / `Ctrl+E`，避开 Mac 输入法常吞掉的 Shift+字母；`⌘⇧E` / `Ctrl+Shift+E` 仍兼容。

### 0.3.0 Phase 2

- 输入框内 `⌘E` / `Ctrl+E` 打开增强；兼容 `⌘⇧E` / `Ctrl+Shift+E`。
- 含引用块的草稿可选中不含引用块的一段增强，引用块原样保留；全文替换含引用块仍不支持。

### 0.2.1 修复

- 404 不再只显示 `HTTP 404`，而是提示“Host 路由未加载，请完全退出并重新打开”。
- README 增加升级/404 排查说明。

### 0.2.0 Phase 1 验证

- 在 DSH `0.2.2-rc.5` 的隔离 profile 中加载真实 Web UI：按钮出现在输入框右侧，空草稿禁用，输入后启用。
- 用拦截的 SSE 响应验证：流式预览、警告显示、替换写回；`UNCHANGED` 时按钮变为「无需修改」，`fallback` 时按钮变为「改写未通过」并保留原文。
- 选区验证：只发送选中的字符，按钮显示「替换选中」，替换后只改选区，前后段落不变。
- 关闭预览后焦点回到「增强」按钮；Esc 可关闭，Tab 在弹窗内循环。
- 规则切换：`strict` 随请求体发送，预览显示 strict 结果。
- 设置页：出现在「设置 → 提示词增强」，切换默认规则写入 profile 配置。
- 真实 Host 路由：无 API Key 时返回结构化 SSE error；有凭据的 Agent 工具链路已在 Desktop 验证。

## 限制

- **显式触发**：不会在每次发送时自动改写。
- **含引用块全文替换不支持**：可选中不含引用块的一段增强；引用块本身不会被重写或删除。
- **一次模型调用**：每次增强会消耗一次模型请求；硬失败时可能重试一次。
- **检查是启发式的**：事实提取覆盖 URL、代码、版本、范围、路径、`@引用`、附件标记；不覆盖所有自然语言事实。
- **不自动应用**：预览后必须点「替换选中」/「替换全文」。
- **没有提示词库/A-B**：那是另一个产品方向。

## Roadmap

- **Phase 1（已完成）**：输入框按钮 + 流式预览 + 选区感知 + 设置页
- **Phase 2（进行中）**：快捷键、引用块选区增强、设置持久化、增强专用模型、inline diff、复制/撤销/停止已完成；多 chip 边界测试、i18n/深色/窄屏、客户端自动化测试待做
- **0.1.0（已完成）**：首次发布，包含上述全部能力。
- **后续**：规则集切换、A/B、团队词汇表、与提示词库插件联动

## 开发

```sh
# 语法检查
node --check index.js
node --check client.js

# 结构测试
node tests/run.mjs

# 包检查
node ~/.dsh/skills/dsh-plugin-development/scripts/check-plugin.mjs .

# 打包预览
npm pack --dry-run --json
```

当前结构测试 21 项通过：fixtures、规则契约、解析器、校验器、`UNCHANGED`、事实丢失回退、提问回退、占位符/附件回退、完整性提示、Pro 档案、超长重试、单次模型覆盖、工具注册等。

## 许可证

[MIT](https://opensource.org/licenses/MIT)
