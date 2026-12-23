# How it differs

Four projects with a near aim, read on 23 December 2026 on their own pages: [Compound Engineering](https://github.com/EveryInc/compound-engineering-plugin), [Superpowers](https://github.com/obra/superpowers), [Ralph Loop](https://claude.com/plugins/ralph-loop), [Spec Kit](https://github.com/github/spec-kit). "Not said" means that the page does not say it; the tool may do it all the same. None of them was tried here, so nothing below says that one is better.

| | Compound Engineering | Superpowers | Ralph Loop | Spec Kit | This kit |
|---|---|---|---|---|---|
| Who names the work | you, by a request; it has skills for ideas and strategy | you, in a talk about the design | you, in one prompt | you, choosing a process | you, or the kit looks for it: an idea without a true quote from the project is refused |
| Works alone | yes, up to a pull request, with bounded repairs | yes, on an approved plan | yes, up to a number of rounds | not by default | yes, for a time, a number of tasks and lines, in places you allow; never a push |
| What a script enforces | not said; the skills are instructions | not said; the skills are instructions | the end of a session is held back | optional gates and workflows | dangerous commands, limits of a run, checks before "done", review tied to the exact content |
| Remembers | in files of the repository | not said | within a run | in files of the repository | in `.git`, on this computer, with a reason and a proof for each record |
| Asks weeks later whether it was worth it | not said | not said | not said | not said | yes, and the answer moves later proposals |
| Compared with plain use in public | not said | not said | not said | not said | no |
| Agents | 14 hosts | 15 and more | Claude Code | many | Claude Code only |
| Licence | MIT | MIT | not said on the page | MIT | none yet: [README](../README.md#limits) |

If you know what you want and like to work it out in a talk, Superpowers or Compound Engineering run in many more tools than this. If you have one prompt with a clear end, Ralph Loop is much smaller.

## What is shown, and what is only built

| Said of the kit | Shown by |
|---|---|
| Stops dangerous commands, holds back unchecked work | tests in which each gate refuses something; `node .ai-kit/kit.mjs` asks the real hooks |
| Works alone within its limits | one run of 30 minutes on its own code, two small ones on a trial project |
| Finds what is worth doing | **not shown**: in [pilot 1](../self/pilot-1-result.md) a reader found nothing worth an hour in its list. The list was changed since, and not judged again |
| Better results than Claude Code alone | **not shown**. One small comparison on an invented project: the same faults repaired with and without the kit, and about twice the time with it. It was too easy to say more and was removed. No comparison in real use exists |
| Learns from outcomes | that answers are asked for and move the order: tests. That choices get better: **not shown** |
| Less to say for the owner | **not shown**: it counts repeated instructions, and nobody has used it for weeks yet |
