# claude-termite

A Claude Code plugin: diagrams Claude draws in the conversation, which you can
open full screen and walk with the arrow keys.

![Claude draws an order flow in the conversation, then /termite opens it full screen and the arrow keys move between nodes](docs/demo.gif)

Ask Claude to show a flow, an entity relationship diagram or a service
architecture. The plugin gives Claude a `show` tool, and the diagram appears
in the conversation, in colour, without stopping Claude. Where the whole
diagram does not fit your terminal, it is turned to run the other way, then
drawn with wrapped labels and no rows, then written as a list of links.

`/termite` opens the last diagram in the
[termite](https://github.com/blairjordan/termite) viewer, full screen. Arrow
keys move between nodes, a panel shows the selected node's detail, and `q`
closes. `/termite file.json` opens a diagram file.

The viewer draws pixels in terminals with a graphics protocol (kitty, Ghostty,
iTerm2, WezTerm, foot) and box-drawing characters everywhere else. In the
conversation a diagram is always characters.

## Install

The viewer is a separate Rust program that must be on your `PATH`,
version 0.2.0 or later:

    cargo install --git https://github.com/blairjordan/termite

Then, at the prompt of a Claude Code terminal session:

    /plugin install termite --marketplace blairjordan/claude-termite

Answer `y` to add the marketplace, then choose a scope. From a shell:

    claude plugin install termite --marketplace blairjordan/claude-termite

## Development

    claude --plugin-dir .
    claude plugin validate .
    claude plugin test .
