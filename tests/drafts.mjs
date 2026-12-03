/**
 * Twenty prompt drafts for live and structural evaluation.
 * `expect` is guidance for a future live model run, not an exact snapshot.
 */
export const DRAFTS = [
  {
    id: 'bug-safari',
    mode: 'intent-first',
    draft: '登录页在 Safari 上白屏，帮我修一下',
    expect: { intent: 'bug fix', facts: ['Safari'], notes: 'Should ask for repro details only if delegated, not invented.' },
  },
  {
    id: 'csv-export',
    mode: 'intent-first',
    draft: '加个导出 CSV 的按钮',
    expect: { intent: 'feature', facts: ['CSV'] },
  },
  {
    id: 'split-user-service',
    mode: 'intent-first',
    draft: '把 user service 拆一下，现在太大了',
    expect: { intent: 'refactor', facts: ['user service'] },
  },
  {
    id: 'research-runtime',
    mode: 'intent-first',
    draft: '调研一下 Bun 和 Node 哪个适合我们，给个结论',
    expect: { intent: 'research', facts: ['Bun', 'Node'] },
  },
  {
    id: 'release-notes',
    mode: 'intent-first',
    draft: '把这段发布说明写清楚，别太营销',
    expect: { intent: 'writing' },
  },
  {
    id: 'sales-analysis',
    mode: 'intent-first',
    draft: '分析一下这份销售数据，看看哪个地区增长最快',
    expect: { intent: 'data analysis' },
  },
  {
    id: 'add-monitoring',
    mode: 'intent-first',
    draft: '给这个服务加监控，出问题能告警',
    expect: { intent: 'ops' },
  },
  {
    id: 'vague-file',
    mode: 'intent-first',
    draft: '帮我处理一下这东西',
    context: '[附件1: report.md] 一份尚未完成的季度报告。',
    expect: { intent: 'ambiguous with attachment', notes: 'Must delegate decisions to the executor, not invent content.' },
  },
  {
    id: 'async-refactor',
    mode: 'intent-first',
    draft: '把这个函数改成 async：\n```js\nfunction load(id) { return fetch(`/api/${id}`) }\n```',
    expect: { intent: 'code change', facts: ['async', 'function load(id)'] },
  },
  {
    id: 'url-spec',
    mode: 'intent-first',
    draft: '照着 https://example.com/spec/v2 实现导出接口，字段按文档，不要改现有 API',
    expect: { intent: 'implementation from spec', facts: ['https://example.com/spec/v2', 'API'] },
  },
  {
    id: 'timeout-numbers',
    mode: 'intent-first',
    draft: '把超时从 30 秒改成 45 秒，失败重试 3 次，间隔 1.5 秒',
    expect: { intent: 'config change', facts: ['30', '45', '3', '1.5'] },
  },
  {
    id: 'concurrency-range',
    mode: 'intent-first',
    draft: '导出要支持 8-10 个并发，内存别超过 512 MB',
    expect: { intent: 'performance constraint', facts: ['8-10', '512 MB'] },
  },
  {
    id: 'path-default',
    mode: 'intent-first',
    draft: '把 src/config/app.ts 里的默认超时改成 60 秒，别动其他配置',
    expect: { intent: 'config change', facts: ['src/config/app.ts', '60 秒'] },
  },
  {
    id: 'react-version',
    mode: 'intent-first',
    draft: '升级到 React 19.2，顺便把 useEffect 的依赖警告清掉',
    expect: { intent: 'dependency upgrade', facts: ['React 19.2', 'useEffect'] },
  },
  {
    id: 'already-complete',
    mode: 'intent-first',
    draft: '把 src/api/client.ts 里的 fetch 超时从 10 秒改成 30 秒；只改这一处，不改函数签名；改完运行 npm test -- client；如果测试失败，只报告失败用例，不要扩大改动。',
    expect: { intent: 'already executable', unchanged: true },
  },
  {
    id: 'strict-ambiguity',
    mode: 'strict',
    draft: '把"处理一下这个报错"改清楚',
    expect: { intent: 'strict clarification', notes: 'Minimal edit, no expansion.' },
  },
  {
    id: 'mixed-language',
    mode: 'intent-first',
    draft: '给 parseConfig 加一个 fallback，找不到 config.json 时用默认值，并打一条 warn 日志',
    expect: { intent: 'code change', facts: ['parseConfig', 'config.json'] },
  },
  {
    id: 'token-logs',
    mode: 'intent-first',
    draft: '把日志里所有 Authorization 和 token 字段打码，保留 request id',
    expect: { intent: 'security change', facts: ['Authorization', 'token', 'request id'] },
  },
  {
    id: 'unit-test-pay',
    mode: 'intent-first',
    draft: '给 pay() 加单元测试，覆盖负数、0、正常金额三种情况',
    expect: { intent: 'test writing', facts: ['pay()'] },
  },
  {
    id: 'multi-step',
    mode: 'intent-first',
    draft: '先跑 npm test，失败就修，修完再跑，最后把改动列出来',
    expect: { intent: 'multi-step workflow', facts: ['npm test'] },
  },
]
