## Working method (ai-kit)
Related changes form one batch: one branch, one pull request, one commit per logical step. A critical fix is a batch of its own.
- **At the start:** branch (`fix/`, `feat/`, `chore/`, `docs/`) and write down the acceptance criteria. For a bug, write the test that fails first. Build the smallest change that fixes the cause.
- **While building:** run the single tests of what you touch and `node .ai-kit/verify.mjs --quick` before a commit. No full suite, audit or CI wait between steps.
- **At the end, once:** the `finish-batch` skill has the procedure. The merge hook refuses unless every check is green and the review approved exactly this content.
- Keep the "Current batch" part of the progress file short: goal, done, left, open decisions. It is shown at every session start on its branch.

Finding things: `node .ai-kit/where.mjs <term>` gives file and line for a definition, endpoint, screen text or document section. With a file path it prints an outline. Use it before opening a large file, then read the lines that matter. A question that needs many files goes to the `investigate` skill.

A failed command shows only part of a long output, and its last lines can be missing. Run long tests and builds as `node .ai-kit/run.mjs <command>`: it prints the exit code, the failing lines and the end, and names the file with everything. Search that file before running the command again.

Report what was verified, what was not, and what is uncertain. If a gate is wrong, fix the gate in its own commit with a `Gate-change: <why>` line; never go around it.
