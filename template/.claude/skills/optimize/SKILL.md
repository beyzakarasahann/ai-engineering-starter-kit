---
name: optimize
description: Improves something in measured rounds until criteria fixed beforehand are met or it stops paying off - speed, size, cost, accuracy of a prompt or parser, a score. Use when "better" can be measured by a command. Not for a change that is simply right or wrong, and not without a measurement.
argument-hint: "[what to improve, and what must not get worse]"
---
Improve: $ARGUMENTS

1. **Criteria first.** `--check` commands protect what must stay true; `--score` prints the number to improve. If there is no such command, write it first and commit it apart from the improvement. Measure a noisy score several times inside the command and print the median.
2. `node .ai-kit/loop.mjs start "<goal>" --check "<command>" --score "<command>" --better lower|higher --target <number>`. This also measures the state before any change.
3. One round is one idea: say what limits the result now and why, with evidence such as a profile or the failing cases. Change only that. Then `node .ai-kit/loop.mjs round "<idea>"`.
4. Read the verdict. `CONTINUE`: take the reason into the next idea. A worse round is taken back before the next one. `STOP`: stop. Two rounds without an improvement mean the idea of the cause is wrong, not that a third try is due.
5. The measurement is not changed during the loop. If it turns out to measure the wrong thing, `end`, fix it, and start again.
6. `end`, then report the numbers of the first and the best round, what was tried and did not help, and what the measurement does not cover.
