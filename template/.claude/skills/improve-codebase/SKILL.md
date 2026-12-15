---
name: improve-codebase
description: Finds what in this codebase is worth improving without being told what - dead and doubled code, untested hotspots, failures that repeat, outdated lessons - ranks it with evidence and prepares or does the chosen tasks. Use when asked what to improve, clean up or do next, or for a periodic check of code health. Not for a task that is already named.
allowed-tools: Bash(node .ai-kit/discover.mjs) Bash(true)
---
Ranked list now:

!`node .ai-kit/discover.mjs || true`

1. Scripts found this by comparing names and history; they do not understand it. Open the evidence of the top entries and throw out what is wrong: `node .ai-kit/discover.mjs dismiss <id> --why "..."`. Later rankings learn from it.
2. Look for what scripts cannot see. First compare what the documents promise with what the code does, unit by unit (time zones, rounding, limits, permissions): a wrong result that nothing reports is worth more than any cleanup. Then, in the hotspots: a concept with two names, a layer that only passes things on, an error that is swallowed, a feature half removed. Add those with the same standard of evidence.
3. Tell the owner the best three to five: what, why it matters here, effort, risk, and the proof in one line each. Recommend one. When the owner left the choice to you, do that one and name the others at the end. Do not pad the list; "nothing is worth it now" is a valid result.
4. For each one chosen: `accept <id>`, then `node .ai-kit/discover.mjs brief <id>` prints the whole task. Do it here, or hand it to a separate session. Larger ones go through `plan-work`.
5. `node .ai-kit/learn.mjs` shows failures that repeat. Find the shared cause before writing a lesson: a lesson that only describes the symptom helps nobody. `--effect` shows lessons that did not help; those become a check or go.
