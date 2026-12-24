# Third-party skills in this folder

Copied as plain files on 2026-12-24 (no install scripts run). Both sources are MIT licensed.

| Source | What was copied | Licence |
|---|---|---|
| pstack, by Lauren Tan: https://github.com/cursor/plugins/tree/main/harness/pstack/claude-code | 60 skills in this folder and 2 agents in `.claude/agents/` (`poteto-agent`, `comment-sicko`) | MIT |
| Matt Pocock's skills: https://github.com/mattpocock/skills | the 27 skills listed in its `.claude-plugin/plugin.json` | MIT |

Renamed to avoid clashes: Matt Pocock's `tdd`, `teach` and `code-review` are `matt-tdd`, `matt-teach` and `matt-code-review` here
(pstack has its own `tdd` and `teach`, and Claude Code has a built-in `/code-review`). References inside his skills were updated to match.

Not copied: gstack (https://github.com/garrytan/gstack). Most of its skills depend on its own scripts, so it only works after running its `./setup` installer.

To update, copy the newer files from the same sources over these folders.
