# claude-termite

A Claude Code plugin: diagrams Claude draws that you walk with the arrow keys.

Ask Claude to show anything you can draw as boxes and arrows: a flow, a state
machine, a dependency graph, a database schema, a service architecture, a
decision tree, a family tree. The plugin gives Claude a `show` tool; a call
opens the [termite](https://github.com/blairjordan/termite) viewer full screen
in your terminal. Arrow keys move between nodes, a panel shows the selected
node's detail, Enter picks a node and hands it back to Claude, and `q` closes.
`/termite` opens the last diagram again, and `/termite file.json` opens a
diagram file.

The viewer draws pixels in terminals with a graphics protocol (kitty, Ghostty,
iTerm2, WezTerm, foot) and box-drawing characters everywhere else.

## Install

The viewer is a separate Rust program that must be on your `PATH`:

    cargo install --git https://github.com/blairjordan/termite

Then, at the prompt of a Claude Code terminal session:

    /plugin install termite --marketplace blairjordan/claude-termite

Answer `y` to add the marketplace, then choose a scope. From a shell:

    claude plugin install termite --marketplace blairjordan/claude-termite

## Development

    claude --plugin-dir .
    claude plugin validate .
    claude plugin test .
