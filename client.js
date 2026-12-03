window.__ModuleLoader__.load({
  id: '@infinity_cheng/dsh-prompt-editor',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    // react-dom is optional in the module table. Without it the dialog still
    // renders in place; with it, the overlay escapes the composer's transform.
    const createPortal = (() => {
      try {
        const dom = require('react-dom')
        if (typeof dom?.createPortal === 'function') return dom.createPortal.bind(dom)
        if (typeof dom?.default?.createPortal === 'function') return dom.default.createPortal.bind(dom.default)
      } catch {
        // No react-dom in this host.
      }
      return null
    })()

    const NS = 'prompt-editor'
    const MODES = ['intent-first', 'strict']
    const OPEN_TAG = '<enhanced_prompt>'
    const CLOSE_TAG = '</enhanced_prompt>'
    const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')
    const SHORTCUT_LABEL = IS_MAC ? '⌘E' : 'Ctrl+E'

    const FALLBACK = {
      'meta.title': '提示词增强',
      'meta.description': '在输入框旁改写草稿，预览后替换；不发送、不执行。',
      'button.label': '增强',
      'button.title': '改写草稿（不发送）',
      'button.empty': '先输入草稿',
      'button.busy': '正在发送或执行，暂时不能改写',
      'button.references': '含引用块：选中不含引用块的一段再增强',
      'button.shortcut': '快捷键：{combo}',
      'dialog.title': '提示词增强',
      'dialog.original': '原文',
      'dialog.enhanced': '改写结果',
      'dialog.selection': '已选中 {count} 字符',
      'dialog.whole': '全文',
      'dialog.mode': '规则',
      'dialog.cancel': '取消',
      'dialog.retry': '重试',
      'dialog.accept': '替换输入框',
      'dialog.replaceSelection': '替换选中',
      'dialog.replaceWhole': '替换全文',
      'dialog.fallback': '改写未通过校验，已保留原文。',
      'dialog.fallbackShort': '改写未通过',
      'dialog.done': '改写完成（{count} 条提示）',
      'dialog.unchanged': '原文已足够清楚，不需要修改。',
      'dialog.unchangedShort': '无需修改',
      'dialog.loading': '正在改写…',
      'dialog.failed': '未生成结果',
      'dialog.hostMissing': 'Host 路由未加载（HTTP 404）。请完全退出并重新打开 DeepSeek Harness，让 Host 加载 0.2.x。',
      'dialog.chipsSelect': '草稿含引用块。请先选中一段不含引用块的文字，再点增强。',
      'dialog.chipsOverlap': '选区包含引用块。请重新选择不含引用块的一段；引用块会原样保留。',
      'dialog.error': '改写失败：{message}',
      'dialog.stale': '草稿已变化，请重新打开。',
      'dialog.warnings': '校验提示',
      'dialog.close': '关闭',
      'dialog.view': '显示方式',
      'dialog.viewDiff': '差异',
      'dialog.viewSide': '对照',
      'dialog.diffTitle': '原文 → 改写',
      'dialog.diffLegend': '删除 / 新增',
      'dialog.copy': '复制',
      'dialog.copied': '已复制',
      'dialog.stop': '停止',
      'dialog.stopped': '已停止生成',
      'undo.done': '已替换',
      'undo.action': '撤销',
      'undo.close': '关闭撤销提示',
      'mode.intent-first': '意图优先',
      'mode.strict': '最小改动',
      'settings.nav': '提示词增强',
      'settings.title': '提示词增强',
      'settings.intro': '默认规则保存到当前 DSH profile，输入框按钮和 Agent 工具共用。',
      'settings.mode': '默认规则',
      'settings.modeHint': '意图优先会补全成任务说明；最小改动只消除歧义。',
      'settings.profileDefault': 'Profile 配置：{mode}',
      'settings.persisted': '保存后写入当前 profile 的插件配置，换浏览器或清缓存都不会丢。',
      'settings.saving': '保存中…',
      'settings.saveError': '保存失败：{message}',
      'settings.modelTitle': '增强模型',
      'settings.modelHint': '关闭时跟随当前会话模型；开启后固定使用下面的模型。',
      'settings.useCustomModel': '使用增强专用模型',
      'settings.modelLoading': '正在读取模型…',
      'settings.modelLoadError': '模型目录读取失败',
      'settings.modelPlaceholder': '跟随当前会话模型',
      'settings.modelChoose': '请选择模型',
      'settings.savedModel': '已保存：{model}（当前未启用）',
    }

    function makeText(t) {
      return (key, vars) => {
        let value
        try {
          value = typeof t === 'function' ? t(key, vars) : undefined
        } catch {
          value = undefined
        }
        if (typeof value !== 'string' || value === '' || value === key) value = FALLBACK[key] ?? key
        if (vars !== undefined) {
          value = value.replace(/\{(\w+)\}/g, (match, name) => (
            vars[name] === undefined ? match : String(vars[name])
          ))
        }
        return value
      }
    }

    /** Show only the prompt body while the model is still emitting its tagged answer. */
    /**
     * Map clipboard-text coordinates (the draft string) to the editor's
     * detect coordinates (a chip is one character) and back. Selection spans
     * and insertText use detect coordinates; the model needs clipboard text.
     */
    function draftSegments(draft, occurrences) {
      const chips = (Array.isArray(occurrences) ? occurrences : [])
        .map((chip) => {
          const offset = Number.isFinite(chip?.offset) ? chip.offset : chip?.start
          const length = Number.isFinite(chip?.length)
            ? chip.length
            : (Number.isFinite(chip?.end) && Number.isFinite(offset) ? chip.end - offset : chip?.clipboardText?.length)
          return { offset, length }
        })
        .filter((chip) => Number.isFinite(chip.offset) && Number.isFinite(chip.length)
          && chip.offset >= 0 && chip.length > 0)
        .sort((a, b) => a.offset - b.offset)

      const segments = []
      let detectCursor = 0
      let clipCursor = 0
      let shift = 0
      for (const chip of chips) {
        if (chip.offset > clipCursor) {
          const length = chip.offset - clipCursor
          segments.push({
            kind: 'text',
            detectStart: detectCursor,
            detectEnd: detectCursor + length,
            clipStart: clipCursor,
            clipEnd: chip.offset,
          })
          detectCursor += length
        }
        const detectStart = chip.offset - shift
        segments.push({
          kind: 'chip',
          detectStart,
          detectEnd: detectStart + 1,
          clipStart: chip.offset,
          clipEnd: chip.offset + chip.length,
        })
        detectCursor = detectStart + 1
        clipCursor = chip.offset + chip.length
        shift += chip.length - 1
      }
      if (clipCursor < draft.length) {
        const length = draft.length - clipCursor
        segments.push({
          kind: 'text',
          detectStart: detectCursor,
          detectEnd: detectCursor + length,
          clipStart: clipCursor,
          clipEnd: draft.length,
        })
      }
      return segments
    }

    function textSegmentFor(segments, span) {
      return segments.find((segment) => segment.kind === 'text'
        && span.start >= segment.detectStart && span.end <= segment.detectEnd
        && span.end > span.start)
    }

    function visibleText(raw) {
      const text = String(raw ?? '')
      if (/^\s*UNCHANGED\b/i.test(text)) return ''
      const start = text.indexOf(OPEN_TAG)
      if (start < 0) return ''
      let body = text.slice(start + OPEN_TAG.length)
      const end = body.indexOf(CLOSE_TAG)
      if (end >= 0) body = body.slice(0, end)
      return body.replace(/^\s+/, '')
    }

    async function readSse(response, onEvent) {
      const reader = response.body?.getReader()
      if (!reader) throw new Error('response has no body')
      const decoder = new TextDecoder()
      let buffer = ''
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let index
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, index)
            buffer = buffer.slice(index + 2)
            for (const line of frame.split('\n')) {
              if (!line.startsWith('data:')) continue
              const data = line.slice(5).trim()
              if (data === '') continue
              try {
                onEvent(JSON.parse(data))
              } catch {
                // Ignore a malformed frame; the final done event is authoritative.
              }
            }
          }
        }
      } finally {
        try {
          reader.releaseLock()
        } catch {
          // Already released by an abort.
        }
      }
    }

    const CSS = `
.dsh-prompt-editor-trigger{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.dsh-prompt-editor-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.dsh-prompt-editor-trigger:disabled{opacity:.45;cursor:default}
.dsh-prompt-editor-trigger svg{display:block;flex:0 0 auto}
.dsh-prompt-editor-overlay{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.38)}
.dsh-prompt-editor-dialog{display:flex;flex-direction:column;width:min(920px,100%);max-height:min(760px,88vh);overflow:hidden;background-color:var(--dsw-static-neutral-bluish-00,#fff);background-image:linear-gradient(var(--dsw-alias-bg-base),var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.28)}
body[data-ds-dark-theme] .dsh-prompt-editor-dialog{background-color:var(--dsw-static-neutral-bluish-950,#16171b)}
.dsh-prompt-editor-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dsh-prompt-editor-titleWrap{display:flex;align-items:center;gap:10px;min-width:0}
.dsh-prompt-editor-title{font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsh-prompt-editor-badge{padding:2px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;white-space:nowrap}
.dsh-prompt-editor-headActions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.dsh-prompt-editor-modeLabel{display:flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);font-size:12px}
.dsh-prompt-editor-select{height:28px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
.dsh-prompt-editor-iconBtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:18px;line-height:1;cursor:pointer}
.dsh-prompt-editor-iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dsh-prompt-editor-body{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:14px 16px;overflow:auto;min-height:0}
.dsh-prompt-editor-pane{display:flex;flex-direction:column;gap:6px;min-width:0}
.dsh-prompt-editor-paneTitle{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:500}
.dsh-prompt-editor-pre{margin:0;padding:10px 12px;min-height:96px;max-height:360px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;color:var(--dsw-alias-label-primary);font:12px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dsh-prompt-editor-muted{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;margin:0}
.dsh-prompt-editor-loading{display:flex;align-items:center;gap:6px;min-height:96px;padding:10px 12px;border:1px dashed var(--dsw-alias-border-l1);border-radius:10px;color:var(--dsw-alias-label-secondary);font-size:12px}
.dsh-prompt-editor-dots::after{content:'…';display:inline-block;animation:dshPromptEditorPulse 1.2s steps(4,end) infinite}
@keyframes dshPromptEditorPulse{0%{opacity:.2}50%{opacity:1}100%{opacity:.2}}
.dsh-prompt-editor-warnings{margin:0 16px 12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dsh-prompt-editor-warningsTitle{margin:0 0 4px;color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:500}
.dsh-prompt-editor-warnings ul{margin:0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dsh-prompt-editor-error{margin:0 16px 12px;padding:8px 10px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:8px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.dsh-prompt-editor-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-top:1px solid var(--dsw-alias-border-l1)}
.dsh-prompt-editor-footHint{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px}
.dsh-prompt-editor-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
.dsh-prompt-editor-btn{height:32px;padding:0 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.dsh-prompt-editor-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2)}
.dsh-prompt-editor-btn:disabled{opacity:.45;cursor:default}
.dsh-prompt-editor-btnPrimary{border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary-new-colorprimary-new-color,#2f6fed));color:var(--dsw-alias-label-on-color,#fff)}
.dsh-prompt-editor-btnPrimary:hover:not(:disabled){background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary-new-colorprimary-new-color,#2f6fed));filter:brightness(1.05)}
.dsh-prompt-editor-viewToggle{display:inline-flex;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.dsh-prompt-editor-viewToggle button{height:24px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer}
.dsh-prompt-editor-viewToggle button[aria-pressed="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.dsh-prompt-editor-diffPane{grid-column:1/-1}
.dsh-prompt-editor-diffHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsh-prompt-editor-diffLegend{color:var(--dsw-alias-label-secondary);font-size:11px}
.dsh-prompt-editor-diffPre ins{padding:0 2px;border-radius:3px;background:rgba(46,160,67,.18);color:inherit;text-decoration:none}
.dsh-prompt-editor-diffPre del{padding:0 2px;border-radius:3px;background:rgba(248,81,73,.16);color:var(--dsw-alias-label-secondary);text-decoration:line-through}
.dsh-prompt-editor-undoToast{position:fixed;right:24px;bottom:96px;z-index:1000;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 8px 30px rgba(0,0,0,.2);font-size:12px}
.dsh-prompt-editor-undoToast button{height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.dsh-prompt-editor-undoToast button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dsh-prompt-editor-undoToast .dsh-prompt-editor-iconBtn{width:24px;height:24px;border-color:transparent}
.dsh-prompt-editor-settings{display:flex;flex-direction:column;gap:10px;max-width:760px}
.dsh-prompt-editor-settings h2{margin:0;font-size:14px;line-height:22px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsh-prompt-editor-settings p{margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dsh-prompt-editor-settings .dsh-prompt-editor-error{margin:0}
.dsh-prompt-editor-settingsControl{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.dsh-prompt-editor-settingsModel{max-width:300px}
.dsh-prompt-editor-checkbox{width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-brand-primary-new-colorprimary-new-color,#2f6fed);cursor:pointer}
.dsh-prompt-editor-toggle{display:inline-flex;align-items:center;gap:7px;color:var(--dsw-alias-label-primary);font-size:12px;cursor:pointer;user-select:none}
.dsh-prompt-editor-savedModel{margin:0!important;color:var(--dsw-alias-label-secondary)!important;font-size:11px!important}
.dsh-prompt-editor-settingsRow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.dsh-prompt-editor-settingsCopy{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsh-prompt-editor-settingsTitle{color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:500}
.dsh-prompt-editor-settingsHint{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;margin:0}
@media (max-width:700px){.dsh-prompt-editor-overlay{padding:10px}.dsh-prompt-editor-body{grid-template-columns:1fr}.dsh-prompt-editor-head{align-items:flex-start;flex-direction:column}.dsh-prompt-editor-headActions{width:100%;justify-content:flex-end}.dsh-prompt-editor-foot{align-items:flex-start;flex-direction:column}.dsh-prompt-editor-actions{width:100%;justify-content:flex-end}}
`

    const ICON = h('svg', {
      width: 14,
      height: 14,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
    },
    h('path', { d: 'M4 20l4.2-1.1L20 7.1 16.9 4 5.1 15.8 4 20z' }),
    h('path', { d: 'M14.5 6.5l3 3' }))

    function diffTokens(before, after) {
      const tokenize = (value) => value.match(/[\p{Script=Han}]|[A-Za-z0-9_]+|[ \t]+|\n|[^\s]/gu) ?? []
      const a = tokenize(before)
      const b = tokenize(after)
      if (a.length * b.length > 2_500_000) {
        return [
          ...(before === '' ? [] : [{ type: 'del', text: before }]),
          ...(after === '' ? [] : [{ type: 'ins', text: after }]),
        ]
      }
      const width = b.length + 1
      const dp = new Uint32Array((a.length + 1) * width)
      for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
          dp[i * width + j] = a[i] === b[j]
            ? dp[(i + 1) * width + j + 1] + 1
            : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1])
        }
      }
      const ops = []
      let i = 0
      let j = 0
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
          ops.push({ type: 'equal', text: a[i] })
          i += 1
          j += 1
        } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
          ops.push({ type: 'del', text: a[i] })
          i += 1
        } else {
          ops.push({ type: 'ins', text: b[j] })
          j += 1
        }
      }
      while (i < a.length) {
        ops.push({ type: 'del', text: a[i] })
        i += 1
      }
      while (j < b.length) {
        ops.push({ type: 'ins', text: b[j] })
        j += 1
      }
      const merged = []
      for (const op of ops) {
        const last = merged[merged.length - 1]
        if (last !== undefined && last.type === op.type) last.text += op.text
        else merged.push({ ...op })
      }
      return merged
    }

    function InlineDiff({ before, after }) {
      const ops = useMemo(() => diffTokens(before, after), [before, after])
      return h('pre', { className: 'dsh-prompt-editor-pre dsh-prompt-editor-diffPre', tabIndex: 0 },
        ops.map((op, index) => op.type === 'equal'
          ? h('span', { key: index }, op.text)
          : h(op.type === 'del' ? 'del' : 'ins', { key: index }, op.text)))
    }

    async function copyToClipboard(value) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText !== undefined) {
          await navigator.clipboard.writeText(value)
          return true
        }
      } catch {
        // Fall through to the DOM copy path.
      }
      try {
        const area = document.createElement('textarea')
        area.value = value
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    function PreviewDialog({ state, text, onClose, onAccept, onRetry, onMode, onStop }) {
      const acceptRef = useRef(null)
      const cancelRef = useRef(null)
      const stopRef = useRef(null)
      const dialogRef = useRef(null)
      const copiedTimerRef = useRef(null)
      const [view, setView] = useState('side')
      const [copied, setCopied] = useState(false)

      useEffect(() => () => clearTimeout(copiedTimerRef.current), [])

      useEffect(() => {
        const timer = setTimeout(() => {
          if (state.loading) {
            if (stopRef.current !== null && stopRef.current.disabled === false) {
              stopRef.current.focus?.()
              return
            }
            cancelRef.current?.focus?.()
            return
          }
          const target = acceptRef.current !== null && acceptRef.current.disabled === false
            ? acceptRef.current
            : cancelRef.current
          target?.focus?.()
        }, 30)
        return () => clearTimeout(timer)
      }, [state.loading, state.result, state.stopped])

      useEffect(() => {
        setCopied(false)
      }, [state.result])

      const result = state.result
      const enhanced = result?.prompt ?? visibleText(state.raw)
      const fallback = result?.status === 'fallback'
      const unchanged = result !== null && result.changed === false && !fallback
      const stopped = state.stopped === true
      const canAccept = result !== null && result.changed === true && !fallback && state.loading !== true
      const canCopy = result !== null && state.loading !== true
      const warningCount = result?.warnings?.length ?? 0
      const statusText = state.loading
        ? text('dialog.loading')
        : stopped
          ? text('dialog.stopped')
          : state.error !== null
            ? text('dialog.failed')
            : fallback
              ? text('dialog.fallback')
              : unchanged
                ? text('dialog.unchanged')
                : result !== null
                  ? text('dialog.done', { count: warningCount })
                  : ''
      const acceptLabel = fallback
        ? text('dialog.fallbackShort')
        : unchanged
          ? text('dialog.unchangedShort')
          : state.selected
            ? text('dialog.replaceSelection')
            : text('dialog.replaceWhole')

      const copy = async () => {
        if (!canCopy || result === null) return
        const ok = await copyToClipboard(result.prompt)
        if (!ok) return
        setCopied(true)
        clearTimeout(copiedTimerRef.current)
        copiedTimerRef.current = setTimeout(() => setCopied(false), 1500)
      }

      const viewToggle = h('div', {
        className: 'dsh-prompt-editor-viewToggle',
        role: 'group',
        'aria-label': text('dialog.view'),
      },
      h('button', {
        type: 'button',
        'aria-pressed': view === 'side' ? 'true' : 'false',
        onClick: () => setView('side'),
      }, text('dialog.viewSide')),
      h('button', {
        type: 'button',
        'aria-pressed': view === 'diff' ? 'true' : 'false',
        onClick: () => setView('diff'),
      }, text('dialog.viewDiff')))

      const loadingPane = h('div', { className: 'dsh-prompt-editor-loading' },
        h('span', { className: 'dsh-prompt-editor-dots' }, text('dialog.loading')))

      const diffPane = h('section', { className: 'dsh-prompt-editor-pane dsh-prompt-editor-diffPane' },
        h('div', { className: 'dsh-prompt-editor-diffHead' },
          h('h3', { className: 'dsh-prompt-editor-paneTitle' }, text('dialog.diffTitle')),
          h('span', { className: 'dsh-prompt-editor-diffLegend' }, text('dialog.diffLegend'))),
        state.loading && enhanced === ''
          ? loadingPane
          : state.error !== null && result === null && enhanced === ''
            ? h('pre', { className: 'dsh-prompt-editor-pre', tabIndex: 0 }, text('dialog.failed'))
            : enhanced === '' && stopped
              ? h('pre', { className: 'dsh-prompt-editor-pre', tabIndex: 0 }, text('dialog.failed'))
              : h(InlineDiff, { before: state.source, after: enhanced }))

      const sidePanes = [
        h('section', { key: 'original', className: 'dsh-prompt-editor-pane' },
          h('h3', { className: 'dsh-prompt-editor-paneTitle' }, text('dialog.original')),
          h('pre', { className: 'dsh-prompt-editor-pre', tabIndex: 0 }, state.source)),
        h('section', { key: 'enhanced', className: 'dsh-prompt-editor-pane' },
          h('h3', { className: 'dsh-prompt-editor-paneTitle' }, text('dialog.enhanced')),
          state.loading && enhanced === ''
            ? loadingPane
            : h('pre', { className: 'dsh-prompt-editor-pre', tabIndex: 0 },
              enhanced !== ''
                ? enhanced
                : state.error !== null
                  ? text('dialog.failed')
                  : stopped
                    ? text('dialog.failed')
                    : (unchanged ? text('dialog.unchanged') : text('dialog.loading')))),
      ]

      const dialog = h('div', {
        className: 'dsh-prompt-editor-overlay',
        role: 'presentation',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose()
        },
      },
      h('div', {
        ref: dialogRef,
        className: 'dsh-prompt-editor-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': text('dialog.title'),
        'aria-busy': state.loading ? 'true' : 'false',
        onMouseDown: (event) => event.stopPropagation(),
        onKeyDown: (event) => {
          if (event.key !== 'Tab' || dialogRef.current === null) return
          const focusables = [...dialogRef.current.querySelectorAll('button:not([disabled]), select:not([disabled])')]
          if (focusables.length === 0) return
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        },
      },
      h('style', {}, CSS),
      h('div', { className: 'dsh-prompt-editor-head' },
        h('div', { className: 'dsh-prompt-editor-titleWrap' },
          h('span', { className: 'dsh-prompt-editor-title' }, text('dialog.title')),
          h('span', { className: 'dsh-prompt-editor-badge' },
            state.selected
              ? text('dialog.selection', { count: state.source.length })
              : text('dialog.whole'))),
        h('div', { className: 'dsh-prompt-editor-headActions' },
          viewToggle,
          h('label', { className: 'dsh-prompt-editor-modeLabel' },
            text('dialog.mode'),
            h('select', {
              className: 'dsh-prompt-editor-select',
              value: state.mode,
              disabled: state.loading || state.retryable === false,
              'aria-label': text('dialog.mode'),
              onChange: (event) => onMode(event.target.value),
            },
            h('option', { value: 'intent-first' }, text('mode.intent-first')),
            h('option', { value: 'strict' }, text('mode.strict')))),
          h('button', {
            type: 'button',
            className: 'dsh-prompt-editor-iconBtn',
            'aria-label': text('dialog.close'),
            title: text('dialog.close'),
            onClick: onClose,
          }, '×'))),
      h('div', { className: 'dsh-prompt-editor-body' },
        view === 'diff' ? diffPane : sidePanes),
      result?.warnings?.length > 0
        ? h('div', { className: 'dsh-prompt-editor-warnings' },
          h('p', { className: 'dsh-prompt-editor-warningsTitle' }, text('dialog.warnings')),
          h('ul', {}, result.warnings.map((warning) => h('li', { key: warning }, warning))))
        : null,
      state.error !== null
        ? h('p', { className: 'dsh-prompt-editor-error', role: 'alert' },
          text('dialog.error', { message: state.error }))
        : null,
      h('div', { className: 'dsh-prompt-editor-foot' },
        h('span', { className: 'dsh-prompt-editor-footHint', role: 'status', 'aria-live': 'polite' },
          statusText),
        h('div', { className: 'dsh-prompt-editor-actions' },
          h('button', {
            ref: cancelRef,
            type: 'button',
            className: 'dsh-prompt-editor-btn',
            onClick: onClose,
          }, text('dialog.cancel')),
          h('button', {
            type: 'button',
            className: 'dsh-prompt-editor-btn',
            disabled: !canCopy,
            onClick: () => { void copy() },
          }, copied ? text('dialog.copied') : text('dialog.copy')),
          state.loading
            ? h('button', {
              ref: stopRef,
              type: 'button',
              className: 'dsh-prompt-editor-btn',
              onClick: onStop,
            }, text('dialog.stop'))
            : h('button', {
              type: 'button',
              className: 'dsh-prompt-editor-btn',
              disabled: state.retryable === false,
              onClick: onRetry,
            }, text('dialog.retry')),
          h('button', {
            ref: acceptRef,
            type: 'button',
            className: 'dsh-prompt-editor-btn dsh-prompt-editor-btnPrimary',
            disabled: !canAccept,
            onClick: onAccept,
          }, acceptLabel)))))

      return createPortal !== null ? createPortal(dialog, document.body) : dialog
    }

    function ComposerButton(props) {
      const text = useMemo(() => makeText(props.t), [props.t])
      const draft = props.useInput((state) => state.draft) ?? ''
      const draftRev = props.useInput((state) => state.draftRev)
      const phase = props.useInput((state) => state.phase) ?? 'plain'
      const occurrences = props.useInput((state) => state.occurrences) ?? []
      const inputActions = props.inputActions

      const [open, setOpen] = useState(false)
      const [state, setState] = useState(null)
      const [defaultMode, setDefaultMode] = useState('intent-first')
      const [undo, setUndo] = useState(null)
      const abortRef = useRef(null)
      const undoTimerRef = useRef(null)
      const mountedRef = useRef(true)
      const triggerRef = useRef(null)
      const selectionCacheRef = useRef(null)

      useEffect(() => () => {
        mountedRef.current = false
        abortRef.current?.abort()
        clearTimeout(undoTimerRef.current)
      }, [])

      useEffect(() => {
        let cancelled = false
        fetch('/api/prompt-editor/settings', { credentials: 'same-origin' })
          .then((response) => response.ok ? response.json() : null)
          .then((body) => {
            if (cancelled || body?.ok !== true) return
            if (MODES.includes(body.values?.defaultMode)) setDefaultMode(body.values.defaultMode)
          })
          .catch(() => {})
        const onMode = (event) => {
          if (MODES.includes(event?.detail)) setDefaultMode(event.detail)
        }
        window.addEventListener('dsh-prompt-editor:mode', onMode)
        return () => {
          cancelled = true
          window.removeEventListener('dsh-prompt-editor:mode', onMode)
        }
      }, [])

      const close = useCallback(() => {
        abortRef.current?.abort()
        abortRef.current = null
        setOpen(false)
        setState(null)
        requestAnimationFrame(() => triggerRef.current?.focus?.())
      }, [])

      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open, close])

      const run = useCallback(async (source, span, selected, mode, context) => {
        abortRef.current?.abort()
        const controller = new AbortController()
        abortRef.current = controller
        setState({ source, span, selected, mode, context, raw: '', result: null, error: null, loading: true, retryable: true, stopped: false })
        let sawDone = false

        try {
          const response = await fetch('/api/prompt-editor/enhance', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ draft: source, mode, language: 'auto', sessionId: props.sessionId, context }),
            signal: controller.signal,
          })
          if (!response.ok) {
            let message = response.status === 404
              ? text('dialog.hostMissing')
              : `HTTP ${response.status}`
            try {
              const body = await response.json()
              if (response.status !== 404 && typeof body?.error === 'string') message = body.error
            } catch {
              // Keep the status message.
            }
            throw new Error(message)
          }

          await readSse(response, (event) => {
            if (!mountedRef.current) return
            if (event.type === 'done') sawDone = true
            setState((previous) => {
              if (previous === null) return previous
              if (event.type === 'delta') {
                return { ...previous, raw: previous.raw + (typeof event.text === 'string' ? event.text : '') }
              }
              if (event.type === 'reset') return { ...previous, raw: '' }
              if (event.type === 'done') {
                return { ...previous, result: event, raw: event.prompt ?? previous.raw, error: null, loading: false, stopped: false }
              }
              if (event.type === 'error') {
                return { ...previous, error: typeof event.message === 'string' ? event.message : 'unknown error', loading: false, stopped: false }
              }
              return previous
            })
          })

          if (!sawDone && !controller.signal.aborted) {
            setState((previous) => previous !== null && previous.loading
              ? { ...previous, error: 'stream ended before the result', loading: false }
              : previous)
          }
        } catch (error) {
          if (error?.name === 'AbortError' || !mountedRef.current) return
          setState((previous) => previous === null ? previous : {
            ...previous,
            error: error instanceof Error ? error.message : String(error),
            loading: false,
          })
        }
      }, [props.sessionId, text])

      const openDialog = useCallback((providedSpan) => {
        if (inputActions === undefined || typeof inputActions.captureInsertion !== 'function') return
        let span = providedSpan
        if (span === undefined || span === null) {
          try {
            span = inputActions.captureInsertion()
          } catch {
            return
          }
        }
        if (span === null || span === undefined || !Number.isFinite(span.start) || !Number.isFinite(span.end)) return
        if (span.draftRev !== undefined && draftRev !== undefined && span.draftRev !== draftRev) return
        const selected = span.end > span.start
        const segments = draftSegments(draft, occurrences)
        const hasChips = segments.some((segment) => segment.kind === 'chip')
        const mode = defaultMode
        if (hasChips && !selected) {
          setOpen(true)
          setState({
            source: draft, span, selected: false, mode, context: undefined, raw: '',
            result: null, error: text('dialog.chipsSelect'), loading: false, retryable: false,
          })
          return
        }
        let source = draft
        if (selected) {
          const segment = textSegmentFor(segments, span)
          if (hasChips && segment === undefined) {
            setOpen(true)
            setState({
              source: draft.slice(span.start, span.end), span, selected: true, mode, context: undefined, raw: '',
              result: null, error: text('dialog.chipsOverlap'), loading: false, retryable: false,
            })
            return
          }
          source = segment === undefined
            ? draft.slice(span.start, span.end)
            : draft.slice(
              segment.clipStart + (span.start - segment.detectStart),
              segment.clipStart + (span.end - segment.detectStart),
            )
        }
        if (source.trim() === '') return
        setOpen(true)
        run(source, span, selected, mode, hasChips ? draft : undefined)
      }, [draft, draftRev, defaultMode, inputActions, occurrences, run, text])

      useEffect(() => {
        if (inputActions === undefined || typeof inputActions.captureInsertion !== 'function') return undefined
        const remember = () => {
          try {
            const span = inputActions.captureInsertion()
            if (span !== null && span !== undefined && span.end > span.start) selectionCacheRef.current = span
          } catch {
            // The editor may be between revisions; keep the last good selection.
          }
        }
        const clear = () => {
          selectionCacheRef.current = null
        }
        document.addEventListener('selectionchange', remember)
        window.addEventListener('pointerdown', clear, true)
        return () => {
          document.removeEventListener('selectionchange', remember)
          window.removeEventListener('pointerdown', clear, true)
        }
      }, [inputActions])

      useEffect(() => {
        const onKey = (event) => {
          if (open) return
          if (!(event.metaKey || event.ctrlKey) || event.altKey) return
          if (event.code !== 'KeyE' && event.key.toLowerCase() !== 'e') return
          const target = event.target
          if (!(target instanceof HTMLElement)) return
          if (target.closest('[contenteditable="true"]') === null
            && target.closest('.dsh-prompt-editor-trigger') === null) return
          event.preventDefault()
          let current
          try {
            current = inputActions.captureInsertion()
          } catch {
            current = undefined
          }
          const cached = selectionCacheRef.current
          const span = current !== undefined && current !== null && current.end > current.start
            ? current
            : (cached !== null && cached.draftRev === draftRev ? cached : current)
          selectionCacheRef.current = null
          openDialog(span)
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [open, openDialog])

      const accept = useCallback(() => {
        if (state === null || state.result === null || inputActions === undefined) return
        if (state.result.changed !== true) {
          close()
          return
        }
        const span = state.selected
          ? state.span
          : { start: 0, end: state.source.length, draftRev: state.span.draftRev }
        let accepted = false
        try {
          accepted = inputActions.insertText(state.result.prompt, span) === true
        } catch {
          accepted = false
        }
        if (accepted) {
          let rev
          try {
            rev = inputActions.captureInsertion()?.draftRev
          } catch {
            rev = undefined
          }
          if (Number.isFinite(rev)) {
            clearTimeout(undoTimerRef.current)
            setUndo({
              source: state.source,
              start: span.start,
              length: state.result.prompt.length,
              draftRev: rev,
            })
            undoTimerRef.current = setTimeout(() => setUndo(null), 8000)
          }
          close()
        } else {
          setState((previous) => previous === null ? previous : { ...previous, error: text('dialog.stale') })
        }
      }, [close, inputActions, state, text])

      const stop = useCallback(() => {
        abortRef.current?.abort()
        abortRef.current = null
        setState((previous) => previous === null ? previous : {
          ...previous,
          loading: false,
          stopped: true,
          error: null,
          retryable: true,
        })
      }, [])

      const undoReplace = useCallback(() => {
        if (undo === null || inputActions === undefined) return
        let current
        try {
          current = inputActions.captureInsertion()
        } catch {
          return
        }
        clearTimeout(undoTimerRef.current)
        if (current === null || current === undefined || current.draftRev !== undo.draftRev) {
          setUndo(null)
          return
        }
        try {
          inputActions.insertText(undo.source, {
            start: undo.start,
            end: undo.start + undo.length,
            draftRev: current.draftRev,
          })
        } catch {
          // Keep the composer unchanged when the undo span cannot be replaced.
        }
        setUndo(null)
      }, [inputActions, undo])

      const retry = useCallback(() => {
        if (state === null || state.retryable === false) return
        run(state.source, state.span, state.selected, state.mode, state.context)
      }, [run, state])

      const changeMode = useCallback((mode) => {
        if (state === null || state.retryable === false) return
        if (mode !== 'intent-first' && mode !== 'strict') return
        if (mode === state.mode) return
        run(state.source, state.span, state.selected, mode, state.context)
      }, [run, state])

      const blocked = inputActions === undefined || phase !== 'plain' || draft.trim() === ''
      const reason = draft.trim() === ''
        ? text('button.empty')
        : phase !== 'plain'
          ? text('button.busy')
          : occurrences.length > 0
            ? text('button.references')
            : `${text('button.title')} · ${SHORTCUT_LABEL}`

      return h(React.Fragment, null,
        h('style', {}, CSS),
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'dsh-prompt-editor-trigger',
          disabled: blocked,
          title: reason,
          'aria-label': `${text('button.label')}：${reason}`,
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => openDialog(),
        }, ICON, h('span', null, text('button.label'))),
        undo !== null
          ? h('div', { className: 'dsh-prompt-editor-undoToast', role: 'status' },
            h('span', null, text('undo.done')),
            h('button', { type: 'button', onClick: undoReplace }, text('undo.action')),
            h('button', {
              type: 'button',
              className: 'dsh-prompt-editor-iconBtn',
              'aria-label': text('undo.close'),
              title: text('undo.close'),
              onClick: () => {
                clearTimeout(undoTimerRef.current)
                setUndo(null)
              },
            }, '×'))
          : null,
        open && state !== null
          ? h(PreviewDialog, {
            state,
            text,
            onClose: close,
            onAccept: accept,
            onStop: stop,
            onRetry: retry,
            onMode: changeMode,
          })
          : null)
    }

    function SettingsPage(props) {
      const text = useMemo(() => makeText(props.t), [props.t])
      const [values, setValues] = useState(null)
      const [catalog, setCatalog] = useState({ status: 'loading', groups: [] })
      const [error, setError] = useState(null)
      const [saving, setSaving] = useState(false)

      const normalize = (raw) => ({
        defaultMode: MODES.includes(raw?.defaultMode) ? raw.defaultMode : 'intent-first',
        useCustomModel: raw?.useCustomModel === true,
        enhanceProvider: typeof raw?.enhanceProvider === 'string' ? raw.enhanceProvider : '',
        enhanceModel: typeof raw?.enhanceModel === 'string' ? raw.enhanceModel : '',
      })

      useEffect(() => {
        let cancelled = false
        fetch('/api/prompt-editor/settings', { credentials: 'same-origin' })
          .then((response) => response.ok ? response.json() : null)
          .then((body) => {
            if (cancelled || body?.ok !== true) return
            setValues(normalize(body.values))
          })
          .catch(() => {})
        return () => {
          cancelled = true
        }
      }, [])

      useEffect(() => {
        let cancelled = false
        const getRemote = props.getRemote
        const remote = typeof getRemote === 'function' ? getRemote() : undefined
        if (remote === undefined || remote === null || typeof remote.modelCatalog !== 'function') {
          setCatalog({ status: 'error', groups: [] })
          return undefined
        }
        Promise.resolve(remote.modelCatalog())
          .then((response) => {
            if (cancelled) return
            if (response?.ok !== true) throw new Error(response?.error?.message ?? 'catalog unavailable')
            const groups = (response.value?.groups ?? []).map((group) => ({
              id: group.id,
              label: group.name ?? group.label ?? group.id,
              models: (group.models ?? []).map((model) => ({ id: model.id, name: model.name ?? model.id })),
            }))
            setCatalog({ status: 'ready', groups })
          })
          .catch(() => {
            if (!cancelled) setCatalog({ status: 'error', groups: [] })
          })
        return () => {
          cancelled = true
        }
      }, [props.getRemote])

      const save = async (patch) => {
        if (saving) return
        setSaving(true)
        setError(null)
        try {
          const response = await fetch('/api/prompt-editor/settings', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(patch),
          })
          let body = null
          try {
            body = await response.json()
          } catch {
            body = null
          }
          if (!response.ok || body?.ok !== true) {
            throw new Error(body?.error || `HTTP ${response.status}`)
          }
          const next = normalize(body.values)
          setValues(next)
          if (patch.defaultMode !== undefined) {
            window.dispatchEvent(new CustomEvent('dsh-prompt-editor:mode', { detail: next.defaultMode }))
          }
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setSaving(false)
        }
      }

      const mode = values?.defaultMode ?? 'intent-first'
      const useCustomModel = values?.useCustomModel === true
      const storedModelValue = values?.enhanceProvider && values?.enhanceModel
        ? `${values.enhanceProvider}\u0000${values.enhanceModel}`
        : ''
      const modelValue = useCustomModel ? storedModelValue : ''
      const savedModelName = (() => {
        if (!values?.enhanceProvider || !values?.enhanceModel) return ''
        const group = catalog.groups.find((item) => item.id === values.enhanceProvider)
        const found = group?.models.find((item) => item.id === values.enhanceModel)
        return found !== undefined
          ? `${group.label} / ${found.name}`
          : `${values.enhanceProvider} / ${values.enhanceModel}`
      })()
      const modelOptions = [
        h('option', { key: '', value: '' }, catalog.status === 'loading'
          ? text('settings.modelLoading')
          : catalog.status === 'error'
            ? text('settings.modelLoadError')
            : useCustomModel ? text('settings.modelChoose') : text('settings.modelPlaceholder')),
        ...catalog.groups.flatMap((group) => group.models.length === 0
          ? []
          : [h('optgroup', { key: group.id, label: group.label },
            ...group.models.map((model) => h('option', {
              key: `${group.id}/${model.id}`,
              value: `${group.id}\u0000${model.id}`,
            }, model.name)))]),
      ]

      return h('div', { className: 'dsh-prompt-editor-settings' },
        h('style', {}, CSS),
        h('h2', null, text('settings.title')),
        h('p', null, text('settings.intro')),
        h('div', { className: 'dsh-prompt-editor-settingsRow' },
          h('div', { className: 'dsh-prompt-editor-settingsCopy' },
            h('span', { className: 'dsh-prompt-editor-settingsTitle' }, text('settings.mode')),
            h('p', { className: 'dsh-prompt-editor-settingsHint' }, text('settings.modeHint'))),
          h('select', {
            className: 'dsh-prompt-editor-select',
            value: mode,
            disabled: saving || values === null,
            'aria-label': text('settings.mode'),
            onChange: (event) => save({ defaultMode: event.target.value }),
          },
          h('option', { value: 'intent-first' }, text('mode.intent-first')),
          h('option', { value: 'strict' }, text('mode.strict')))),
        h('div', { className: 'dsh-prompt-editor-settingsRow' },
          h('div', { className: 'dsh-prompt-editor-settingsCopy' },
            h('span', { className: 'dsh-prompt-editor-settingsTitle' }, text('settings.modelTitle')),
            h('p', { className: 'dsh-prompt-editor-settingsHint' }, text('settings.modelHint')),
            h('label', { className: 'dsh-prompt-editor-toggle' },
              h('input', {
                type: 'checkbox',
                className: 'dsh-prompt-editor-checkbox',
                checked: useCustomModel,
                disabled: saving || values === null,
                onChange: (event) => save({ useCustomModel: event.target.checked }),
              }),
              text('settings.useCustomModel')),
            !useCustomModel && savedModelName !== ''
              ? h('p', { className: 'dsh-prompt-editor-savedModel' }, text('settings.savedModel', { model: savedModelName }))
              : null),
          h('div', { className: 'dsh-prompt-editor-settingsControl' },
            h('select', {
              className: 'dsh-prompt-editor-select dsh-prompt-editor-settingsModel',
              value: modelValue,
              disabled: saving || values === null || !useCustomModel || catalog.status !== 'ready',
              'aria-label': text('settings.modelTitle'),
              onChange: (event) => {
                const raw = event.target.value
                if (raw === '') {
                  save({ enhanceProvider: '', enhanceModel: '' })
                  return
                }
                const [provider, model] = raw.split('\u0000')
                save({ enhanceProvider: provider, enhanceModel: model })
              },
            }, modelOptions))),
        values !== null
          ? h('p', null, text('settings.profileDefault', {
            mode: values.defaultMode === 'strict' ? text('mode.strict') : text('mode.intent-first'),
          }))
          : null,
        h('p', null, text('settings.persisted')),
        saving ? h('p', { role: 'status' }, text('settings.saving')) : null,
        error !== null
          ? h('p', { role: 'alert', className: 'dsh-prompt-editor-error' }, text('settings.saveError', { message: error }))
          : null)
    }

    return {
      inject: ['slots', 'remote', 'remote.session'],
      apply(ctx) {
        const getSessionRemote = () => ctx.remote.session
        const Settings = (props) => h(SettingsPage, { ...props, getRemote: getSessionRemote })

        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'prompt-editor',
          order: 40,
          locale: NS,
        }, ComposerButton))

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'prompt-editor',
          order: 60,
          locale: NS,
          label: () => FALLBACK['settings.nav'],
        }, Settings))
      },
    }
  },
})
