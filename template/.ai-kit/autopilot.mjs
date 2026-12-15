#!/usr/bin/env node
// The development cycle: choose a task, hand it out, judge the result, keep it or take it back, and go on
// with what that taught, inside limits the owner set ("autonomy" in .ai-kit/config.json) and confirmed once.
// It never pushes, merges or publishes. Everything is written down after every step, so that a new session
// or a compaction goes on where the last one stopped.
//   node .ai-kit/autopilot.mjs start [--mode discovery|assisted|autonomous] [--goal "..."] [--tasks 3]
//                                    [--minutes 60] [--lines 200] [--risk low] [--scope "src/**"] [--kinds bug,performance]
//   node .ai-kit/autopilot.mjs next          the task (again, when one is open), DISCOVER, or STOP with the report
//   node .ai-kit/autopilot.mjs done <id> --did "approach" [--met "2: what you saw"] [--unchecked "3: why"]
//                                          judges the committed work; commits end with the line "Task: <id>"
//   node .ai-kit/autopilot.mjs block <id> --why "..."   cannot be done now     skip <id> --why "..."   is not true
//                                          both take back what was done; --foreign a,b: files somebody else changed
//   node .ai-kit/autopilot.mjs status | report          halt: the owner's brake, from any terminal
import { execFileSync, spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DEPENDENCIES, ROOT, config, git, isMain, isTest, needsAudit, readState, snapshot } from './lib.mjs'
import { backlog } from './backlog.mjs'
import { decide, look, prompt, sideOf, specification, survey } from './discover.mjs'
import { run as integrity } from './integrity.mjs'
import { LEVEL, barred, describe, limitsOf } from './limits.mjs'
import { keepState } from './loop.mjs'
import { signature } from './learn.mjs'
import { wordsOf } from './memory.mjs'
import { condense } from './run.mjs'
import { cli, currentBranch, load, log, options, readLog, runCheck, save, slug } from './state.mjs'
import { judgeCommand } from './hooks/guard.mjs'

const finished = (run, ...states) => run.tasks.filter((t) => states.includes(t.state))
const minutesOf = (run, now = Date.now()) => Math.round((now - Date.parse(run.started)) / 60_000)
const linesOf = (run) => finished(run, 'done').reduce((n, t) => n + t.lines, 0)
/** Writes the state. A halt that came from another terminal meanwhile is not lost. */
const keep = (run) => { if (load('autopilot')?.halted) run.halted = true; save('autopilot', run) }

/** Why no further task is handed out, or null. Everything it looks at is measured or counted, not reported. */
export function brake(run, now = Date.now()) {
  const l = run.limits
  const last = run.tasks.slice(-l.maxFailures)
  if (run.halted) return 'the owner halted it'
  if (minutesOf(run, now) >= l.maxMinutes) return `the limit of ${l.maxMinutes} minutes is reached`
  if (finished(run, 'done').length >= l.maxTasks) return `the limit of ${l.maxTasks} tasks is reached`
  if (run.tasks.length >= l.maxTasks * 3) return `${run.tasks.length} tasks were tried`
  if (linesOf(run) >= l.maxLines) return `${linesOf(run)} lines changed, the limit is ${l.maxLines}: this is enough for one review`
  if (last.length === l.maxFailures && last.every((t) => t.state !== 'done')) return `${l.maxFailures} tasks in a row failed: the list or the limits need the owner`
  return null
}
/** Why this entry is not for this run, or null. */
export function ineligible(x, run, c = config()) {
  const l = run.limits
  if (run.tasks.some((t) => t.id === x.id)) return 'was already worked on in this run'
  if (x.state === 'blocked') return `is blocked: ${x.because ?? 'no reason given'}`
  const yes = run.accepted.includes(x.id)
  if (l.mode === 'discovery') return 'the mode is discovery'
  if (l.mode === 'assisted' && !yes) return 'waits for the owner: discover.mjs accept'
  // What the owner accepted by name needs no second permission for its kind and size, only for closed places.
  if (!yes) {
    if (!l.kinds.includes('*') && !l.kinds.includes(x.kind)) return `"${x.kind}" is not among the permitted kinds`
    if (LEVEL[x.risk] > LEVEL[l.maxRisk]) return `${x.risk} risk`
    if ((x.idea?.effort ?? 0) > l.maxEffort) return `effort ${x.idea.effort}: a decision this large is the owner's`
    if (x.score < l.minScore) return `worth ${x.score}, below ${l.minScore}`
  }
  for (const f of x.files) { const why = barred(f.replace(/^new:/, ''), l, c); if (why) return `${f.replace(/^new:/, '')}: ${why}` }
  for (const k of x.idea?.criteria ?? []) if (k.check && judgeCommand(k.check, { settings: c })) return `its check cannot run unattended: ${k.check}`
  return null
}
/**
 * The next entry, judged by what this run has seen: not everything from one side, less where something just
 * failed, more for what the owner named as the goal. What simplifies a place goes before what builds on it.
 */
export function pick(list, run, c = config()) {
  const open = list.filter((x) => !ineligible(x, run, c))
  const goal = wordsOf(run.goal ?? '')
  const weight = (x) => x.score * 0.8 ** finished(run, 'done').filter((t) => t.side === sideOf(x.kind)).length
    * (finished(run, 'blocked', 'rejected').some((t) => t.files.some((f) => x.files.includes(f))) ? 0.5 : 1)
    * ([...wordsOf(`${x.title} ${x.idea?.problem ?? ''} ${x.files.join(' ')}`)].some((w) => goal.has(w)) ? 1.4 : 1)
    * (run.accepted.includes(x.id) ? 1000 : 1)
  const best = open.sort((a, b) => weight(b) - weight(a))[0] ?? null
  return (best?.first && open.find((x) => x.id === best.first)) || best
}

const dirty = () => { const out = []; const f = git(['status', '--porcelain', '-z', '-uall']).split('\0'); for (let i = 0; i < f.length; i++) if (f[i]) { out.push({ code: f[i].slice(0, 2), path: f[i].slice(3) }); if (/R|C/.test(f[i].slice(0, 2))) out.push({ code: ' D', path: f[++i] }) } return out }
/** The commits that say they belong to this task, newest first. Others are somebody else's and stay. */
const commitsOf = (t) => git(['log', '--format=%H', '-E', `--grep=^Task: ${t.id}$`, `${t.from}..HEAD`]).split('\n').filter(Boolean)
function changesOf(t) {
  const commits = commitsOf(t)
  const files = [...new Set(commits.flatMap((sha) => git(['show', '--format=', '--name-only', '--no-renames', '-z', sha]).split('\0').filter(Boolean)))]
  const lines = files.length ? git(['diff', '--no-renames', '--numstat', t.from, 'HEAD', '--', ...files]).split('\n').filter(Boolean).reduce((n, row) => { const [a, b, path] = row.split('\t'); return n + (DEPENDENCIES.test(path) || isTest(path) ? 0 : (Number(a) || 0) + (Number(b) || 0)) }, 0) : 0
  return { commits, files, lines }
}
function dependenciesChanged(t, files) {
  const named = (ref, path) => { try { const p = JSON.parse(git(['show', `${ref}:${path}`], { allowFail: true }) || '{}'); return JSON.stringify([p.dependencies, p.devDependencies, p.peerDependencies, p.optionalDependencies]) } catch { return '' } }
  return files.filter((f) => DEPENDENCIES.test(f) && (!/(^|\/)package\.json$/.test(f) || named(t.from, f) !== named('HEAD', f)))
}
/** The project's own checks for the present content. Only a full pass counts; "partial" means nothing proves the change. */
function verify() {
  const before = snapshot()
  if (before.id && readState(`verify-${before.id}`)?.result === 'passed') return { ok: true, text: 'verified already', id: before.id }
  const r = spawnSync('node', ['.ai-kit/verify.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`
  return { ok: r.status === 0 && (!before.id || readState(`verify-${before.id}`)?.result === 'passed'), text: condense(output, false).text, id: before.id }
}
/**
 * Removes the work of one task and nothing else: its commits by a commit that reverses them, and its
 * uncommitted files after a copy of them was kept. @returns what is in the way, or null.
 */
function takeBack(run, t) {
  const open = dirty().filter((f) => !run.foreign.includes(f.path))
  const expected = new Set(t.files.map((f) => f.replace(/^new:/, '')))
  const unknown = open.filter((f) => !expected.has(f.path))
  if (unknown.length) return { again: true, why: `not committed, and not named by the task: ${unknown.map((f) => f.path).join(', ')}. Yours: commit them with "Task: ${t.id}", so that they can be taken back. Somebody else's: --foreign "${unknown.map((f) => f.path).join(',')}".` }
  if (open.length) {
    t.kept = keepState(`refs/ai-kit/tried/${t.id}`)
    for (const f of open) {
      if (!git(['ls-tree', 'HEAD', '--', f.path]).trim()) { git(['rm', '-q', '--cached', '--ignore-unmatch', '--', f.path]); rmSync(join(ROOT, f.path), { force: true }) } else git(['restore', '--source=HEAD', '--staged', '--worktree', '--', f.path])
    }
  }
  const commits = commitsOf(t)
  if (commits.length) try { execFileSync('git', ['revert', '--no-edit', ...commits], { cwd: ROOT, stdio: 'pipe' }) } catch (error) {
    git(['revert', '--abort'], { allowFail: true })
    return { again: false, why: `the commits of ${t.id} could not be taken back (${commits.map((s) => s.slice(0, 8)).join(', ')}): ${String(error.stderr || error.message).trim().split('\n')[0]}` }
  }
  t.reverted = commits
  return null
}

const numbered = (list) => new Map(list.map((text) => { const m = /^\s*(\d+)\s*[:.]\s*(\S[\s\S]*)$/.exec(text); if (!m) throw new Error(`"${text}": write the number of the criterion, a colon and what you saw`); return [Number(m[1]), m[2]] }))
/**
 * Judges the work of one task. `todo`: something has to be said or committed first, which is no failed
 * attempt. `failures`: what is wrong with the work.
 */
function evaluate(run, t, o) {
  const todo = []
  const failures = []
  const open = dirty().filter((f) => !run.foreign.includes(f.path)).map((f) => f.path)
  if (open.length) todo.push(`commit the rest (${open.slice(0, 8).join(', ')}), or name what somebody else changed: --foreign`)
  const { commits, files, lines } = changesOf(t)
  if (!commits.length) todo.push(`no commit since the task began ends with the line "Task: ${t.id}". If nothing had to be changed, "skip" it with the reason`)
  if (!o.did) todo.push('--did: the approach in one sentence, so that the next attempt or task can learn from it')
  const met = numbered(o.met)
  const unchecked = numbered(o.unchecked)
  for (const n of [...met.keys(), ...unchecked.keys()]) if (!t.criteria[n - 1]) todo.push(`there is no criterion ${n}`)
  // A command that passed before the work began says nothing about the work.
  t.criteria.forEach((k, i) => { if ((!k.check || k.before === 'passed') && !met.has(i + 1) && !unchecked.has(i + 1)) todo.push(`criterion ${i + 1} "${k.text}"${k.before === 'passed' ? ' (its check passed before you began, so it proves nothing alone)' : ''}: --met "${i + 1}: what you saw", or --unchecked "${i + 1}: why"`) })
  if (todo.length) return { todo, failures, files, lines }
  const closed = files.map((f) => [f, barred(f, run.limits)]).filter(([, why]) => why)
  if (closed.length) failures.push(`changes what it must not: ${closed.map(([f, why]) => `${f} (${why})`).join('; ')}`)
  const packages = dependenciesChanged(t, files)
  if (packages.length) failures.push(`changes dependencies: ${packages.join(', ')}`)
  if (linesOf(run) + lines > run.limits.maxLines) failures.push(`${lines} changed lines; ${run.limits.maxLines - linesOf(run)} were left`)
  const gate = integrity({ base: t.from })
  failures.push(...gate.blockers, ...gate.weakened.map((w) => `weakens a check: ${w}`))
  const criteria = t.criteria.map((k, i) => {
    const said = met.get(i + 1)
    if (k.check && !failures.length) {
      const r = runCheck(k.check)
      if (!r.ok) { failures.push(`criterion ${i + 1} "${k.text}": ${k.check} fails\n${condense(r.output, false).text}`); return { ...k, result: 'failed' } }
      if (k.before !== 'passed') return { ...k, result: 'proved', how: k.check }
    }
    return said ? { ...k, result: 'seen by the agent', how: said } : { ...k, result: 'not checked', how: unchecked.get(i + 1) ?? '' }
  })
  let checked = null
  if (!failures.length) { checked = verify(); if (!checked.ok) failures.push(`verify does not pass:\n${checked.text}`) }
  const planned = t.files.map((f) => f.replace(/^new:/, ''))
  const unexpected = files.filter((f) => !planned.some((p) => f === p || f.startsWith(`${p.replace(/\/$/, '')}/`)) && !isTest(f) && !/\.md$/.test(f))
  return { todo, failures, files, lines, criteria, unexpected, commits }
}

function close(run, t, state, why) {
  t.state = state
  t.why = why
  t.ended = new Date().toISOString()
  run.open = null
  // A plan or loop made for this task would be in the way of the next one; an older one is the owner's.
  for (const name of [`plans/${slug(run.branch)}`, `loops/${slug(run.branch)}`]) { const x = load(name); if (x && (x.started ?? x.rounds?.[0]?.at) > t.started) save(name, null) }
  decide(t.id, { done: 'done', rejected: 'dismissed', blocked: 'blocked' }[state], why, [t], state === 'done' ? 'run' : undefined)
  // For this backlog, for the next attempt, and for a later phase that learns from all of them.
  log('attempts', { id: t.id, title: t.title, kind: t.kind, files: t.files, state, why, tries: t.attempts.map(({ did, failed }) => ({ did, failed })) })
}
const row = (t) => `${t.state.padEnd(8)} ${t.id} ${t.title}${t.why ? ` - ${t.why}` : ''}`
/** Closes the run. @returns the report, which is also kept. */
function finish(run, stop, code = 1) {
  const s = survey({ until: run.from })
  const l = run.limits
  const open = run.tasks.find((t) => t.id === run.open)
  const unproved = finished(run, 'done').flatMap((t) => t.criteria.filter((k) => k.result !== 'proved').map((k) => `${t.id} "${k.text}": ${k.result}${k.how ? `, ${k.how}` : ''}`))
  const rest = s.list.filter((x) => !run.tasks.some((t) => t.id === x.id) && x.state !== 'blocked')
  const next = rest[0]
  const within = rest.find((x) => !ineligible(x, run))
  const now = snapshot()
  const part = (name, list) => (list.length ? `${name}:\n${list.map((x) => `- ${x}`).join('\n')}` : '')
  const text = [
    `STOP: ${stop}`,
    `${l.mode} on ${run.branch}${run.goal ? `, goal: ${run.goal}` : ''}. Used: ${minutesOf(run)} of ${l.maxMinutes} minutes, ${finished(run, 'done').length} of ${l.maxTasks} tasks, ${linesOf(run)} of ${l.maxLines} lines (tests not counted).`,
    part('Tasks', run.tasks.map(row)),
    part('Failed approaches', run.tasks.flatMap((t) => t.attempts.filter((a) => a.failed).map((a) => `${t.id}: ${a.did} -> ${a.failed}`))),
    part('Accepted without a command that proves it', unproved),
    part('Changed beyond the places the task named', finished(run, 'done').flatMap((t) => (t.unexpected ?? []).map((f) => `${t.id}: ${f}`))),
    open ? `Left open, with its changes: ${open.id} ${open.title}` : '',
    l.mode === 'discovery' ? part('Best entries', rest.slice(0, 5).map((x) => `${x.id} ${x.title} (${x.score}, ${x.risk} risk)`)) : '',
    next ? `Recommended next: ${next.id} ${next.title}${ineligible(next, run) ? ` - for you to decide, because for a run it ${/^(is|was|waits)/.test(ineligible(next, run)) ? '' : 'is out of bounds: '}${ineligible(next, run)}${within ? `. Within the same limits: ${within.id} ${within.title}` : ''}` : ''}` : 'Recommended next: look again when something has changed',
    l.mode === 'discovery' ? '' : `Checks on the present content: ${!now.id ? 'nothing to check' : readState(`verify-${now.id}`)?.result ?? 'NOT RUN'}${needsAudit(now.risk) ? `; the branch is ${now.risk.level} risk and needs the auditor before a merge` : ''}`,
    git(['log', '--oneline', `${run.from}..HEAD`]).trim(),
    'Nothing was pushed, merged or published; that is the owner\'s decision.',
  ].filter(Boolean).join('\n')
  save('autopilot-last', { ...run, stop, ended: new Date().toISOString(), recommended: next?.id ?? null, report: text })
  log('autopilot', { mode: l.mode, stop, minutes: minutesOf(run), lines: linesOf(run), done: finished(run, 'done').length, blocked: finished(run, 'blocked').length, rejected: finished(run, 'rejected').length })
  save('autopilot', null)
  return { text, code }
}

/** One sentence on how to go about it; the task itself says the rest. */
function strategy(x, s) {
  if (x.kind === 'performance') return 'measured rounds: `node .ai-kit/loop.mjs start`, so that only a measured gain is kept'
  if ((x.idea?.effort ?? 0) >= 3 || s.requirements.length > 4) return 'a plan first: `node .ai-kit/plan.mjs set`, then step by step'
  if (['bug', 'repeated failure', 'repaired again and again'].includes(x.kind)) return 'the failing test first, then the cause. More than one plausible cause: the `hard-question` skill'
  return 'directly, as one small change'
}
function handOut(run, t, x, s) {
  const spec = specification(x, { ...s, run: true })
  const l = run.limits
  const tried = readLog('attempts').filter((a) => a.state !== 'done' && (a.id === t.id || a.files?.some((f) => t.files.includes(f)))).slice(-4)
  return [
    `# Run on ${run.branch}: task ${run.tasks.length}, ${l.maxTasks - finished(run, 'done').length} of ${l.maxTasks} left, ${Math.max(0, l.maxMinutes - minutesOf(run))} minutes, ${l.maxLines - linesOf(run)} lines`,
    run.goal ? `Goal of the run: ${run.goal}` : '',
    run.tasks.length > 1 ? `So far:\n${run.tasks.slice(0, -1).map((y) => `- ${row(y)}${y.attempts.at(-1)?.did ? ` (${y.attempts.at(-1).did})` : ''}`).join('\n')}` : '',
    tried.length ? `Tried here before and failed, so take another way:\n${tried.flatMap((a) => (a.tries?.length ? a.tries.map((y) => `- ${a.title}: ${y.did} -> ${y.failed}`) : [`- ${a.title}: ${a.why}`])).join('\n')}` : '',
    t.attempts.length ? `This task, earlier attempts:\n${t.attempts.map((a) => `- ${a.did} -> ${a.failed}`).join('\n')}` : '',
    commitsOf(t).length ? `Already committed for it: ${commitsOf(t).map((c) => c.slice(0, 8)).join(', ')}` : '',
    `Strategy: ${strategy(x, spec)}.`,
    prompt(x, { ...s, run: true }),
    `# To finish\nCommit the work with the last line "Task: ${t.id}", then:\n\`node .ai-kit/autopilot.mjs done ${t.id} --did "<the approach in one sentence>"${t.criteria.map((k, i) => (!k.check || k.before === 'passed' ? ` --met "${i + 1}: <what you saw>"` : '')).join('')}\`\nIt runs the checks and prints the next task. Cannot be done within the limits: \`block ${t.id} --why\`. That is no failure; a forced change is.`,
  ].filter(Boolean).join('\n\n')
}
/** The step after every step: hand out a task, ask for a look at the project, or stop. */
function advance(run) {
  const stop = brake(run)
  if (stop) return finish(run, stop, run.halted ? 1 : 0)
  if (run.limits.mode !== 'discovery') {
    // What fails now was broken before the next task; blaming the task for it would be wrong.
    const now = verify()
    if (!now.ok) return finish(run, `the present state does not pass verify, before any new task:\n${now.text}`)
  }
  const s = survey({ until: run.from })
  const x = pick(s.list, run, s.c)
  if (x) {
    const t = { id: x.id, title: x.title, kind: x.kind, side: sideOf(x.kind), files: x.files, risk: x.risk, score: x.score, state: 'open', from: git(['rev-parse', 'HEAD']).trim(), started: new Date().toISOString(), attempts: [], criteria: specification(x, s).acceptance.map((k) => ({ ...k, ...(k.check ? { before: runCheck(k.check).ok ? 'passed' : 'failed' } : {}) })) }
    run.tasks.push(t)
    run.open = t.id
    run.idle = 0
    keep(run)
    return { text: handOut(run, t, x, s) }
  }
  const { ideas, looked } = backlog()
  const seen = JSON.stringify([Object.keys(ideas).length, looked])
  // Nothing was handed in, not even an empty list: a new session or a compaction came in between. The same look again.
  const again = run.idle > 0 && seen === run.seen
  if (again && run.asked >= 3) return finish(run, 'the look was asked for three times and nothing was handed in', 0)
  if (!again && run.idle >= run.limits.maxLooks) return finish(run, run.limits.mode === 'discovery' ? 'the look is complete' : 'no meaningful improvement is left that this run may do', 0)
  if (run.limits.mode === 'assisted') return finish(run, 'no accepted entry is left', 0)
  run.asked = again ? run.asked + 1 : 1
  if (!again) run.idle++
  run.seen = seen
  keep(run)
  return { text: `DISCOVER: ${again ? 'nothing was handed in for this look yet, so here it is again' : run.idle > 1 ? 'the last look brought nothing this run may do. Look from other sides' : 'the list has nothing for this run'}${run.goal ? `, with this goal in mind: ${run.goal}` : ''}. ${describe(run.limits)}. Bring also what is worth doing and lies outside of it: that is for the owner. Do the look, hand in the result, also an empty one, then: node .ai-kit/autopilot.mjs next\n\n${look(s)}` }
}

export const status = (run) => [
  `${describe(run.limits)}`, run.goal ? `goal: ${run.goal}` : '',
  `on ${run.branch}, ${minutesOf(run)} of ${run.limits.maxMinutes} minutes, ${linesOf(run)} of ${run.limits.maxLines} lines${run.halted ? ', HALTED by the owner' : ''}`,
  ...run.tasks.map(row),
  run.halted ? 'go on with: node .ai-kit/autopilot.mjs report' : `go on with: node .ai-kit/autopilot.mjs next${run.open ? ` (prints the open task ${run.open} again)` : ''}`,
].filter(Boolean).join('\n')

export function main(argv) {
  const [command, ...rest] = argv
  const o = options(rest, { many: ['met', 'unchecked'] })
  const id = o._[0]
  const run = load('autopilot')
  if (command === 'halt') { if (run) save('autopilot', { ...run, halted: true }); return run ? 'halted: no edit and no further task. "report" ends the run' : 'nothing is running' }
  if (command === 'start') {
    if (run) throw new Error(`a run is open on ${run.branch}: "next" goes on with it, "report" ends it`)
    const { met, unchecked, ...given } = o
    const limits = limitsOf(config().autonomy, given)
    const branch = currentBranch()
    if (limits.mode !== 'discovery') {
      if (config().guard.mainBranches.includes(branch) || branch === 'detached') throw new Error('not on a main branch: create one for this run')
      if (dirty().length) throw new Error('commit or put away the present changes first, so that the run can be told apart')
    }
    const { decisions } = backlog()
    // Accepted during the run does not count: the yes has to come before it.
    const next = { version: 1, branch, from: git(['rev-parse', 'HEAD']).trim(), started: new Date().toISOString(), goal: o.goal ?? null, limits, accepted: Object.keys(decisions).filter((k) => decisions[k].state === 'accepted'), tasks: [], open: null, idle: 0, foreign: [], halted: false }
    save('autopilot', next)
    const first = advance(next)
    return { ...first, text: `started. ${describe(limits)}\n\n${first.text}` }
  }
  if (!run) {
    const last = load('autopilot-last')
    if (['status', 'report'].includes(command) && last) return `no run is open. The last one ended ${new Date(last.ended).toLocaleString('sv')}:\n${last.report}`
    throw new Error('no run is open')
  }
  if (command === 'status') return status(run)
  if (command === 'report') return finish(run, run.halted ? 'the owner halted it' : 'ended by "report"', 0)
  if (run.limits.mode !== 'discovery' && run.branch !== currentBranch()) throw new Error(`the run belongs to ${run.branch}`)
  if (o.foreign) { run.foreign = [...new Set([...run.foreign, ...o.foreign.split(',').map((f) => f.trim())])]; keep(run) }
  const t = run.tasks.find((x) => x.id === run.open)
  if (command === 'next') {
    if (!t) return advance(run)
    if (run.halted) return finish(run, 'the owner halted it')
    const s = survey({ until: run.from })
    // The entry may look outdated once half of the work is there; the task stays what it was.
    const x = s.list.find((y) => y.id === t.id) ?? s.outdated.find((y) => y.id === t.id)
    if (x) return handOut(run, t, { risk: t.risk, score: t.score, ...x }, s)
    return `Task ${t.id} is open: ${t.title}. What was found is gone, so the work seems to be there.\n${t.criteria.map((k, i) => `${i + 1}. ${k.text}`).join('\n')}\nFinish it with "done ${t.id}".`
  }
  if (!['done', 'skip', 'block'].includes(command)) throw new Error('commands: start, next, done, skip, block, status, report, halt')
  if (!t || id !== t.id) throw new Error(`the open task is ${run.open ?? 'none: "next"'}`)
  const after = (said) => { keep(run); const n = advance(run); return { ...n, text: `${said}\n\n${n.text}` } }
  const giveUp = (state, why) => {
    const obstacle = takeBack(run, t)
    if (obstacle?.again) { keep(run); return { text: `not yet: ${obstacle.why}`, code: 1 } }
    close(run, t, state, obstacle ? `${why} (${obstacle.why})` : why)
    if (obstacle) { keep(run); return finish(run, obstacle.why) }
    return after(`${state}: ${t.title}${t.reverted.length ? `; ${t.reverted.length} commit(s) taken back` : ''}${t.kept ? `; uncommitted work kept as ${t.kept.slice(0, 12)}` : ''}`)
  }
  if (command !== 'done') {
    if (!o.why) throw new Error('--why: the next task and the next survey learn from it')
    return giveUp(command === 'skip' ? 'rejected' : 'blocked', o.why)
  }
  const r = evaluate(run, t, o)
  if (r.todo.length) { keep(run); return { text: `not judged yet:\n${r.todo.map((x) => `- ${x}`).join('\n')}`, code: 1 } }
  if (!r.failures.length) {
    t.attempts.push({ at: new Date().toISOString(), did: o.did })
    Object.assign(t, { lines: r.lines, criteria: r.criteria, unexpected: r.unexpected, commits: r.commits })
    close(run, t, 'done')
    return after(`KEPT: ${t.title}. ${r.criteria.map((k, i) => `${i + 1}: ${k.result}`).join(', ')}; verify passed${r.unexpected.length ? `; also changed ${r.unexpected.join(', ')}` : ''}`)
  }
  const failed = signature('judged', r.failures[0]).replace(/^judged: /, '')
  t.attempts.push({ at: new Date().toISOString(), did: o.did, failed })
  const left = run.limits.maxAttempts - t.attempts.length
  const text = `NOT ACCEPTED:\n${r.failures.map((f) => `- ${f}`).join('\n')}`
  if (left > 0 && minutesOf(run) < run.limits.maxMinutes && !run.halted) { keep(run); return { text: `${text}\n\nREVISE: ${left} attempt(s) left. Find out why this approach failed before you change it, do not touch the check, commit, and "done" again. If the approach cannot work: "block".`, code: 1 } }
  const ended = giveUp('blocked', `${t.attempts.length} attempt(s) failed, last: ${failed}`)
  return { ...ended, text: `${text}\n\n${ended.text}` }
}
if (isMain(import.meta.url)) cli(main)
