# AI Engineering Starter Kit

Adds a working method with enforcement to a repository that is developed with [Claude Code](https://claude.com/claude-code): changes are verified and reviewed on their exact content, dangerous commands are stopped, and the agent loads only the context it needs.

It is a set of plain files: Node built-ins only, no dependencies, no service, no background process.

## Requirements
| Tool | Version | For |
|---|---|---|
| Node.js | 20 or newer | everything |
| git | tested with 2.39; finding merge conflicts between worktrees needs 2.38 | everything |
| Claude Code | tested with 2.1.345; older versions are not tested | hooks, agent, skills, path rules |
| GitHub CLI `gh` | signed in | only the merge check |

Developed on macOS; CI runs the tests on Linux. Windows is not tested. The project you install into can be in any language.

## Quick start
```bash
node bin/ai-kit.mjs install /path/to/project --dry-run
```
```bash
node bin/ai-kit.mjs install /path/to/project
```
Then, in that project:
1. Look at `.ai-kit/config.json`. The installer fills in the checks it recognises (npm scripts, pytest, ruff, Go, Cargo); correct the commands and add `risk` patterns for the parts that matter most.
2. Run `node .ai-kit/verify.mjs`.
3. Commit, and start a new Claude Code session.

The same `install` command updates an installed kit and remembers the chosen components.

## What you get
| Capability | Where |
|---|---|
| Independent auditor: read-only, other context, verdict tied to the exact content | `.claude/agents/auditor.md`, `SubagentStop` hook |
| Documentation maintenance: new false statements and unexplained changes fail; the agent corrects them, the script never edits | `.ai-kit/docs.mjs` |
| Progressive disclosure: short `CLAUDE.md`, procedures in skills, size limit checked | `finish-batch` skill, `docs.mjs` |
| Context forking: a question that needs many files returns only its conclusion | `investigate` skill |
| Path-scoped rules: load with their files; a rule that can never load is an error | `.claude/rules/`, `docs.mjs` |
| Just-in-time retrieval: file and line, or an outline, instead of the file | `.ai-kit/where.mjs` |
| Dynamic context injection: current state when a session starts or a skill loads | `SessionStart` hook, `finish-batch` |
| Deterministic hooks: refuse, ask, send back, file the verdict | `.ai-kit/hooks/` |
| Session continuity: notes of this branch, also after compaction | `PROGRESS.md`, `session.mjs` |
| Worktrees: hooks judge the checkout the work is in; shared files and merge conflicts are seen before a merge | `.ai-kit/parallel.mjs`, `.ai-kit/hooks/` |
| Batch workflow: quick checks between steps, full checks and one review at the end | `.ai-kit/verify.mjs` |

How each part is enforced, every setting and the limits: [template/.ai-kit/README.md](template/.ai-kit/README.md), which is installed with the kit. What comes next: [ROADMAP.md](ROADMAP.md).

## Choosing components
`--without a,b` leaves parts out, `--with a,b` adds optional ones.

| Component | Default |
|---|---|
| `guard`, `session`, `auditor`, `skills`, `rules`, `claude-md`, `progress` | on |
| `ci`: GitHub workflow for the integrity and documentation gates | off |
| `git-hooks`: pre-commit and pre-push for this clone | off |
| `worktree-links`: new worktrees share the folders in `proofLinks`, such as `node_modules` | off |
| `trial`: model choice, `parallel-work` skill, instructions for the compaction summary; not proven yet, see [ROADMAP.md](ROADMAP.md) | off |

The scripts in `.ai-kit/` are always installed. `auditor` needs `session`, which files its verdict.

## Existing configuration
- `.claude/settings.json`: the kit adds its hooks next to yours and, with `worktree-links`, the list of shared folders if you have none. It changes nothing else. The file is written again as indented JSON.
- `CLAUDE.md`: the kit adds one marked block at the end.
- Any other file that is in the way, or that you changed since the installation, is a conflict. Then **nothing** is written, and the exit code is 1. Merge it, leave the component out, or use `--skip-conflicts` to keep yours and install the rest.
- `.ai-kit/config.json` and `PROGRESS.md` are written once and never replaced.

## Removing it
```bash
node bin/ai-kit.mjs uninstall /path/to/project --dry-run
```
```bash
node bin/ai-kit.mjs uninstall /path/to/project
```
This removes the kit's files, hooks, marked block and receipts. Files you changed, such as your `config.json`, stay and are listed. Close running Claude Code sessions in that project first.

## Developing the kit
`template/` is what gets installed; `bin/ai-kit.mjs` installs it. `npm test` installs the kit into throwaway repositories and makes the gates refuse what they exist to refuse.
