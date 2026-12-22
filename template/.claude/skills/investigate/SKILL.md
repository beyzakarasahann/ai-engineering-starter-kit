---
name: investigate
description: Answers one question about this codebase in a separate context and returns only the conclusion with file:line evidence. Use before opening source files yourself, for how something works across layers, why a failure happens, what a change or feature would touch, or what could go wrong. Not for finding one thing (node .ai-kit/where.mjs) and not for changing code.
argument-hint: "[one precise question, with what is already known]"
context: fork
agent: Explore
background: false
---
Answer this question about the repository you are in:

$ARGUMENTS

You see none of the earlier conversation. If the question cannot be answered without it, say what is missing instead of guessing.

1. Start with `node .ai-kit/where.mjs "<term>"`: it lists the definition, endpoint, screen text and document section for a term. With a file path as the term it prints an outline with line ranges. "Found out before" is an earlier answer whose sources are unchanged: use it instead of searching again, and look only at what it leaves open. Open only the lines it names, then follow the callers that matter.
2. The code decides when a document disagrees; say so.
3. Only these work here, and nothing else does: `node .ai-kit/where.mjs`, `git grep`, `git ls-files`, `git log`, `git show`, `git diff`, with common options spelled in full, each with `| head -50` or `| cut -c1-200`, and the Read tool for files. The guard refuses the rest, and secrets and private folders with it; do not look for a way around it.
4. Change nothing.

Return at most 40 lines:
- **Answer**: the conclusion first.
- **Evidence**: `file:line` and what it shows, only for claims the answer rests on.
- **Not checked**: what you did not open or could not confirm. Start with "DECIDING:" if the answer could change because of it.
