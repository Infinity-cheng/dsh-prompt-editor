import assert from 'node:assert/strict'
import { apply, Config, enhance, extractFacts, lostFacts, parseModelOutput, validatePrompt } from '../index.js'
import { MODES, MODE_IDS } from '../rules.mjs'
import { DRAFTS } from './drafts.mjs'

let passed = 0
const test = async (name, fn) => {
  try {
    await fn()
    passed += 1
    console.log(`ok ${passed} - ${name}`)
  } catch (error) {
    console.error(`not ok - ${name}`)
    console.error(error)
    process.exitCode = 1
  }
}

async function* streamText(text) {
  yield { type: 'block-start', index: 0, blockType: 'text' }
  yield { type: 'text-delta', index: 0, text }
  yield { type: 'block-end', index: 0, block: { type: 'text', text } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

function makeContext(output) {
  const tools = []
  const routes = []
  const disposers = []
  const ctx = {
    tools: { register: (tool) => tools.push(tool) },
    llm: { stream: () => streamText(output) },
    agentDefaultModel: { currentSelection: () => ({ provider: 'fake', model: 'fake' }) },
    fs: {
      resolve: async (path) => ({ path }),
      readText: async () => 'context from file',
    },
    connection: {
      fetch: {
        register: (route) => {
          routes.push(route)
          return () => {}
        },
      },
    },
    effect: (fn) => {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
  return { ctx, tools, routes, disposers }
}

const config = {
  defaultMode: 'intent-first',
  maxDraftChars: 20000,
  maxContextChars: 4000,
  llmTimeoutMs: 30000,
  maxLengthRatio: 5.5,
  maxPromptChars: 3000,
}

await test('20 fixtures, unique ids, non-empty drafts', () => {
  assert.equal(DRAFTS.length, 20)
  assert.equal(new Set(DRAFTS.map((fixture) => fixture.id)).size, 20)
  for (const fixture of DRAFTS) {
    assert.equal(typeof fixture.draft, 'string')
    assert.ok(fixture.draft.trim().length > 0)
    assert.equal(typeof fixture.expect.intent, 'string')
  }
})

await test('both modes expose the output contract', () => {
  assert.deepEqual(MODE_IDS.sort(), ['intent-first', 'strict'])
  for (const id of MODE_IDS) {
    assert.match(MODES[id].system, /<enhanced_prompt>/)
    assert.match(MODES[id].system, /UNCHANGED/)
  }
  assert.match(MODES['intent-first'].system, /GOAL/)
  assert.match(MODES['intent-first'].system, /QUALITY BAR/)
  assert.match(MODES.strict.system, /smallest edit/)
})

await test('parser accepts tagged prompts, UNCHANGED, and fenced output', () => {
  const tagged = parseModelOutput('<enhanced_prompt>Hello</enhanced_prompt>')
  assert.equal(tagged.kind, 'prompt')
  assert.equal(tagged.prompt, 'Hello')
  assert.equal(tagged.tagged, true)

  assert.equal(parseModelOutput('UNCHANGED').kind, 'unchanged')
  assert.equal(parseModelOutput('<enhanced_prompt>UNCHANGED</enhanced_prompt>').kind, 'unchanged')

  const fenced = parseModelOutput('```text\nRewrite this\n```')
  assert.equal(fenced.kind, 'prompt')
  assert.equal(fenced.prompt, 'Rewrite this')
  assert.equal(fenced.tagged, false)

  assert.equal(parseModelOutput('').kind, 'empty')
})

await test('validation catches lost facts, user questions, language drift, bloat, and preamble', () => {
  const lost = validatePrompt({
    draft: '照着 https://example.com/spec/v2 实现导出',
    prompt: '照着文档实现导出。',
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(lost.includes('lost_facts: https://example.com/spec/v2'), lost.join('\n'))

  const asks = validatePrompt({
    draft: '加个导出按钮',
    prompt: '你希望导出什么格式？',
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(asks.includes('asks_user'), asks.join('\n'))

  const language = validatePrompt({
    draft: '把超时改成 30 秒',
    prompt: 'Change the timeout to 30 seconds.',
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(language.includes('language_changed'), language.join('\n'))

  const bloat = validatePrompt({
    draft: '加个导出按钮',
    prompt: 'x'.repeat(700),
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(bloat.some((warning) => warning.startsWith('too_long')), bloat.join('\n'))

  const attachment = validatePrompt({
    draft: '[附件1: report.md] 补全这份报告',
    prompt: '@附件1 report.md 补全这份报告。',
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(attachment.some((warning) => warning.startsWith('lost_facts')), attachment.join('\n'))

  const placeholder = validatePrompt({
    draft: '补全这份报告',
    prompt: '补全这份报告，【待补：数据】。',
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(placeholder.includes('placeholder'), placeholder.join('\n'))

  const shortButLong = validatePrompt({
    draft: '加个导出按钮',
    prompt: 'x'.repeat(400),
    mode: 'intent-first',
    tagged: true,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.equal(shortButLong.some((warning) => warning.startsWith('too_long')), false, shortButLong.join('\n'))

  const preamble = validatePrompt({
    draft: '加个导出按钮',
    prompt: 'Here is the prompt:\nAdd an export button.',
    mode: 'intent-first',
    tagged: false,
    language: 'auto',
    maxLengthRatio: 5.5,
    maxPromptChars: 3000,
  })
  assert.ok(preamble.includes('preamble'), preamble.join('\n'))
  assert.ok(preamble.includes('missing_tags'), preamble.join('\n'))
})

await test('fact extraction keeps URLs, code, versions, ranges, and paths', () => {
  const facts = extractFacts('照着 https://example.com/x 把 `load()` 升级到 React 19.2，支持 8-10 并发，改 src/app.ts')
  assert.ok(facts.includes('https://example.com/x'), facts.join(', '))
  assert.ok(facts.includes('`load()`'), facts.join(', '))
  assert.ok(facts.includes('19.2'), facts.join(', '))
  assert.ok(facts.includes('8-10'), facts.join(', '))
  assert.ok(facts.includes('src/app.ts'), facts.join(', '))
  assert.deepEqual(lostFacts('see https://example.com/x', 'see the docs'), ['https://example.com/x'])
})

await test('UNCHANGED returns the original draft and changed=false', async () => {
  const { ctx } = makeContext('UNCHANGED')
  const result = await enhance({
    ctx,
    config,
    draft: DRAFTS.find((fixture) => fixture.id === 'already-complete').draft,
  })
  assert.equal(result.changed, false)
  assert.equal(result.status, 'unchanged')
  assert.equal(result.prompt, DRAFTS.find((fixture) => fixture.id === 'already-complete').draft)
  assert.deepEqual(result.warnings, [])
})

await test('a valid tagged rewrite is returned with no hard warnings', async () => {
  const draft = '照着 https://example.com/spec/v2 实现导出接口'
  const output = '<enhanced_prompt>实现导出接口，规格以 https://example.com/spec/v2 为准；不改现有 API。完成后列出改动文件。</enhanced_prompt>'
  const { ctx } = makeContext(output)
  const result = await enhance({ ctx, config, draft })
  assert.equal(result.changed, true)
  assert.equal(result.status, 'changed')
  assert.equal(result.warnings.includes('lost_facts: https://example.com/spec/v2'), false)
  assert.match(result.prompt, /https:\/\/example\.com\/spec\/v2/)
})

await test('a rewrite that drops a URL falls back to the original draft', async () => {
  const draft = '照着 https://example.com/spec/v2 实现导出接口'
  const { ctx } = makeContext('<enhanced_prompt>实现导出接口，按文档来。</enhanced_prompt>')
  const result = await enhance({ ctx, config, draft })
  assert.equal(result.changed, false)
  assert.equal(result.status, 'fallback')
  assert.equal(result.prompt, draft)
  assert.ok(result.warnings.some((warning) => warning.startsWith('lost_facts')), result.warnings.join('\n'))
  assert.ok(result.warnings.includes('fallback: original draft kept'))
})

await test('a rewrite that asks the user falls back to the original draft', async () => {
  const draft = '加个导出按钮'
  const { ctx } = makeContext('<enhanced_prompt>你希望导出什么格式？</enhanced_prompt>')
  const result = await enhance({ ctx, config, draft })
  assert.equal(result.changed, false)
  assert.equal(result.prompt, draft)
  assert.ok(result.warnings.includes('asks_user'), result.warnings.join('\n'))
  assert.ok(result.warnings.includes('fallback: original draft kept'))
})

await test('placeholder and attachment losses fall back to the original draft', async () => {
  const attachmentDraft = '[附件1: report.md] 补全这份报告'
  const attachment = await enhance({
    ctx: makeContext('<enhanced_prompt>@附件1 report.md 补全这份报告。</enhanced_prompt>').ctx,
    config,
    draft: attachmentDraft,
  })
  assert.equal(attachment.changed, false)
  assert.equal(attachment.prompt, attachmentDraft)
  assert.ok(attachment.warnings.some((warning) => warning.startsWith('lost_facts')))

  const placeholderDraft = '补全这份报告'
  const placeholder = await enhance({
    ctx: makeContext('<enhanced_prompt>补全这份报告，【待补：数据】。</enhanced_prompt>').ctx,
    config,
    draft: placeholderDraft,
  })
  assert.equal(placeholder.changed, false)
  assert.equal(placeholder.prompt, placeholderDraft)
  assert.ok(placeholder.warnings.includes('placeholder'))
})

await test('a configured enhancement model replaces the session default', async () => {
  const draft = '加个导出按钮'
  const output = '<enhanced_prompt>加个导出按钮，保持现有筛选与排序。</enhanced_prompt>'
  const seen = []
  const { ctx } = makeContext(output)
  ctx.llm.stream = (options) => {
    seen.push({ provider: options.provider, model: options.model })
    return streamText(output)
  }
  const result = await enhance({
    ctx,
    config: { ...config, useCustomModel: true, enhanceProvider: 'custom-provider', enhanceModel: 'custom-model' },
    draft,
  })
  assert.equal(result.status, 'changed')
  assert.deepEqual(seen, [{ provider: 'custom-provider', model: 'custom-model' }])
})

await test('the built-in Pro profile uses concise rules and call limits', async () => {
  const draft = '给设置页加个深色模式开关'
  const output = '<enhanced_prompt>在设置页增加深色模式开关，接入现有主题状态并持久化用户选择。</enhanced_prompt>'
  let options = null
  const { ctx } = makeContext(output)
  ctx.llm.stream = (value) => {
    options = value
    return streamText(output)
  }
  const result = await enhance({
    ctx,
    config: {
      ...config,
      useCustomModel: true,
      enhanceProvider: 'deepseek-official',
      enhanceModel: 'deepseek-v4-pro',
    },
    draft,
  })
  assert.equal(result.status, 'changed')
  assert.equal(options.temperature, 0.12)
  assert.equal(options.maxTokens, undefined)
  assert.match(options.system, /two to four times/)
  assert.match(options.system, /ACCEPTANCE/)
})

await test('a per-call model override bypasses the saved custom model', async () => {
  const draft = '给设置页加个深色模式开关'
  const output = '<enhanced_prompt>在设置页增加深色模式开关，接入现有主题状态。</enhanced_prompt>'
  let options = null
  const { ctx } = makeContext(output)
  ctx.llm.stream = (value) => {
    options = value
    return streamText(output)
  }
  const result = await enhance({
    ctx,
    config: {
      ...config,
      useCustomModel: true,
      enhanceProvider: 'deepseek-official',
      enhanceModel: 'deepseek-v4-pro',
    },
    draft,
    provider: 'deepseek-official',
    model: 'deepseek-flash',
  })
  assert.equal(result.status, 'changed')
  assert.equal(options.provider, 'deepseek-official')
  assert.equal(options.model, 'deepseek-flash')
  assert.match(options.system, /QUALITY BAR/)
})

await test('complex Pro drafts use the balanced prompt', async () => {
  const draft = '把 user service 拆一下，现在太大了'
  const output = '<enhanced_prompt>拆分当前 user service，保持对外接口不变，迁移后运行测试。</enhanced_prompt>'
  let system = ''
  const { ctx } = makeContext(output)
  ctx.llm.stream = (options) => {
    system = options.system
    return streamText(output)
  }
  const result = await enhance({
    ctx,
    config: {
      ...config,
      useCustomModel: true,
      enhanceProvider: 'deepseek-official',
      enhanceModel: 'deepseek-v4-pro',
    },
    draft,
  })
  assert.equal(result.status, 'changed')
  assert.match(system, /two to five times/)
  assert.match(system, /For a complex task/)
})

await test('an over-long Pro rewrite is retried once', async () => {
  const draft = '加个导出按钮'
  const long = `<enhanced_prompt>${'加个导出按钮。'.repeat(120)}</enhanced_prompt>`
  const short = '<enhanced_prompt>加个导出按钮，把当前列表导出为 CSV。</enhanced_prompt>'
  let calls = 0
  const { ctx } = makeContext(short)
  ctx.llm.stream = () => {
    calls += 1
    return streamText(calls === 1 ? long : short)
  }
  const result = await enhance({
    ctx,
    config: {
      ...config,
      useCustomModel: true,
      enhanceProvider: 'deepseek-official',
      enhanceModel: 'deepseek-v4-pro',
    },
    draft,
  })
  assert.equal(calls, 2)
  assert.equal(result.status, 'changed')
  assert.match(result.prompt, /CSV/)
})

await test('log redaction is rejected when rewritten as sample processing', async () => {
  const draft = '把日志里所有 Authorization 和 token 字段打码，保留 request id'
  const base = { draft, mode: 'intent-first', tagged: true, language: 'auto', maxLengthRatio: 5.5, maxPromptChars: 3000 }
  const bad = validatePrompt({ ...base, prompt: '对随请求提供的日志文本做脱敏，保留 request id。' })
  assert.ok(bad.includes('wrong_task_kind'), bad.join('\n'))
  const good = validatePrompt({ ...base, prompt: '修改日志输出代码，将 Authorization 和 token 字段改为掩码，保留 request id。' })
  assert.equal(good.includes('wrong_task_kind'), false, good.join('\n'))
})

await test('code-shaped log redaction carries a code-change hint', async () => {
  const draft = '把日志里所有 Authorization 和 token 字段打码，保留 request id'
  const output = '<enhanced_prompt>修改日志输出代码：将 Authorization 和 token 字段改为不可逆掩码，保留 request id。</enhanced_prompt>'
  let userMessage = ''
  let system = ''
  const { ctx } = makeContext(output)
  ctx.llm.stream = (options) => {
    userMessage = options.messages?.[0]?.content?.[0]?.text ?? ''
    system = options.system
    return streamText(output)
  }
  const result = await enhance({ ctx, config, draft })
  assert.equal(result.status, 'changed')
  assert.match(userMessage, /<task_kind_hint>/)
  assert.match(system, /<task_kind>CODE_CHANGE<\/task_kind>/)
  assert.match(system, /fixed placeholder/)
})

await test('a complete-looking draft gets the UNCHANGED completeness hint', async () => {
  const draft = DRAFTS.find((fixture) => fixture.id === 'already-complete').draft
  let userMessage = ''
  const { ctx } = makeContext('UNCHANGED')
  ctx.llm.stream = (options) => {
    userMessage = options.messages[0].content[0].text
    return streamText('UNCHANGED')
  }
  await enhance({ ctx, config, draft })
  assert.match(userMessage, /<completeness_hint>/)
  assert.match(userMessage, /return UNCHANGED/)
})

await test('enhance forwards model deltas to the caller', async () => {
  const draft = '加个导出 CSV 的按钮'
  const output = '<enhanced_prompt>Add a CSV export button.</enhanced_prompt>'
  const { ctx } = makeContext(output)
  const deltas = []
  await enhance({ ctx, config, draft, onDelta: (text) => deltas.push(text) })
  assert.equal(deltas.join(''), output)
})

await test('apply registers the tool, settings route, and enhance route', () => {
  const { ctx, tools, routes } = makeContext('UNCHANGED')
  apply(ctx, config)
  assert.deepEqual(tools.map((tool) => tool.name), ['enhance_prompt'])
  assert.deepEqual(routes.map((route) => route.path), ['/api/prompt-editor/settings', '/api/prompt-editor/enhance'])
  assert.deepEqual(routes[0].methods, ['GET', 'POST'])
  assert.equal(Config.dict.defaultMode.meta.volatile, true)
  assert.throws(() => apply(ctx, { ...config, defaultMode: 'nope' }), /defaultMode/)
  assert.throws(() => apply(ctx, { ...config, maxDraftChars: 10 }), /maxDraftChars/)
})

await test('tool execute returns a result and refuses a missing agent', async () => {
  const draft = '加个导出 CSV 的按钮'
  const { ctx, tools } = makeContext('<enhanced_prompt>Add a CSV export button to the table toolbar; reuse the existing export API; show a toast on success. Do not change the data model.</enhanced_prompt>')
  apply(ctx, config)
  const tool = tools[0]
  const result = await tool.execute({ draft }, {
    agent: { session: { header: { cwd: '/tmp' } } },
    signal: undefined,
  })
  assert.equal(result.changed, true)
  assert.match(result.prompt, /CSV/)
  await assert.rejects(() => tool.execute({ draft }, { signal: undefined }), /requires an agent Session/)
})

console.log(`\n${passed} checks passed`)
