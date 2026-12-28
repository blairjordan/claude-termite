# claude-termite

A Claude Code plugin: diagrams Claude draws in the conversation, which you can
open full screen and walk with the arrow keys.

![Claude draws checkout. The user opens an ERD of orders, line items and payments, then selects a retry in the payment sequence and asks Claude about duplicate charges.](docs/demo.gif)

Ask Claude to show a flow, an entity relationship diagram or a service
architecture. The plugin gives Claude a `show` tool, and the diagram appears
in the conversation, in colour, without stopping Claude. Where the whole
diagram does not fit your terminal, it is turned or broken over more rows, then
drawn with wrapped labels, and only then written as a list.

Claude can draw flows with groups, entity relationships, sequences, states,
classes, C4 architecture, git graphs, mind maps, timelines, Gantt charts, kanban
boards, treemaps, quadrant charts, pies and XY charts.

A `mermaid` code block in a reply is drawn too, as soon as its last line
arrives. `/copy` still gives the source, and a diagram of a kind the viewer does
not know stays as text.

`/termite` opens the last diagram in the
[termite](https://github.com/blairjordan/termite) viewer, full screen. Arrow
keys move between nodes, a panel shows the selected node's detail, and `q`
closes. A node marked `[+]` opens into a diagram of its own with enter, and esc
goes back. Picking a node (enter, or space on one that opens) puts it in your
prompt, so that you can go on and ask about it. `/termite file.mmd` opens a Mermaid diagram, and `/termite file.json` a
JSON one. A Mermaid file can carry the
[details the panel shows](https://github.com/blairjordan/termite#mermaid).

The viewer draws pixels in terminals with a graphics protocol (kitty, Ghostty,
iTerm2, WezTerm, foot) and box-drawing characters everywhere else. In the
conversation a diagram is always characters.

## Install

The viewer is a separate program that must be on your `PATH`, version 0.6.0 or
later. On Linux and macOS:

    curl -fsSL https://raw.githubusercontent.com/blairjordan/termite/main/install.sh | sh

Windows has a zip among the
[releases](https://github.com/blairjordan/termite/releases).

Then, at the prompt of a Claude Code terminal session:

    /plugin install termite --marketplace blairjordan/claude-termite

Answer `y` to add the marketplace, then choose a scope. From a shell:

    claude plugin install termite --marketplace blairjordan/claude-termite

## Development

    claude --plugin-dir .
    claude plugin validate .
    claude plugin test .

## Licence

[MIT](LICENSE): use it, change it and share it.
