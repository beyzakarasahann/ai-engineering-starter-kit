# AI Engineering Starter Kit

**Stop prompting. Start improving.** An addition to [Claude Code](https://claude.com/claude-code) that looks for what is worth doing in your project, builds it within limits you set, checks it, and asks weeks later whether it was worth it.

```
/improve 3h
```

![The page of discoveries: what is worth improving and why, for an invented shop](docs/images/discoveries.jpg)

- **It looks by itself.** You say how long, and what matters if you like. Every idea has to quote the place in your project it rests on, or it is refused.
- **It does not rely on good intentions.** Scripts stop dangerous commands, hold back work nobody checked, and end a session at its limits. A session never pushes, merges or publishes.
- **It asks whether it was worth it.** Finished is not success. What was seen in use moves what it proposes next.

<details><summary>What it says of an improvement nobody used (invented example)</summary>

![A finished improvement with what was expected, what happened afterwards, and what the next choice takes from it](docs/images/outcome.jpg)
</details>

Plain files, Node built-ins only: no dependency, no account, no service. What it learns stays in `.git` on your computer.

## Quick start
You need Node.js 20, git, and a project in git with nothing uncommitted. In the project:

```bash
npx --yes "git+https://github.com/<owner>/ai-engineering-starter-kit.git" install . --with intelligence
```

Then run `node .ai-kit/verify.mjs` to see that it found your tests, commit, start a **new** Claude Code session, and type `/improve 1h`. The first time it asks one thing: may it build, or only suggest?

`--dry-run` shows what would be written. What you have is kept: your `CLAUDE.md` and settings get an addition, and any other file in the way stops the installation before anything is written. `uninstall` takes it out again. [Step by step](docs/guide.md#installing-step-by-step) · [Updating](docs/guide.md#updating) · [Removing it](docs/guide.md#removing-it)

## What you say
Say what you want in your own words. These are worth knowing:

| You want | Say |
|---|---|
| it to improve the project by itself | `/improve 3h`, or `/improve the checkout, 2h` |
| to see what it found, did and learned | `/dashboard`, in English or Turkish |
| ideas only | "what should we improve?" |
| to end a piece of work properly | "finish the batch": checks, documents, an independent review, a pull request |
| to stop repeating yourself | "what do I keep repeating?" |

The rest it chooses itself. [All of it](docs/guide.md#daily-use)

## A real example
This kit was let loose on its own code, with what counts as better [written down before](self/pilot-1.md). It worked 8 minutes, kept two changes and asked nothing.

Then somebody who did not know which version was which compared the results: **nothing was better.** The list it had improved still named no work worth an hour. So the two kinds of findings it had polished were thrown out, and a gap it had come upon was closed: until then it never asked whether an improvement had been worth it. [The whole result](self/pilot-1-result.md)

## With and without it
One small comparison so far: the same model and the same words, "Improve this project", on a small order program with nine faults, twice without the kit and twice with it.

| | Without | With |
|---|---|---|
| Faults repaired, of nine | 9 and 9 | 9 and 9 |
| Tokens | 62,900 and 61,500 | 64,500 and 66,500 |
| Minutes | 1.1 and 1.2 | 2.8 and 2.0 |

**No difference shown, and the kit was slower.** For a project that fits into one look, a good model needs no help. Whether the kit pays off in larger projects, over many sessions, is open. The project, the hidden checks and the criteria are in [self/compare-1](self/compare-1/README.md), so that you can repeat it; [the result](self/compare-1/result.md) names what was unfair.

## Limits
- Version 0.4.0. The guards, checks and reviews are the most used part. Everything around `/improve` is **experimental**: tested, tried on small projects, not yet used for weeks in a real product.
- That it finds better work than you would, or saves you words, is **not shown**. [What is shown, and what is only built](docs/compared.md#what-is-shown-and-what-is-only-built)
- Developed on macOS, the tests also run on Linux. Windows is not tested. Claude Code only.
- It costs reading in every session, and more for every look at a project. [What it costs](docs/guide.md#what-it-costs)
- **No licence yet** (`UNLICENSED`). You can read it; further use needs the owner's agreement.

More: [known limits](ROADMAP.md#known-limits-of-this-release) · [how it differs from similar tools](docs/compared.md) · [the guide](docs/guide.md) · [changes](CHANGELOG.md) · [contributing](CONTRIBUTING.md)

## Developing the kit
`template/` is what gets installed; `bin/ai-kit.mjs` installs it. `npm test` installs the kit into throwaway repositories and makes the gates refuse what they exist to refuse. For a release, raise `version` in `package.json` and add a section to `CHANGELOG.md`: that is what a project sees when it updates.
