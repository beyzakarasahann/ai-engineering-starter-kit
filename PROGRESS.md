# Progress

State of the present batch; plans are in `ROADMAP.md`, released changes in `CHANGELOG.md`.

## Current batch: `feat/distribution`
Goal: version 0.2 - the efficiency parts of the source system, and updates that other projects can take safely.
- Done: worktree-aware hooks, conflict check, outlines, `trial` (branch `feat/worktrees-and-outlines`, the base of this one); `run.mjs`; `update` with release notes, `--diff`, rollback and downgrade protection; install through npx from git.
- Tried by hand: update from the real 0.1 to 0.2, npx from a local git address, removal, dry run on a large project with its own setup.
- Reviewed independently in three rounds; the blocking findings are fixed and have tests.
- Left: a live session with the installed kit (hooks, auditor, `investigate`, `finish-batch`, real compaction); npx from the hosted repository.
- Failed attempt: the command line Claude Code has its own sign-in, so `claude -p` could not run the live test.
- Decided: new components are announced, never switched on by an update. A changed file blocks an update only when the kit changed it too.
