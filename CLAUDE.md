# AI Engineering Starter Kit

`template/` is installed into other repositories by `bin/ai-kit.mjs`. Plans and their order: `ROADMAP.md`.

- Node built-ins only. Nothing about a particular project, person, company or machine in any file; what differs between projects is a setting in `DEFAULTS` of `template/.ai-kit/lib.mjs`, described in `template/.ai-kit/README.md`.
- Work in batches on a branch. `npm test` takes about half a minute; run it before a commit. A gate needs a test in which it refuses something.
- The installer never overwrites what it did not write. Every change to it keeps install, update and uninstall symmetrical.
- A capability is "available" only as `ROADMAP.md` defines it. Report what was verified and what was not.
- This repository is private. Do not publish it without the owner's explicit yes.
