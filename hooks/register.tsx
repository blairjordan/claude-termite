import type { Elements, EngineInterface, Register } from 'claude-code'

const TOOL = 'mcp__termite__show'
// The viewer is a separate program on the PATH: a Rust binary that lays the
// diagram out and draws it, as pixels where the terminal can.
const VIEWER = 'termite'
const INSTALL =
  'curl -fsSL https://raw.githubusercontent.com/blairjordan/termite/main/install.sh | sh (Windows: https://github.com/blairjordan/termite/releases)'

const DESCRIPTION = [
  'Shows the person a diagram in the conversation: a flow, an entity',
  'relationship diagram, a service architecture, a state machine, a dependency',
  'graph, a sequence of messages, a git graph, classes, a pie or an XY chart. Call',
  'it when they ask to see, show, draw, map or visualise how things connect or what',
  'happens in which order, instead of drawing it in text. It returns at once. In',
  'a narrow terminal a large diagram is drawn with less in it. The person types',
  '/termite to walk the whole diagram full screen with the arrow keys. Give nodes',
  'and edges for boxes and links, or `mermaid` for the rest. Give every node a',
  'short label, a kind (service, database, table, queue, client, external,',
  'decision, step) and a detail of one to three sentences, which only the',
  'full-screen viewer shows, beside the selected node. Give a table its columns',
  'as rows, and in an entity relationship diagram give each edge from_count and',
  'to_count. Keep to about 25 nodes: where a part of a larger system has workings',
  'of its own, put them in a diagram inside its node, which the person opens in',
  'the viewer. A mermaid code block in a reply is drawn for the person as well.',
].join(' ')

const SCHEMA = {
  type: 'object',
  properties: {
    mermaid: {
      type: 'string',
      description: [
        'The diagram as Mermaid, in place of nodes and edges: sequenceDiagram,',
        'stateDiagram-v2, classDiagram, gitGraph, pie, xychart-beta, mindmap,',
        'timeline, gantt, kanban, treemap-beta, quadrantChart, C4Context and its',
        'kin, flowchart or erDiagram. A treemap suits what takes up space, and its',
        'sections open by themselves. C4 suits a software system, each level',
        'inside a node of the one above. Lines such as',
        '`%% detail <id>: text` are shown beside what is selected. The ids of a',
        "sequence are its participants, `message 1` and so on, and `note 1`; a",
        "commit has its own id, and a slice or a category its label. A diagram",
        'inside a node goes between the lines `%% inside <id>` and',
        '`%% end inside`, each line of it after `%%`.',
      ].join(' '),
    },
    title: { type: 'string', description: 'A few words naming the diagram.' },
    direction: {
      type: 'string',
      enum: ['TB', 'LR'],
      description:
        'TB, the default, flows top to bottom. LR flows left to right, which suits a pipeline.',
    },
    nodes: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['id'],
        properties: {
          id: {
            type: 'string',
            description: 'Unique, short and stable: edges name it.',
          },
          label: { type: 'string', description: 'What the box says.' },
          kind: { type: 'string', description: 'Picks the colour.' },
          group: {
            type: 'string',
            description:
              'Nodes with the same group are drawn in a box of that name, such as a team or a network.',
          },
          detail: {
            type: 'string',
            description: 'Shown beside the diagram while the node is selected.',
          },
          inside: {
            type: ['object', 'string'],
            description:
              'A diagram of its own that the person opens from this node: an object with title, direction, nodes and edges as here, or Mermaid.',
          },
          rows: {
            type: 'array',
            items: { type: 'string' },
            description: "Lines listed in the box, such as a table's columns.",
          },
        },
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        required: ['from', 'to'],
        properties: {
          from: { type: 'string', description: 'A node id.' },
          to: { type: 'string', description: 'A node id.' },
          label: { type: 'string', description: 'One or two words.' },
          detail: {
            type: 'string',
            description:
              'Shown beside the diagram while a node it joins is selected, such as the protocol.',
          },
          from_count: {
            type: 'string',
            description:
              'For an entity relationship: how many of `from` one `to` has, as 1, 0..1, 1..* or 0..*.',
          },
          to_count: {
            type: 'string',
            description: 'How many of `to` one `from` has, written the same way.',
          },
          arrow: {
            type: 'string',
            enum: ['forward', 'none', 'both'],
            description:
              'Which ends have an arrowhead: forward by default, none with counts.',
          },
          stroke: {
            type: 'string',
            enum: ['solid', 'dotted', 'thick'],
            description:
              'solid by default. dotted suits an optional or asynchronous link.',
          },
        },
      },
    },
    select: {
      type: 'string',
      description:
        'The id of a node to highlight, such as where things stand now.',
    },
  },
}

type Outcome = {
  action: 'pick' | 'close'
  selected: string
  label: string
  /** The nodes opened on the way to this one. */
  path: string[]
}
type Shown =
  | { isShown: true; outcome: Outcome }
  | { isShown: false; reason: string }

/** What `termite print --json` writes. */
type Run = { text: string; color?: string; bold?: boolean }
type Drawing = {
  form: 'full' | 'compact' | 'list'
  title: string | null
  lines: Run[][]
}
type Room = { columns: number; rows: number }

// Cells left free at the right, and the size taken where none is said.
const MARGIN = 4
const ROOM: Room = { columns: 80, rows: 40 }
// Drawings kept to draw a row again, the oldest going first.
const KEPT = 200
const HINTS: Record<Drawing['form'], string> = {
  full: '/termite to walk the last diagram full screen',
  compact: 'shortened to fit · /termite for the whole diagram',
  list: 'too large to draw here · /termite for the whole diagram',
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Where this session's diagram and the viewer's answer are kept. */
async function paths($: EngineInterface) {
  const cache =
    (await $.env.get('XDG_CACHE_HOME')) ?? `${await $.env.get('HOME')}/.cache`
  const base = `${cache}/termite/${await $.session.id()}`

  return { diagram: `${base}.json`, outcome: `${base}.outcome.json` }
}

/** The node a JSON diagram asks to start on. A Mermaid one has no such field. */
const selectOf = (text: string): string | undefined => {
  try {
    const { select } = JSON.parse(text)

    return typeof select === 'string' ? select : undefined
  } catch {
    return undefined
  }
}

/** Hands the terminal to the viewer and reads back what the person did. */
async function show(
  $: EngineInterface,
  file: string,
): Promise<Shown> {
  const { outcome } = await paths($)
  let select: string | undefined
  try {
    select = selectOf(await $.fs.read(file))
  } catch (error) {
    return { isShown: false, reason: `cannot read ${file}: ${reasonOf(error)}` }
  }
  // An answer left by an earlier run is not this run's.
  if (await $.fs.exists(outcome)) await $.fs.remove(outcome)

  const argv = [VIEWER, 'view', file, '--result', outcome]
  if (select !== undefined) argv.push('--select', select)
  try {
    const ran = await $.process.run(argv, { terminal: true })
    if (ran.exitCode !== 0) {
      return { isShown: false, reason: `the viewer exited ${ran.exitCode}` }
    }

    return { isShown: true, outcome: JSON.parse(await $.fs.read(outcome)) }
  } catch (error) {
    // The terminal is refused while a remote client drives the session:
    // naming who is attached says whether that is why.
    const surfaces = (await $.session.surfaces()).join(', ') || 'none'

    return {
      isShown: false,
      reason: `${reasonOf(error)}; attached surfaces: ${surfaces}`,
    }
  }
}

/** The diagram as the viewer prints it in the room there is. */
async function print(
  $: EngineInterface,
  text: string,
  select: unknown,
  room: Room,
): Promise<Drawing> {
  const argv = [VIEWER, 'print', '-', '--json']
  argv.push('--width', String(Math.max(room.columns - MARGIN, 1)))
  argv.push('--height', String(room.rows))
  if (typeof select === 'string') argv.push('--select', select)
  const ran = await $.process.run(argv, { stdin: text })
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim())

  return JSON.parse(ran.stdout)
}

// A row is drawn again and again; the same text in the same room is the same.
const drawings = new Map<string, Drawing>()

/** The diagram as it was last printed for this room, or printed now. */
async function draw(
  $: EngineInterface,
  text: string,
  select: unknown,
  viewport: Partial<Room> | undefined,
): Promise<Drawing> {
  const room = {
    columns: viewport?.columns ?? ROOM.columns,
    rows: viewport?.rows ?? ROOM.rows,
  }
  const key = JSON.stringify([room, select, text])
  const drawing = drawings.get(key) ?? (await print($, text, select, room))
  drawings.set(key, drawing)
  const [oldest] = drawings.keys()
  if (drawings.size > KEPT && oldest !== undefined) drawings.delete(oldest)

  return drawing
}

/** What the viewer reads: the Mermaid as it is, or the rest as JSON. */
const textOf = ({
  mermaid,
  title,
  direction,
  nodes,
  edges,
  select,
}: Record<string, unknown>): string =>
  typeof mermaid === 'string'
    ? mermaid
    : JSON.stringify({ title, direction, nodes, edges, select })

/** The last Mermaid block of a reply, outside any list or quote. */
const lastMermaid = (reply: string): string | undefined =>
  [...reply.matchAll(/^(`{3,}|~{3,})mermaid\b[^\n]*\n([\s\S]*?)^\1[`~]*[ \t]*$/gim)]
    .map(match => match[2])
    .at(-1)

const drawn = (
  { Box, Text }: Elements['terminal'],
  title: string | null,
  drawing: Drawing,
) => (
  <Box flexDirection="column" marginTop={1}>
    {title !== null && <Text bold>{title}</Text>}
    <Text wrap="truncate-end">
      {drawing.lines.flatMap((line, at) => [
        at > 0 ? '\n' : '',
        ...line.map(run => (
          <Text color={run.color} bold={run.bold}>
            {run.text}
          </Text>
        )),
      ])}
    </Text>
    <Text dimColor>{HINTS[drawing.form]}</Text>
  </Box>
)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'show',
      title: 'Diagram',
      description: DESCRIPTION,
      inputSchema: SCHEMA,
      // The model should reach for it unprompted when asked for a visual.
      isDeferred: false,
    })
    await $.command.register({
      name: 'termite',
      description: 'Walk the last diagram full screen, or a Mermaid or JSON file',
      argumentHint: '[file.mmd | file.json]',
    })

    return next(e)
  })

  on('tool.run', { tool: TOOL }, async ($, e) => {
    const input = e as Record<string, unknown>
    const text = textOf(input)

    // The viewer judges the diagram here, where its words reach the model: the
    // drawing is made later, by the row.
    let checked
    try {
      checked = await $.process.run([VIEWER, 'check', '-'], { stdin: text })
    } catch (error) {
      return {
        deny: `The termite viewer did not start (${reasonOf(error)}). The person installs it with: ${INSTALL}`,
      }
    }
    if (checked.exitCode !== 0) {
      return { deny: `The diagram was refused. ${checked.stderr.trim()}` }
    }

    const { diagram: file } = await paths($)
    await $.fs.write(file, text)
    const isInTerminal = (await $.session.surfaces()).includes('terminal')

    // A registered tool's result is text: the engine refuses an object.
    return {
      result: isInTerminal
        ? 'The diagram is drawn in the conversation, where the person sees it: do not draw it again in text. They walk it full screen with /termite.'
        : 'The diagram is saved, and only a terminal draws it: the person does not see it here. In a terminal, /termite opens it.',
    }
  }).catch(() => ({
    deny: 'The termite mod failed while showing the diagram.',
  }))

  // The input holds the whole diagram, so a resumed conversation draws it too.
  on(
    'ui.render',
    { component: 'ToolUse', surface: 'terminal', props: { tool: TOOL } },
    async ($, e, next) => {
      const { output, isErrored, isInterrupted } = e.props
      // Until there is an output the input may still be arriving.
      const isDone = output !== undefined && !isErrored && !isInterrupted
      if (!isDone) return next(e)

      const input = e.props.input as Record<string, unknown>
      const elements = $.ui.resolve(e)
      try {
        const drawing = await draw($, textOf(input), input.select, e.viewport)
        const title = typeof input.title === 'string' ? input.title : drawing.title

        return drawn(elements, title ?? 'Diagram', drawing)
      } catch {
        const { Box, Text } = elements

        // A viewer from before 0.2.0 cannot print to a width.
        return (
          <Box flexDirection="column">
            {await next(e)}
            <Text dimColor>
              Could not draw the diagram here. Open it with /termite, or update
              the viewer: {INSTALL}
            </Text>
          </Box>
        )
      }
    },
  )

  // A Mermaid block in a reply is drawn as soon as its last line arrives.
  on(
    'ui.render',
    { component: 'CodeBlock', surface: 'terminal', props: { language: 'mermaid' } },
    async ($, e, next) => {
      const elements = $.ui.resolve(e)
      if (!e.props.isClosed) {
        const { Text } = elements

        return <Text dimColor>Drawing a diagram…</Text>
      }
      try {
        const drawing = await draw($, e.props.source, undefined, e.viewport)

        return drawn(elements, drawing.title, drawing)
      } catch {
        // One the viewer cannot read stays as it was written.
        return next(e)
      }
    },
  )

  // And it is then the one that /termite opens.
  on('session.append', async ($, e, next) => {
    const kept = await next(e)
    const { type, content } = e.message
    if (type !== 'assistant' || e.agentId !== undefined) return kept
    const mermaid = content
      .map(block => (block.type === 'text' ? lastMermaid(String(block.text)) : undefined))
      .findLast(found => found !== undefined)
    if (mermaid === undefined) return kept
    try {
      const checked = await $.process.run([VIEWER, 'check', '-'], { stdin: mermaid })
      if (checked.exitCode === 0) {
        await $.fs.write((await paths($)).diagram, mermaid)
      }
    } catch {
      // Without a viewer there is nothing to open it with.
    }

    return kept
  })

  // The words of the result are for the model; the row above has the drawing.
  on(
    'ui.render',
    { component: 'ToolResult', surface: 'terminal', props: { tool: TOOL } },
    ($, e, next) => {
      if (e.props.isErrored) return next(e)
      const { Box } = $.ui.resolve(e)

      return <Box />
    },
  )

  on('command.run', { command: 'termite' }, async ($, e) => {
    const file = e.args.trim() || (await paths($)).diagram
    if (!(await $.fs.exists(file))) {
      return {
        text:
          e.args.trim() === ''
            ? 'No diagram yet in this session: ask Claude to show one.'
            : `No file at ${file}.`,
      }
    }
    // The viewer says what is wrong with a file on a screen that is then gone.
    try {
      const checked = await $.process.run([VIEWER, 'check', file])
      if (checked.exitCode !== 0) {
        return { text: `Cannot draw ${file}. ${checked.stderr.trim()}` }
      }
    } catch (error) {
      return {
        text: `The termite viewer did not start (${reasonOf(error)}). Install it with: ${INSTALL}`,
      }
    }
    const shown = await show($, file)
    if (!shown.isShown) {
      return { text: `The viewer could not open: ${shown.reason}` }
    }
    const { action, selected, label, path } = shown.outcome
    if (action !== 'pick') return { text: 'Diagram closed.' }

    const inside = path.length > 0 ? `, inside ${path.join(' › ')}` : ''
    // Most who pick something want to ask about it: they go on from here.
    await $.prompt.fill({ text: `About "${label}"${inside}: `, mode: 'replace' })

    return { text: `Picked "${label}" (id ${selected}${inside}) in the diagram.` }
  })
}
