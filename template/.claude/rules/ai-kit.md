---
paths:
  - ".ai-kit/**"
  - ".claude/**"
---
# Gates, hooks, skills and rules
- What exists, how to configure it and how to remove it: `.ai-kit/README.md`. Project settings go into `.ai-kit/config.json`; the other files there come from the starter kit and are replaced by an update.
- A gate that gets weaker needs its own commit with `Gate-change: <why>`, and the owner.
- Replay a new gate on merged history before adopting it. Test a hook as a process, with the input the app really sends; it counts as working only after one live run.
- What loads in every session is paid for in every session: prefer a scoped rule, a skill or a script to a line in `CLAUDE.md`. A rule needs `paths:` with patterns that match files.
