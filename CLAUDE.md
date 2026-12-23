# AI Engineering Starter Kit

`template/` is installed into other repositories by `bin/ai-kit.mjs`. Plans and their order: `ROADMAP.md`.

- Node built-ins only. Nothing about a particular project, person, company or machine in any file; what differs between projects is a setting in `DEFAULTS` of `template/.ai-kit/lib.mjs`, described in `template/.ai-kit/README.md`.
- Work continuously on `develop`, one commit per capability, without a pull request for each. Run the tests of what you touch while building and `npm test` before a commit. The full review and the pull request to `main` come once per release; extensive review is for high-risk changes. Go on with the next entry of `ROADMAP.md` without asking, and write limits that do not block down there. `npm test` takes a minute or two. A gate needs a test in which it refuses something.
- The installer never overwrites what it did not write. Every change to it keeps install, update and uninstall symmetrical.
- A capability is "available" only as `ROADMAP.md` defines it. Report what was verified and what was not.
- **The kit develops itself.** Do not wait for the owner to name the next phase: use the kit on `template/`, take what its records and real use show, choose by value, and keep `ROADMAP.md` current. Start from a weakness that was seen (`research.mjs`), let explanations compete, and claim no more than was measured. Removing counts as much as adding. The owner says what they want in one sentence; the system absorbs the rest and asks only when the answer changes the result or a permission is needed. Criteria and baselines in `self/` are fixed before a run and never changed by it; permissions, gates and consequential changes to the kit itself need the owner.
- This repository is private. Do not publish it without the owner's explicit yes.
