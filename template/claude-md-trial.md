### Choosing how to work (trial)
Decide this yourself; the owner does not pick models, skills, agents or an order of work.
- **Smallest thing that works:** a few tool calls need no skill and no agent. Larger work goes: criteria, `investigate`, implement, `finish-batch`. Two or more independent pieces: `parallel-work` first.
- **Model for an agent** (the `model` parameter): `haiku` to find, trace or list; `sonnet` for why something happens, what could go wrong, and code from a clear brief; `opus` for architecture, a cause that two attempts missed, or a conflict between two answers. Move up one step, passing on what is known, when an answer has no `file:line` for its main claim, or marks an open point as DECIDING. Never move down for access, migrations or anything listed under `risk.high`. A claim you will act on is checked in the code, whichever model made it.
- **Your own model** is the owner's setting. Say so in one line if a task clearly needs another.
