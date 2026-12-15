# Changelog

Shown by the installer when an older installation is updated. One section per version, newest first.

## 0.2.0
- Hooks judge the checkout the work is in, also after a session entered a worktree. `node .ai-kit/parallel.mjs` shows shared files and merge conflicts between checkouts.
- `node .ai-kit/where.mjs <file path>` prints an outline with line ranges.
- `node .ai-kit/run.mjs <command>` keeps a command's whole output in a file and prints the exit code, the failing lines and the end. `verify.mjs` does the same for a failed check.
- The session start names uncommitted files and other checkouts.
- Updates: refuse a downgrade, undo everything when a step fails, keep a file you changed unless the kit's version changed too, show differences with `--diff`.
- Nothing to change in `config.json`.

## 0.1.0
- First version.
