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

/** `/termite` as the person types it. */
const typed = (args: string) =>
  ({
    command: 'termite',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 100 },
  }) as const

const PRINTED = {
  form: 'compact',
  title: null,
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
  expect(text).toContain('install.sh')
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

test('/termite opens a Mermaid file and names the node picked', async ($, on) => {
  const runs: (readonly string[])[] = []
  on('session.id', () => ({ value: 'abc' }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.exists', (_, e) => ({ value: e.path.endsWith('/flow.mmd') }))
  on('fs.read', (_, e) => ({
    value:
      e.path.endsWith('/flow.mmd')
        ? 'flowchart TD\n  api[API] --> db\n  %% detail api: Routes calls.'
        : JSON.stringify({ action: 'pick', selected: 'api', label: 'API', path: ['Shop'] }),
  }))
  const drafts: string[] = []
  on('prompt.fill', (_, e) => {
    drafts.push(e.text)

    return { isFilled: true }
  })
  on('process.run', (_, e) => {
    runs.push(e.argv)

    return ran(0)
  })

  const answer = await $.command.run(typed('flow.mmd'))

  expect(answer.text).toBe('Picked "API" (id api, inside Shop) in the diagram.')
  expect(drafts).toEqual(['About "API", inside Shop: '])
  expect(runs.map(argv => argv.slice(0, 3))).toEqual([
    ['termite', 'check', 'flow.mmd'],
    ['termite', 'view', 'flow.mmd'],
  ])
  expect(runs[1]).not.toContain('--select')
})

test('/termite says why a file cannot be drawn', async ($, on) => {
  const runs: (readonly string[])[] = []
  on('session.id', () => ({ value: 'abc' }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.exists', () => ({ value: true }))
  on('process.run', (_, e) => {
    runs.push(e.argv)

    return ran(1, 'Error: line 1: termite draws `flowchart` and `erDiagram`')
  })

  const answer = await $.command.run(typed('seq.mmd'))

  expect(answer.text).toContain('termite draws `flowchart`')
  expect(runs.length).toBe(1)
})

test('a Mermaid diagram reaches the viewer as it was written', async ($, on) => {
  const mermaid = 'sequenceDiagram\n  web->>api: ask\n  %% detail message 1: Once a day.'
  const files = new Map<string, string>()
  let checked: string | undefined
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
    checked = e.init?.stdin as string

    return ran(0)
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: TOOL, title: 'Asking', mermaid })

  expect(checked).toBe(mermaid)
  expect([...files.values()]).toEqual([mermaid])
})

test('the counts of an entity relationship reach the viewer', async ($, on) => {
  const inputs: unknown[] = []
  on('process.run', (_, e) => {
    inputs.push(e.init?.stdin)

    return { value: { ...ran(0).value, stdout: JSON.stringify(PRINTED) } }
  })
  const edge = { from: 'api', to: 'db', from_count: '1', to_count: '0..*' }

  const ui = await $.ui.mount(row(90, { input: { ...DIAGRAM, edges: [edge] } }))
  await ui.find({ type: 'Box' })

  expect(JSON.stringify(inputs)).toContain('0..*')
  await ui.unmount()
})

const block = (source: string, isClosed: boolean) =>
  ({
    plugin: 'termite',
    surface: 'terminal',
    component: 'CodeBlock',
    viewport: { columns: 100, rows: 50 },
    props: { language: 'mermaid', source, isClosed },
  }) as const

test('a Mermaid block in a reply is drawn once it is whole', async ($, on) => {
  const inputs: unknown[] = []
  on('process.run', (_, e) => {
    inputs.push(e.init?.stdin)
    const stdout = JSON.stringify({ ...PRINTED, title: 'Trip' })

    return { value: { ...ran(0).value, stdout } }
  })

  const open = await $.ui.mount(block('', false))
  expect(JSON.stringify(await open.find({ type: 'Text' }))).toContain('Drawing a diagram')
  expect(inputs).toEqual([])
  await open.unmount()

  const closed = await $.ui.mount(block('mindmap\n  Trip', true))
  const text = JSON.stringify(await closed.find({ type: 'Box' }))
  expect(text).toContain('API')
  expect(text).toContain('Trip')
  expect(inputs).toEqual(['mindmap\n  Trip'])
  await closed.unmount()
})

test('a block the viewer cannot read stays as it was written', async ($, on) => {
  on('process.run', () => ran(1, 'Error: termite draws `flowchart`'))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>the source</Text>
  })

  const ui = await $.ui.mount(block('journey\n  title Day', true))

  expect(JSON.stringify(await ui.find({ type: 'Text' }))).toContain('the source')
  await ui.unmount()
})

test('/termite opens the last diagram of a reply', async ($, on) => {
  const files = new Map<string, string>()
  on('session.id', () => ({ value: 'abc' }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)

    return { value: undefined }
  })
  on('process.run', (_, e) =>
    ran(String(e.init?.stdin).startsWith('journey') ? 1 : 0),
  )
  const reply = async (text: string) => {
    const content = [{ type: 'text' as const, text }]
    await $.session.append({
      message: { type: 'assistant', role: 'assistant', content },
      door: 'response',
      origin: { kind: 'model', model: 'claude-opus-5-6' },
      uuid: crypto.randomUUID(),
    })
  }

  await reply('No diagram here, only `mermaid`.')
  expect(files.size).toBe(0)
  await reply('```mermaid\npie\n"a" : 1\n```\nand\n```mermaid\ngraph TD\na-->b\n```\ndone')
  await reply('```mermaid\njourney\n```')
  expect([...files]).toEqual([
    ['/home/me/.cache/termite/abc.json', 'graph TD\na-->b\n'],
  ])
})
