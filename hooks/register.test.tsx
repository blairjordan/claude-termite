import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__termite__show'
const DIAGRAM = {
  title: 'Two services',
  nodes: [
    { id: 'api', label: 'API' },
    { id: 'db', label: 'Orders table' },
  ],
  edges: [{ from: 'api', to: 'db' }],
}
const ran = (exitCode: number, stderr = '') => ({
  value: {
    exitCode,
    stdout: '',
    stderr,
    isStdoutTruncated: false,
    isStderrTruncated: false,
  },
})

const PRINTED = {
  form: 'compact',
  lines: [[{ text: '● ', color: '#6eaafa' }, { text: 'API', bold: true }]],
}
const row = (columns: number, props = {}) =>
  ({
    plugin: 'termite',
    surface: 'terminal',
    component: 'ToolUse',
    viewport: { columns, rows: 50 },
    props: {
      tool_use_id: 'call-1',
      tool: TOOL,
      input: DIAGRAM,
      output: 'drawn',
      isRunning: false,
      isErrored: false,
      isInterrupted: false,
      ...props,
    },
  }) as const

test('a call returns at once, and never takes the terminal', async ($, on) => {
  // Each hook here stands for the engine beneath the mod.
  const files = new Map<string, string>()
  const runs: { argv: readonly string[]; terminal?: true }[] = []
  on('tool.register', () => ({ value: { tool: TOOL } }))
  on('command.register', () => ({ value: { command: 'termite' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'abc' }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)

    return { value: undefined }
  })
  on('process.run', (_, e) => {
    runs.push(e)

    return ran(0)
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const answer = await $.tool.call({ tool: TOOL, ...DIAGRAM })

  expect(answer.result).toContain('drawn in the conversation')
  expect(runs.map(run => run.argv)).toEqual([['termite', 'check', '-']])
  expect(files.get('/home/me/.cache/termite/abc.json')).toContain('Orders table')
})

test('the row draws what the viewer prints for its width', async ($, on) => {
  const runs: (readonly string[])[] = []
  on('process.run', (_, e) => {
    runs.push(e.argv)

    return { value: { ...ran(0).value, stdout: JSON.stringify(PRINTED) } }
  })

  const ui = await $.ui.mount(row(100))
  const text = JSON.stringify(await ui.find({ type: 'Box' }))

  expect(text).toContain('Two services')
  expect(text).toContain('API')
  expect(text).toContain('#6eaafa')
  expect(text).toContain('shortened to fit')
  expect(runs[0]).toEqual(
    ['termite', 'print', '-', '--json', '--width', '96', '--height', '50'],
  )
  await ui.unmount()
})

test('a call whose input is still arriving keeps its usual row', async ($, on) => {
  const runs: unknown[] = []
  on('process.run', (_, e) => {
    runs.push(e.argv)

    return ran(1, 'Error: missing field `nodes`')
  })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>the usual row</Text>
  })

  const ui = await $.ui.mount(row(100, { input: {}, output: undefined }))
  const text = JSON.stringify(await ui.find({ type: 'Text' }))

  expect(text).toContain('the usual row')
  expect(runs).toEqual([])
  await ui.unmount()
})

test('a viewer too old to print to a width says how to update', async ($, on) => {
  on('process.run', () => ran(2, "error: unexpected argument '--json'"))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>the usual row</Text>
  })

  const ui = await $.ui.mount(row(100))
  const text = JSON.stringify(await ui.find({ type: 'Box' }))

  expect(text).toContain('the usual row')
  expect(text).toContain('cargo install')
  await ui.unmount()
})

test('a diagram the viewer refuses is denied in its words', async ($, on) => {
  on('tool.register', () => ({ value: { tool: TOOL } }))
  on('command.register', () => ({ value: { command: 'termite' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('process.run', () => ran(1, 'Error: two nodes share the id "api"'))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const answer = await $.tool.call({ tool: TOOL, ...DIAGRAM })

  expect(answer.isError).toBe(true)
  expect(answer.text).toContain('two nodes share the id')
})
