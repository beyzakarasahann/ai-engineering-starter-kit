---
name: autopilot
description: Works through small low-risk improvements alone, within the limits the owner set, and ends with a report.
disable-model-invocation: true
---
`node .ai-kit/autopilot.mjs` hands out the tasks and holds the limits. Its STOP is final: do not change the configuration, the branch or the records to get around it.

1. On a new branch: `node .ai-kit/autopilot.mjs start`.
2. `next` prints one task. Check its evidence first. Wrong, or larger than it looked: `skip <id> --why "..."`. That costs nothing; a forced change does.
3. Do only this task. Run `node .ai-kit/verify.mjs`, commit, then `done <id>`.
4. Repeat until `STOP`.
5. `report`. Give it to the owner with what each task changed, what was skipped and why, and what is not verified. Do not push, merge, publish or install anything.
