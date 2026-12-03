### 0.1.1 文档修订

- README 按全新首发版本整理，移除旧版本历史。
- 无功能代码变化；功能列表见下方 0.1.0。

### 0.1.0 首次发布

`dsh-prompt-editor` 的首次发布，功能覆盖：

**提示词增强**

- 输入框「增强」按钮，以及 `⌘E` / `Ctrl+E` 快捷键；兼容 `⌘⇧E` / `Ctrl+Shift+E`。
- 流式预览、对照/差异切换、复制结果、停止生成。
- 选区感知：只增强选中文字，替换后只改选区；替换后 8 秒内可撤销。
- 引用块选区：快捷键触发前缓存选区；修正 chip 的 detect/clipboard 坐标映射；跨 chip 选区拦截；引用块原样保留。
- 草稿已清楚时返回 `UNCHANGED`；检查失败时保留原文；Host 路由未加载时给出明确的 404 排查提示。

**模型与规则**

- 意图优先、最小改动两种规则；strict 采用“最小但完整”：补动作、输入证据和验收，不堆章节。
- Pro 自适应档案：temperature 0.12、4x/1800 字符上限、超长重试；简单草稿使用 concise，复杂草稿使用 balanced。
- 不限制 Pro 的 `maxTokens`，避免 reasoning 预算耗尽后没有文本。
- 日志/脱敏类草稿注入 `CODE_CHANGE` 约束：固定占位符、字段结构、全量日志覆盖和验收，防止写成“处理现成样本”。
- `enhance_prompt` 支持可选的 `provider` / `model` 单次覆盖，便于模型对比，不影响默认设置。
- 设置页可固定增强专用模型；关闭时跟随当前会话模型，并显示已保存的模型。
- 设置写入当前 DSH profile，换浏览器或清缓存都不会丢。

**界面**

- 默认「对照」两栏，可切换「差异」inline diff。
- 弹窗使用不透明静态底色再叠加主题色，修复半透明主题下的底层文字穿透。
- Esc 关闭，Tab 在弹窗内循环，关闭后焦点回到「增强」按钮。

**验证**

- 在 DSH 0.2.2-rc.5 的隔离 profile 中加载真实 Web UI，验证按钮、流式预览、警告、替换、`UNCHANGED`、fallback、选区和引用块。
- 结构测试 21 项通过；Pro 基线 20/20 完成、0 error、0 warning、0 fallback、2 个 `UNCHANGED`。
- 4 组匿名盲评：Pro 4 胜 0 负，均分 Pro 4.81 / Flash 4.06。
- 覆盖设置持久化、SSE 错误、无 API Key 的结构化错误，以及 Host/Client 重启后的行为。

**分发**

- GitHub 仓库、MIT LICENSE、README 截图。
- DSH 自定义插件索引和 `docs/market-index.json`。
- npm 短名包 `dsh-prompt-editor`，使用独立版本线。
