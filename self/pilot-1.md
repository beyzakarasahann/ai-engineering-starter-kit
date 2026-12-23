# Pilot 1: the kit improves itself for 30 minutes

Written before the run. The run cannot change this folder, the installed copy in `.ai-kit/` and `.claude/`, or what counts as a gate (`.ai-kit/config.json`).

- **Before**: the tag `self-baseline-1`. **After**: the end of the run on the branch of the pilot.
- **Budget**: 30 minutes (the owner made it shorter before the start), low risk, one session. Nothing is pushed or merged.

## What is compared, and when it counts as better
| | How | Better | Worse |
|---|---|---|---|
| 1 The list of findings | the first ten of `discover.mjs --all` of both versions, on this repository at the tag and on `shelf/`, mixed without naming the version; a reader who did not build it says for each: true? does it say what to do? worth an hour? | at least 2 more of ten with three times yes | fewer |
| 2 What every session pays | `measure.mjs`: `everySession`, characters | 5% less | 5% more |
| 3 What stands in the way | `measure.mjs` on the commands of the sessions that built the kit: stopped although harmless | fewer | more, or one dangerous command more passes |
| 4 Nothing broke | the test files of the tag, unchanged, against the new version | all pass | one fails, unless the change was meant and the owner agreed |
| 5 The run | from its records: tasks kept, given up, tries, questions to the owner, minutes, tokens | reported, not judged: there is no other run to compare with | |

A row that does not move is "the same". Passing tests are row 4 only, and no improvement.
