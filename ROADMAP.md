# Roadmap

Goal: a system that finds what needs improvement, forms its own tasks, chooses a strategy, does the work, checks the result and learns from failures, with as little human help as is safe.

A capability moves to "Available" when it is in `template/`, has a test that fails without it, and was seen working in a real session. Nothing under "Planned" exists in this repository yet.

## Available
Extracted from a system in use and made configurable: independent auditor, documentation maintenance, progressive disclosure, context forking, path-scoped rules, just-in-time retrieval, dynamic context injection, deterministic hooks, session continuity, batch workflow (0.1); hooks that follow the work into a worktree, conflict check between worktrees, file outlines, updates between versions (0.2). [README.md](README.md) says where each one is.

The live sessions so far were in the source system. The kit's own version is covered by tests, and its installation, an update from 0.1 to 0.2 and its removal were tried on a small throwaway project. Its hooks, agent and skills have not run in a live session there yet; that is the first thing to do next.

Left out on purpose, because it depends on one project's frameworks: comparing API contracts with the documents, choosing browser tests from a page map, import rules between folders. An adapter per framework could bring these back.

## On trial
In `template/`, but not proven. The component `trial` is off unless asked for.

| Part | Known | Missing |
|---|---|---|
| Model choice, as instructions for agents | two questions, one run per model: the small model found things, the middle one explained causes | more questions; a blind comparison. Claude Code has no router, so nothing enforces it |
| `parallel-work` skill | one real session read it and rightly advised against parallel work | a real task that ran in parallel and was integrated |
| Instructions for the compaction summary | the hook prints them | their effect on a real compaction |
| `run.mjs`, the output filter (always installed) | on this kit's own tests (one run each) the printed text was a small part of the raw output and held the failure | whether sessions use it unasked, and the effect on a whole task |
| Wording that starts the `investigate` skill (always installed) | with the old wording a session did not use the skill | a session that uses it with the new wording |

Tried and rejected: a limit on command output (`bashOutputMaxChars`). It saved context, but in a live test the failure and the last line of a failed command were gone. Instead, `run.mjs` keeps all of it in a file and prints the failing part.

## Planned
The order is a proposal: measure first, then optimise, then give more freedom.

### 1. Measure
| Capability | First useful version | Done when |
|---|---|---|
| Evaluation Benchmarks | a few fixed tasks in throwaway repositories, with time, tokens and result | two versions of the kit can be compared by numbers |
| Skill Evals | per skill: does it load when it should, and is the result better than without it | a worse description fails the eval |

### 2. Spend less
| Capability | First useful version | Done when |
|---|---|---|
| Tool Output Filtering | `run.mjs` exists; still to do: measure whole tasks with and without it | fewer tokens at equal benchmark results |
| Context Compaction Optimization | the trial above, measured: decisions and open questions survive compaction | a resumed task repeats no finished step |
| Intelligent Model Routing | the trial above, measured: model and effort by kind of task, from measured results | cheaper at equal benchmark results |
| Skill Composition | skills that hand over to each other without loading twice | one multi-step workflow runs from parts |

### 3. Work in parallel and improve results
| Capability | First useful version | Done when |
|---|---|---|
| Git Worktree Isolation | the checks exist; still to do: independent tasks in their own checkout, then integrated | two tasks finish without touching each other's files |
| Evaluator-Optimizer Loops | build, judge against criteria, improve, with a fixed limit | better than one pass on the benchmark, at a known cost |
| Multi-Agent Reasoning | several independent views for hard decisions only | measurably better there, and never started for small work |

### 4. Learn
| Capability | First useful version | Done when |
|---|---|---|
| Persistent Agent Memory | verified lessons with source and date; old ones expire | a repeated mistake is avoided because of one |
| Continuous Codebase Hygiene | periodic report of dead code, stale documents, unused rules | findings lead to small verified changes |
| Self-Improving Workflows | a repeated failure becomes a check, proposed with evidence | a check added this way stops a real failure |

### 5. Act more independently
| Capability | First useful version | Done when |
|---|---|---|
| Autonomous Planning | goal to criteria, steps and risk | plans need fewer corrections over time |
| Proactive Opportunity Discovery | ranked list of improvements with evidence, changes nothing | the owner accepts most of the top entries |
| Controlled Autonomous Execution | low-risk items from that list, with budget, stop conditions and the existing gates | a run ends in a reviewed pull request or a clear stop |

## Rules for everything added
- It names the failure it prevents, its cost per use and how to remove it.
- It is measured before it is called an improvement.
- More freedom never removes a gate: access, secrets, deletion, publishing, spending and merging stay behind the guard or the owner.
- No paid service, dependency or background process without the owner's yes.
