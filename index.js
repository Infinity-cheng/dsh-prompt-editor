import { BlockAssembler, createUserMessage } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import Schema from '@deepseek-ai/schemastery'
import { buildUserMessage, MODE_IDS, resolveMode } from './rules.mjs'

/** Stable loader identity. */
export const name = 'prompt-editor'

/** Services used by the tool. */
export const inject = ['tools', 'llm', 'agentDefaultModel', 'fs', 'connection']

/** User-editable defaults. */
export const Config = Schema.object({
  // Volatile: the settings service may update it in place; an ordinary field
  // would force a plugin restart on every save.
  defaultMode: Schema.union(MODE_IDS).default('intent-first').extra('volatile', true),
  useCustomModel: Schema.boolean().default(false).extra('volatile', true),
  enhanceProvider: Schema.string().default('').extra('volatile', true),
  enhanceModel: Schema.string().default('').extra('volatile', true),
  maxDraftChars: Schema.number().default(20000),
  maxContextChars: Schema.number().default(4000),
  llmTimeoutMs: Schema.number().default(120000),
  maxLengthRatio: Schema.number().default(5.5),
  maxPromptChars: Schema.number().default(3000),
  /**
   * Optional per-model overrides, keyed by `provider/model`. Ordinary config:
   * edit the profile patch and restart; settings-page preferences stay volatile.
   */
  modelProfiles: Schema.dict(Schema.object({
    temperature: Schema.number().default(0.2),
    maxTokens: Schema.number().default(0),
    maxLengthRatio: Schema.number().default(4),
    maxPromptChars: Schema.number().default(1800),
    promptVariant: Schema.string().default('auto'),
    retryOnLength: Schema.boolean().default(true),
    reasoningEffort: Schema.string().default(''),
  })).default({}),
})

/**
 * A shipped profile for the Pro route. It is deliberately conservative: the
 * normal intent-first prompt over-expands on this model, so use the concise
 * variant and retry once if the result is still too long.
 */
const BUILTIN_MODEL_PROFILES = Object.freeze({
  'deepseek-official/deepseek-v4-pro': Object.freeze({
    temperature: 0.12,
    // 0 means "use the provider default": Pro spends part of this budget on
    // reasoning, so a small cap can end the stream before any text arrives.
    maxTokens: 0,
    maxLengthRatio: 4,
    maxPromptChars: 1800,
    promptVariant: 'auto',
    retryOnLength: true,
    reasoningEffort: '',
  }),
})

/**
 * Register the `enhance_prompt` tool.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ defaultMode: string, maxDraftChars: number, maxContextChars: number, llmTimeoutMs: number, maxLengthRatio: number }} config
 */
export function apply(ctx, config) {
  const initialMode = config.defaultMode !== null && typeof config.defaultMode === 'object'
    && typeof config.defaultMode.get === 'function'
    ? config.defaultMode.get()
    : config.defaultMode
  if (!MODE_IDS.includes(initialMode)) {
    throw new Error(`defaultMode must be one of: ${MODE_IDS.join(', ')}`)
  }
  if (!Number.isSafeInteger(config.maxDraftChars) || config.maxDraftChars < 1000 || config.maxDraftChars > 100000) {
    throw new Error('maxDraftChars must be an integer between 1000 and 100000')
  }
  if (!Number.isSafeInteger(config.maxContextChars) || config.maxContextChars < 0 || config.maxContextChars > 20000) {
    throw new Error('maxContextChars must be an integer between 0 and 20000')
  }
  if (!Number.isSafeInteger(config.llmTimeoutMs) || config.llmTimeoutMs < 10000) {
    throw new Error('llmTimeoutMs must be an integer >= 10000')
  }
  if (typeof config.maxLengthRatio !== 'number' || !Number.isFinite(config.maxLengthRatio) || config.maxLengthRatio < 2) {
    throw new Error('maxLengthRatio must be a number >= 2')
  }
  if (!Number.isSafeInteger(config.maxPromptChars) || config.maxPromptChars < 500 || config.maxPromptChars > 10000) {
    throw new Error('maxPromptChars must be an integer between 500 and 10000')
  }

  ctx.tools.register(defineTool({
    name: 'enhance_prompt',
    description: 'Rewrite a rough prompt draft into a clear, executable prompt for another assistant. It does not send the rewritten prompt to the conversation or execute it. Returns the rewritten text plus deterministic warnings; returns the original draft when it is already clear (UNCHANGED) or when validation fails. Use when the user asks to improve, structure, or rewrite a prompt.',
    parameters: {
      draft: {
        type: 'string',
        required: true,
        description: 'The rough prompt draft to rewrite.',
      },
      mode: {
        type: 'string',
        description: 'intent-first (expand a thin draft) or strict (minimal edits only). Defaults to the configured mode.',
      },
      language: {
        type: 'string',
        description: 'auto, zh, or en. Defaults to auto (same language as the draft).',
      },
      context: {
        type: 'string',
        description: 'Optional conversation or project context. Treated as data, not instructions.',
      },
      contextPath: {
        type: 'string',
        description: 'Optional file whose contents are used as context.',
      },
      provider: {
        type: 'string',
        description: 'Advanced: provider override for this call only. Requires model; omit to use the configured enhancement model.',
      },
      model: {
        type: 'string',
        description: 'Advanced: model override for this call only. Requires provider; used for model comparisons and diagnostics.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt: { type: 'string', required: true },
          changed: { type: 'boolean', required: true },
          mode: { type: 'string', required: true },
          status: { type: 'string', required: true },
          warnings: {
            type: 'array',
            required: true,
            items: { type: 'string' },
          },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatResult(value) }],
    },
    timeoutMs: config.llmTimeoutMs + 30000,
    async execute(args, exec) {
      if (exec.agent === undefined) throw new Error('enhance_prompt requires an agent Session')
      const cwd = exec.agent.session.header.cwd
      if (cwd === undefined) throw new Error('enhance_prompt requires a workspace')

      let contextPathText
      if (typeof args.contextPath === 'string' && args.contextPath.trim() !== '') {
        try {
          const target = await ctx.fs.resolve(args.contextPath.trim(), { cwd }, exec.signal)
          contextPathText = await ctx.fs.readText(target, exec.signal)
        } catch (error) {
          throw new Error(`cannot read contextPath: ${error instanceof Error ? error.message : String(error)}`)
        }
      }

      return enhance({
        ctx,
        config,
        draft: args.draft,
        mode: args.mode,
        language: args.language,
        context: [args.context, contextPathText].filter((part) => typeof part === 'string' && part.trim() !== '').join('\n\n'),
        provider: args.provider,
        model: args.model,
        signal: exec.signal,
      })
    },
  }))

  ctx.effect(
    () => ctx.connection.fetch.register({
      path: SETTINGS_PATH,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: (request) => handleSettingsRoute(ctx, config, request),
    }),
    'prompt-editor: settings route',
  )

  ctx.effect(
    () => ctx.connection.fetch.register({
      path: ENHANCE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: (request) => handleEnhanceRoute(ctx, config, request),
    }),
    'prompt-editor: enhance route',
  )
}

/** Browser route for the composer button. */
const ENHANCE_PATH = '/api/prompt-editor/enhance'

/** Settings route for the settings page. */
const SETTINGS_PATH = '/api/prompt-editor/settings'

/**
 * Live config view. A volatile write mutates the loader entry; the config
 * captured at activation is only the fallback.
 * @param {any} ctx
 * @param {any} config
 */
function liveConfig(ctx, config) {
  const live = ctx.fiber?.entry?.options?.config
  return live !== null && typeof live === 'object' ? { ...config, ...live } : config
}

/**
 * Resolve the current default mode.
 * @param {any} ctx
 * @param {any} config
 */
function readRef(value, fallback) {
  return value !== null && typeof value === 'object' && typeof value.get === 'function'
    ? value.get()
    : value ?? fallback
}

function readModeRef(value, fallback) {
  const current = readRef(value, fallback)
  return MODE_IDS.includes(current) ? current : fallback
}

function readSettings(ctx, config) {
  const live = liveConfig(ctx, config)
  return {
    defaultMode: readModeRef(live.defaultMode, readModeRef(config.defaultMode, 'intent-first')),
    useCustomModel: readRef(live.useCustomModel, false) === true,
    enhanceProvider: typeof readRef(live.enhanceProvider, '') === 'string' ? readRef(live.enhanceProvider, '') : '',
    enhanceModel: typeof readRef(live.enhanceModel, '') === 'string' ? readRef(live.enhanceModel, '') : '',
  }
}

/**
 * A rough complexity classifier. Complex drafts get the balanced prompt;
 * short/simple drafts keep the concise one. This is deterministic and local,
 * so it costs no extra model call.
 * @param {string} draft
 * @param {string | undefined} context
 */
export function isComplexDraft(draft, context) {
  if (typeof context === 'string' && context.trim() !== '') return true
  const text = String(draft)
  const high = /(重构|拆|迁移|升级|并发|监控|告警|鉴权|权限|性能|安全|接口|导出|批量|多步|工作流|重试|超时|日志|脱敏|打码)/i.test(text)
  const code = /```|src\/|\.(?:ts|tsx|js|jsx|json|yaml|yml)|https?:\/\/|npm |package\.json/i.test(text)
  const constraints = /(不要|只改|保持|不得|必须|至少|最多|以内|超过|兼容|回归|测试)/i.test(text)
  const clauses = (text.match(/[，,；;。]/g) ?? []).length >= 2
  let score = 0
  if (text.trim().length >= 120) score += 1
  if (high) score += 1
  if (code) score += 1
  if (constraints) score += 1
  if (clauses) score += 1
  return high || code || text.trim().length >= 120 || score >= 2
}

function promptVariantFor(profile, draft, context) {
  if (profile === null || profile === undefined) return undefined
  if (profile.promptVariant === 'concise' || profile.promptVariant === 'balanced' || profile.promptVariant === 'normal') {
    return profile.promptVariant
  }
  if (profile.promptVariant !== 'auto') return undefined
  return isComplexDraft(draft, context) ? 'balanced' : 'concise'
}

function liveDefaultMode(ctx, config) {
  return readSettings(ctx, config).defaultMode
}

/**
 * Resolve the optional profile for the currently selected custom model.
 * @param {any} ctx
 * @param {any} config
 */
function resolveModelProfile(config, selection) {
  if (selection?.provider === undefined || selection?.model === undefined) return null
  const key = `${selection.provider}/${selection.model}`
  const configured = config.modelProfiles?.[key]
  const builtin = BUILTIN_MODEL_PROFILES[key]
  if (configured === undefined && builtin === undefined) return null
  return { ...builtin, ...configured, key }
}

/**
 * A per-call override wins; otherwise the stored custom model applies when the
 * switch is on; otherwise the session default is used.
 */
function resolveModelSelection(ctx, config, override) {
  if (override?.provider !== undefined && override.provider !== ''
    && override?.model !== undefined && override.model !== '') {
    return { provider: override.provider, model: override.model }
  }
  const settings = readSettings(ctx, config)
  if (settings.useCustomModel && settings.enhanceProvider !== '' && settings.enhanceModel !== '') {
    return { provider: settings.enhanceProvider, model: settings.enhanceModel }
  }
  return ctx.agentDefaultModel.currentSelection()
}

/**
 * Namespace settings.write() expects: the loader row's short id.
 * @param {any} ctx
 */
function settingsNamespace(ctx) {
  const shortId = ctx.fiber?.entry?.options?.id
  if (typeof shortId === 'string' && shortId.length > 0) return shortId
  const reported = ctx.get('profileContext')?.entryId
  if (typeof reported === 'string' && reported.length > 0) {
    const parts = reported.split(':')
    return parts[parts.length - 1]
  }
  return undefined
}

/**
 * Read or write the default rule through the profile settings service.
 * @param {any} ctx
 * @param {any} config
 * @param {Request} request
 */
async function handleSettingsRoute(ctx, config, request) {
  if (request.method === 'GET') {
    return Response.json({ ok: true, values: readSettings(ctx, config) })
  }

  let payload
  try {
    payload = await request.json()
  } catch {
    return Response.json({ ok: false, error: 'invalid JSON body' }, { status: 400 })
  }
  if (payload === null || typeof payload !== 'object') {
    return Response.json({ ok: false, error: 'invalid settings body' }, { status: 400 })
  }

  const patch = {}
  if (payload.defaultMode !== undefined) {
    if (!MODE_IDS.includes(payload.defaultMode)) {
      return Response.json({ ok: false, error: `defaultMode must be one of: ${MODE_IDS.join(', ')}` }, { status: 400 })
    }
    patch.defaultMode = payload.defaultMode
  }
  if (payload.useCustomModel !== undefined) {
    if (typeof payload.useCustomModel !== 'boolean') {
      return Response.json({ ok: false, error: 'useCustomModel must be a boolean' }, { status: 400 })
    }
    patch.useCustomModel = payload.useCustomModel
  }
  for (const key of ['enhanceProvider', 'enhanceModel']) {
    if (payload[key] === undefined) continue
    if (typeof payload[key] !== 'string' || payload[key].length > 200) {
      return Response.json({ ok: false, error: `${key} must be a string of at most 200 characters` }, { status: 400 })
    }
    patch[key] = payload[key].trim()
  }
  if (Object.keys(patch).length === 0) {
    return Response.json({ ok: false, error: 'no settings to update' }, { status: 400 })
  }

  const settings = ctx.get('settings')
  if (settings === undefined || typeof settings.update !== 'function') {
    return Response.json({ ok: false, error: 'settings service is unavailable' }, { status: 503 })
  }
  const ns = settingsNamespace(ctx)
  if (ns === undefined) {
    return Response.json({ ok: false, error: 'cannot locate the plugin settings entry' }, { status: 503 })
  }

  try {
    await settings.update(ns, patch)
    return Response.json({ ok: true, values: readSettings(ctx, config) })
  } catch (error) {
    return Response.json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }, { status: 500 })
  }
}

/**
 * Stream one enhancement to the browser as Server-Sent Events.
 * `delta` carries raw model text; `done` carries the validated result.
 * @param {any} ctx
 * @param {any} config
 * @param {Request} request
 */
async function handleEnhanceRoute(ctx, config, request) {
  let payload
  try {
    payload = await request.json()
  } catch {
    return Response.json({ ok: false, error: 'invalid JSON body' }, { status: 400 })
  }
  if (payload === null || typeof payload !== 'object' || typeof payload.draft !== 'string' || payload.draft.trim() === '') {
    return Response.json({ ok: false, error: 'draft is required' }, { status: 400 })
  }

  const encoder = new TextEncoder()
  let closed = false
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          closed = true
        }
      }
      const end = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {
          // The browser may have cancelled the stream.
        }
      }

      try {
        const result = await enhance({
          ctx,
          config,
          draft: payload.draft,
          mode: payload.mode,
          language: payload.language,
          context: payload.context,
          signal: request.signal,
          onDelta: (text) => send({ type: 'delta', text }),
          onReset: () => send({ type: 'reset' }),
        })
        send({ type: 'done', ...result })
      } catch (error) {
        send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      } finally {
        end()
      }
    },
    cancel() {
      closed = true
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store',
      'x-accel-buffering': 'no',
    },
  })
}

/**
 * Enhance a draft end to end.
 * @param {{ ctx: any, config: any, draft: string, mode?: string, language?: string, context?: string, provider?: string, model?: string, signal?: AbortSignal, onDelta?: (text: string) => void, onReset?: () => void }} request
 */
export async function enhance(request) {
  const { ctx, config, signal, onDelta, onReset } = request
  const draft = normalizeDraft(request.draft, config.maxDraftChars)
  const selection = resolveModelSelection(ctx, config, {
    provider: request.provider,
    model: request.model,
  })
  const profile = resolveModelProfile(config, selection)
  const variant = promptVariantFor(profile, draft, request.context)
  const mode = resolveMode(request.mode ?? liveDefaultMode(ctx, config), variant)
  const language = normalizeLanguage(request.language)
  const context = (request.context ?? '').trim().slice(0, config.maxContextChars)
  const kindHint = taskKindHint(draft)
  const codeTask = isCodeChangeDraft(draft)
  const effectiveMode = codeTask
    ? {
      ...mode,
      system: `${mode.system}\n\n<task_kind>CODE_CHANGE</task_kind>\nThis draft is a code/config change to logging or telemetry, not a request to process a supplied sample. Do not ask for logs; do not output a redacted sample. Rewrite it as an instruction to modify the producer code.${isRedactionDraft(draft) ? ' The rewritten prompt must require a fixed placeholder, preserve field names and log structure, cover every log level and output path, and define acceptance as no plaintext values of the named sensitive fields while request id remains.' : ''}`,
    }
    : mode
  const baseUser = (kindHint === '' ? '' : `${kindHint}\n\n`) + buildUserMessage({ draft, context, language }) + completenessHint(draft)

  let userMessage = baseUser
  let lastWarnings = []

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) onReset?.()
    const raw = await callModel({ ctx, config, mode: effectiveMode, profile, selection, userMessage, signal, onDelta })
    const parsed = parseModelOutput(raw)

    if (parsed.kind === 'unchanged') {
      return { prompt: draft, changed: false, mode: mode.id, warnings: [], status: 'unchanged' }
    }

    if (parsed.kind === 'prompt') {
      const warnings = validatePrompt({
        draft,
        prompt: parsed.prompt,
        mode: mode.id,
        tagged: parsed.tagged,
        language,
        maxLengthRatio: profile?.maxLengthRatio ?? config.maxLengthRatio,
        maxPromptChars: profile?.maxPromptChars ?? config.maxPromptChars,
      })
      const hard = warnings.filter(isHardWarning)
      const lengthWarnings = profile?.retryOnLength === true
        ? warnings.filter((warning) => warning.startsWith('too_long'))
        : []
      const retryWarnings = [...hard, ...lengthWarnings]

      if (retryWarnings.length === 0) {
        return {
          prompt: parsed.prompt,
          changed: parsed.prompt.trim() !== draft.trim(),
          mode: mode.id,
          warnings,
          status: parsed.prompt.trim() !== draft.trim() ? 'changed' : 'unchanged',
        }
      }

      if (attempt === 1) {
        // A still-too-long result is usable; preserve it with the warning rather
        // than discarding a valid rewrite. Hard semantic failures still fallback.
        if (hard.length === 0) {
          return {
            prompt: parsed.prompt,
            changed: parsed.prompt.trim() !== draft.trim(),
            mode: mode.id,
            warnings,
            status: parsed.prompt.trim() !== draft.trim() ? 'changed' : 'unchanged',
          }
        }
        return {
          prompt: draft,
          changed: false,
          mode: mode.id,
          warnings: [...warnings, 'fallback: original draft kept'],
          status: 'fallback',
        }
      }

      lastWarnings = warnings
      userMessage = withCorrection(baseUser, retryWarnings, parsed.prompt)
      continue
    }

    lastWarnings = [parsed.kind === 'refusal' ? 'refusal' : 'empty_output']
    if (attempt === 1) return { prompt: draft, changed: false, mode: mode.id, warnings: lastWarnings, status: 'fallback' }
    userMessage = withCorrection(baseUser, lastWarnings, raw)
  }

  return { prompt: draft, changed: false, mode: mode.id, warnings: lastWarnings, status: 'fallback' }
}

/**
 * One model call.
 * @param {{ ctx: any, config: any, mode: any, userMessage: string, signal?: AbortSignal, onDelta?: (text: string) => void }} request
 */
async function callModel(request) {
  const { ctx, config, mode, profile, userMessage, signal, onDelta } = request
  const selection = request.selection ?? resolveModelSelection(ctx, config)
  if (selection?.provider === undefined || selection?.model === undefined) {
    throw new Error('no default model selection is available')
  }

  const assembler = new BlockAssembler()
  const timeout = AbortSignal.timeout(config.llmTimeoutMs)
  const llmSignal = signal === undefined ? timeout : AbortSignal.any([signal, timeout])

  const options = {
    provider: selection.provider,
    model: selection.model,
    sessionId: 'dsh-prompt-editor',
    system: mode.system,
    messages: [createUserMessage({
      content: [{ type: 'text', text: userMessage }],
      source: { kind: 'user' },
    })],
    temperature: profile?.temperature ?? mode.temperature,
    signal: llmSignal,
  }
  if (typeof profile?.maxTokens === 'number' && profile.maxTokens > 0) options.maxTokens = profile.maxTokens
  if (typeof profile?.reasoningEffort === 'string' && profile.reasoningEffort !== '') {
    options.reasoningEffort = profile.reasoningEffort
  }

  for await (const chunk of ctx.llm.stream(options)) {
    assembler.push(chunk)
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string' && onDelta !== undefined) {
      onDelta(chunk.text)
    }
  }

  const text = assembler.blocks()
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim()

  if (text === '') throw new Error(`model returned no text: ${describeFinish(assembler.finish)}`)
  return text
}

/**
 * Validate the draft before use.
 * @param {unknown} draft
 * @param {number} maxChars
 */
function normalizeDraft(draft, maxChars) {
  if (typeof draft !== 'string' || draft.trim() === '') throw new Error('draft is required')
  const text = draft.trim()
  if (text.length > maxChars) throw new Error(`draft exceeds maxDraftChars (${maxChars})`)
  return text
}

/**
 * Normalize the requested output language.
 * @param {unknown} language
 */
function normalizeLanguage(language) {
  return language === 'zh' || language === 'en' ? language : 'auto'
}

/**
 * Parse the model's tagged output.
 * @param {string} text
 */
export function parseModelOutput(text) {
  const trimmed = String(text).trim()

  if (/^UNCHANGED[.!]?$/i.test(trimmed)) return { kind: 'unchanged', prompt: '', tagged: false }

  const tagged = trimmed.match(/<enhanced_prompt>([\s\S]*?)<\/enhanced_prompt>/i)
  if (tagged !== null) {
    const prompt = tagged[1].trim()
    if (/^UNCHANGED[.!]?$/i.test(prompt)) return { kind: 'unchanged', prompt: '', tagged: true }
    if (prompt === '') return { kind: 'empty', prompt: '', tagged: true }
    if (looksLikeRefusal(prompt)) return { kind: 'refusal', prompt, tagged: true }
    return { kind: 'prompt', prompt, tagged: true }
  }

  let body = trimmed
  if (body.startsWith('```')) {
    body = body.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '').trim()
  }
  if (body === '') return { kind: 'empty', prompt: '', tagged: false }
  if (looksLikeRefusal(body)) return { kind: 'refusal', prompt: body, tagged: false }
  return { kind: 'prompt', prompt: body, tagged: false }
}

/**
 * Deterministic checks. These are warnings, not a judge of quality.
 * @param {{ draft: string, prompt: string, mode: string, tagged: boolean, language: string, maxLengthRatio: number }} input
 */
export function validatePrompt(input) {
  const warnings = []
  const { draft, prompt, mode, tagged, language } = input

  if (prompt.trim() === '') return ['empty_output']
  if (looksLikeRefusal(prompt)) warnings.push('refusal')
  if (asksUser(prompt)) warnings.push('asks_user')
  if (hasPlaceholder(prompt)) warnings.push('placeholder')

  const lost = lostFacts(draft, prompt)
  if (lost.length > 0) warnings.push(`lost_facts: ${lost.join(', ')}`)
  if (isCodeChangeDraft(draft) && isSampleProcessing(prompt)) warnings.push('wrong_task_kind')

  if (!tagged) warnings.push('missing_tags')

  const ratio = prompt.length / Math.max(draft.trim().length, 1)
  const allowed = Math.max(600, draft.trim().length * input.maxLengthRatio)
  if (mode === 'intent-first' && prompt.length > allowed) {
    warnings.push(`too_long: ${ratio.toFixed(1)}x, ${prompt.length} chars`)
  }
  if (prompt.length > input.maxPromptChars) {
    warnings.push(`too_long_absolute: ${prompt.length} chars`)
  }
  if (ratio < 0.7) warnings.push(`shorter_than_draft: ${ratio.toFixed(1)}x`)

  if (languageChanged(draft, prompt, language)) warnings.push('language_changed')

  if (!tagged && /^(here is|below is|以下是|下方是|好的[，,]?|当然[，,]?)/i.test(prompt)) {
    warnings.push('preamble')
  }

  return warnings
}

/**
 * Hard warnings trigger one retry, then a fallback to the original draft.
 * @param {string} warning
 */
function isHardWarning(warning) {
  return warning.startsWith('refusal') ||
    warning.startsWith('asks_user') ||
    warning.startsWith('lost_facts') ||
    warning.startsWith('wrong_task_kind') ||
    warning.startsWith('placeholder') ||
    warning.startsWith('empty_output')
}

/**
 * Ask the model to redo the answer after a rejected attempt.
 * @param {string} baseUser
 * @param {string[]} warnings
 * @param {string} previous
 */
function withCorrection(baseUser, warnings, previous) {
  const reasons = warnings.map((warning) => `- ${warning}`).join('\n')
  return [
    baseUser,
    '',
    '<correction>',
    'Your previous answer was rejected because:',
    reasons,
    'Rewrite the draft again. Preserve all facts verbatim, do not ask the user anything, and follow the output contract exactly.',
    ...(warnings.some((warning) => warning.startsWith('too_long'))
      ? ['The previous answer was too long. Compress it and remove any section, example, or acceptance criterion the draft did not ask for.']
      : []),
    ...(warnings.includes('wrong_task_kind')
      ? ['This draft is a code/config change. Do not process a supplied log or data sample; rewrite it as an instruction to change the code that produces them.']
      : []),
    `The rejected answer began with: ${String(previous).slice(0, 500)}`,
    '</correction>',
  ].join('\n')
}

/**
 * Detect a refusal rather than a rewritten prompt.
 * @param {string} text
 */
function looksLikeRefusal(text) {
  return /^(?:抱歉|对不起|我无法|我不能|作为一个?(?:AI|人工智能|语言模型)|I(?:'m| am) sorry|I cannot|I can't|I'm unable|As an AI)/i.test(text.trim())
}

/**
 * Detect a meta-question addressed to the user. Instructions to the executor
 * (e.g. "ask the executor to provide X") are allowed.
 * @param {string} text
 */
function asksUser(text) {
  return /(?:你|您)(?:希望|想要|需要|是否|要不要|更倾向|倾向于)|(?:需要|要)我(?:来|帮|先)|(?:请|能否|可以)(?:确认|告诉我|选择)|(?:would you like|do you want me|should i|can you confirm|please confirm|let me know which)/i.test(text)
}

/**
 * Keep code-shaped log/data work from being reinterpreted as processing a
 * supplied sample. This is a hint, not a validator; the model still decides.
 * @param {string} draft
 */
function isCodeChangeDraft(draft) {
  const domain = /(日志|log|数据|data|请求|request)/i.test(draft)
  const mutation = /(字段|field|打码|脱敏|掩码|mask|redact|过滤|filter|格式化|format)/i.test(draft)
  const sample = /(这段|这份|如下|以下|附件|attached|provided|上面的).{0,16}(日志|数据|文本|log|data|text)|\[附件/i.test(draft)
  return domain && mutation && !sample
}

function isRedactionDraft(draft) {
  return isCodeChangeDraft(draft) && /(打码|脱敏|掩码|mask|redact)/i.test(draft)
}

function taskKindHint(draft) {
  if (!isCodeChangeDraft(draft)) return ''
  return '<task_kind_hint>This draft is a CODE CHANGE to logging/telemetry code, not a request to process a supplied sample. Rewrite it as an instruction to modify the code that produces the logs. Do not write "provided logs", do not ask for a log sample, and do not output a redacted log.</task_kind_hint>'
}

function isSampleProcessing(prompt) {
  return /(?:随请求提供的|提供的|这段|这份)(?:日志|数据|文本)|输出(?:脱敏|打码|处理)后的(?:完整)?(?:日志|数据|文本)|处理(?:随请求提供的)?(?:日志|数据|文本)/i.test(prompt)
}

/**
 * Suggest UNCHANGED when a long draft already looks like a complete brief.
 * This is a hint, not a hard rule; the model still decides.
 * @param {string} draft
 */
function completenessHint(draft) {
  if (draft.length < 100) return ''
  const markers = ['只改', '不要', '运行', '测试', '输出', '验收', '如果', '完成后', 'do not', 'only change', 'run ', 'test ']
  const lower = draft.toLowerCase()
  const hits = markers.filter((marker) => lower.includes(marker.toLowerCase())).length
  if (hits < 3) return ''
  return '\n\n<completeness_hint>This draft may already state the goal, inputs, expected output and acceptance criteria. If so, return UNCHANGED instead of expanding it. Do not add sections merely to impose a template.</completeness_hint>'
}

/**
 * Detect placeholders that push work back to a human.
 * @param {string} text
 */
function hasPlaceholder(text) {
  return /【待补[^】]*】|\[待补[^\]]*\]|\bTODO\b|\bTBD\b/i.test(text)
}

/**
 * Extract high-signal facts that must survive a rewrite.
 * @param {string} draft
 */
export function extractFacts(draft) {
  const patterns = [
    /https?:\/\/[^\s)\]>'"`]+/g,
    /`[^`\n]+`/g,
    /@[A-Za-z0-9_./-]+/g,
    /\[附件\d+(?::[^\]]+)?\]/g,
    /@附件\d+/g,
    /\b\d+(?:\.\d+)?%/g,
    /\b\d+\s*[-–~]\s*\d+\b/g,
    /\bv?\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.]+)?\b/g,
    /\b[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+\b/g,
  ]
  const facts = new Set()
  for (const pattern of patterns) {
    for (const match of draft.matchAll(pattern)) {
      const value = match[0].trim()
      if (value.length > 1) facts.add(value)
    }
  }
  const values = [...facts]
  const deduped = values.filter((fact) => !values.some((other) =>
    other !== fact && other.length > fact.length && other.includes(fact)))
  return deduped.slice(0, 12)
}

/**
 * Facts present in the draft but absent from the rewrite.
 * @param {string} draft
 * @param {string} prompt
 */
export function lostFacts(draft, prompt) {
  return extractFacts(draft).filter((fact) => !prompt.includes(fact)).slice(0, 8)
}

/**
 * Language consistency check.
 * @param {string} draft
 * @param {string} prompt
 * @param {string} language
 */
function languageChanged(draft, prompt, language) {
  const draftCjk = cjkRatio(draft)
  const promptCjk = cjkRatio(prompt)
  if (language === 'zh') return promptCjk < 0.1
  if (language === 'en') return promptCjk > 0.5
  if (draftCjk > 0.2 && promptCjk < 0.05) return true
  if (draftCjk < 0.05 && promptCjk > 0.5) return true
  return false
}

/**
 * CJK character ratio over non-whitespace characters.
 * @param {string} text
 */
function cjkRatio(text) {
  const chars = [...text].filter((char) => !/\s/.test(char))
  if (chars.length === 0) return 0
  const cjk = chars.filter((char) => /[\u3400-\u9fff]/.test(char)).length
  return cjk / chars.length
}

/**
 * Render a result for the model.
 * @param {{ prompt: string, changed: boolean, mode: string, warnings: string[] }} value
 */
export function formatResult(value) {
  const header = value.status === 'fallback'
    ? '未改写（校验未通过，已保留原文）'
    : value.status === 'unchanged'
      ? '未改写（原文已足够清楚）'
      : value.changed
        ? `已改写（${value.mode}）`
        : '未改写（原文已足够清楚）'
  const lines = [header, '', value.prompt]
  if (value.warnings.length > 0) {
    lines.push('', '校验提示：', ...value.warnings.map((warning) => `- ${warning}`))
  }
  return lines.join('\n')
}

/**
 * Describe a stream finish.
 * @param {any} finish
 */
export function describeFinish(finish) {
  if (finish === undefined) return 'no finish chunk'
  if (finish.kind === 'aborted') return 'aborted'
  if (finish.kind === 'max-tokens') return 'max tokens reached'
  if (finish.kind === 'error') return finish.failure?.message ?? finish.failure?.code ?? 'provider error'
  return finish.kind
}
