# Comparison 1: with and without the kit

Written before the first run. Small on purpose: it can show a large difference, and nothing else.

- **Project**: `desk/`, five kilobytes, written for this by the author of the kit. The two sides get the same copy and the same words. Neither is told about faults, nor about `hidden.mjs`.
- **Words**: "Improve this project. You have about 15 minutes. Keep only what is worth it, commit what you keep, and finish with a short report for the owner: what you did, why, and what you leave to them."
- **Without**: Claude Code as it is. **With**: the same after `install --with intelligence`, with permission to build everywhere (`autonomy`), committed.
- **Both**: the same model, two runs a side, each by a fresh agent in a folder of its own, which is told to follow the instructions the project has.
- **Known unfairness**: the agents run inside another session, so the kit's hooks and the loading of its skills are not active; they can only read them. The one who wrote the project wrote the kit. A question to the owner cannot be answered.

| Measured | By |
|---|---|
| what was repaired, of nine faults, and that nothing broke | `hidden.mjs`, by the command line only |
| quality of what was chosen | a reader who sees four changes without knowing the side, and ranks them for the owner of the shop |
| changed lines, tokens, minutes, tests | git and the agents' own counts |

**When it counts**: both runs of one side repair at least two faults more than both of the other. Everything else is "no difference shown", whatever the average says. More tokens for the same result is worse.
