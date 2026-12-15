#!/usr/bin/env node
// Hands out small, low-risk tasks from the discovery list one at a time, within a budget the owner set in
// .ai-kit/config.json ("autonomy"). It is off until "enabled" is true there. It never pushes or merges.
//   node .ai-kit/autopilot.mjs start        on a clean branch that is not a main branch
//   node .ai-kit/autopilot.mjs next         the next task, or STOP with the reason
//   node .ai-kit/autopilot.mjs done <id> | skip <id> --why "..."
//   node .ai-kit/autopilot.mjs halt         the owner's brake, from any terminal
//   node .ai-kit/autopilot.mjs report       what happened; also ends the run
import { config, git, isMain, readState, snapshot } from './lib.mjs'
import { decide, prompt, survey } from './discover.mjs'
import { cli, currentBranch, load, log, options, save } from './state.mjs'

const LEVEL = { none: 0, low: 1, medium: 2, high: 3 }
const changedLines = (from) => git(['diff', '--numstat', from]).split('\n').filter(Boolean).reduce((n, l) => { const [a, b] = l.split('\t'); return n + (Number(a) || 0) + (Number(b) || 0) }, 0)

/** Why the run must not go on, or null. Everything it looks at is measured, nothing is reported by the agent. */
export function brake(run, { now = Date.now(), lines, risk, verified, a }) {
  if (run.halted) return 'the owner halted it'
  if (run.open) return `task ${run.open} is open: finish it with "done" or "skip"`
  const finished = run.tasks.filter((t) => t.state === 'done').length
  if (finished >= a.maxTasks) return `the limit of ${a.maxTasks} tasks is reached`
  if ((now - Date.parse(run.started)) / 60_000 > a.maxMinutes) return `the limit of ${a.maxMinutes} minutes is reached`
  if (lines > a.maxLines) return `${lines} lines changed, the limit is ${a.maxLines}: this is enough for one review`
  if (LEVEL[risk] > LEVEL[a.maxRisk]) return `the changes are ${risk} risk now, the limit is ${a.maxRisk}`
  if (!verified) return 'the present state is not verified: node .ai-kit/verify.mjs'
  if (run.tasks.slice(-2).length === 2 && run.tasks.slice(-2).every((t) => t.state === 'skipped')) return 'two tasks in a row were skipped: the list needs the owner'
  return null
}
export const choose = (list, run, a) => list.find((x) => a.kinds.includes(x.kind) && LEVEL[x.risk] <= LEVEL[a.maxRisk] && !run.tasks.some((t) => t.id === x.id))
const measure = (run) => {
  const s = snapshot()
  return { lines: changedLines(run.from), risk: s.risk.level, verified: !s.id || ['passed'].includes(readState(`verify-${s.id}`)?.result) }
}
export function main(argv) {
  const [command, id, ...rest] = argv
  const o = options(rest)
  const a = config().autonomy
  const run = load('autopilot')
  if (command === 'halt') { if (run) save('autopilot', { ...run, halted: true }); return run ? 'halted: no further task is handed out' : 'nothing is running' }
  if (command === 'start') {
    if (!a.enabled) return { text: 'STOP: autonomous work is off. The owner turns it on with "autonomy": {"enabled": true} in .ai-kit/config.json.', code: 1 }
    if (run) throw new Error(`a run is open on ${run.branch}: "report" ends it`)
    const branch = currentBranch()
    if (config().guard.mainBranches.includes(branch) || branch === 'detached') throw new Error('not on a main branch: create one for this run')
    if (git(['status', '--porcelain']).trim()) throw new Error('commit or put away the present changes first, so that the run can be told apart')
    const next = { branch, from: git(['rev-parse', 'HEAD']).trim(), started: new Date().toISOString(), tasks: [], open: null, halted: false }
    save('autopilot', next)
    return `started on ${branch}: at most ${a.maxTasks} tasks, ${a.maxMinutes} minutes, ${a.maxLines} lines, risk up to ${a.maxRisk}; kinds: ${a.kinds.join(', ')}`
  }
  if (!run) throw new Error('no run is open')
  if (command === 'report') {
    const m = measure(run)
    const minutes = Math.round((Date.now() - Date.parse(run.started)) / 60_000)
    const text = [`${run.branch}: ${minutes} minutes, ${m.lines} lines, risk ${m.risk}, ${m.verified ? 'verified' : 'NOT VERIFIED'}`, ...run.tasks.map((t) => `${t.state.padEnd(7)}  ${t.kind}: ${t.files.join(', ')}${t.why ? ` - ${t.why}` : ''}`), git(['log', '--oneline', `${run.from}..HEAD`]).trim(), 'Nothing was pushed or merged; that is the owner\'s decision.'].filter(Boolean).join('\n')
    log('autopilot', { minutes, lines: m.lines, done: run.tasks.filter((t) => t.state === 'done').length, skipped: run.tasks.filter((t) => t.state === 'skipped').length, verified: m.verified })
    save('autopilot', null)
    return text
  }
  if (run.branch !== currentBranch()) throw new Error(`the run belongs to ${run.branch}`)
  if (command === 'next') {
    const stop = brake(run, { ...measure(run), a }) ?? (a.enabled ? null : 'the owner turned it off')
    if (stop) return { text: `STOP: ${stop}`, code: 1 }
    const s = survey()
    const x = choose(s.list, run, a)
    if (!x) return { text: 'STOP: nothing left that is allowed and worth it', code: 1 }
    run.tasks.push({ id: x.id, kind: x.kind, files: x.files, state: 'open' })
    run.open = x.id
    save('autopilot', run)
    return prompt(x, s)
  }
  if (command === 'done' || command === 'skip') {
    if (!run.open || id !== run.open) throw new Error(`the open task is ${run.open ?? 'none'}`)
    const t = run.tasks.find((x) => x.id === id)
    if (command === 'skip' && !o.why) throw new Error('--why: the next survey learns from it')
    if (command === 'done') {
      if (git(['status', '--porcelain']).trim()) return { text: 'not done: commit the task, so that it can be taken back alone', code: 1 }
      if (!measure(run).verified) return { text: 'not done: the present state has no passed verify run', code: 1 }
    }
    t.state = command === 'done' ? 'done' : 'skipped'
    t.why = o.why
    run.open = null
    decide(id, command === 'done' ? 'done' : 'dismissed', o.why, [t])
    save('autopilot', run)
    return `${t.state}: ${id}`
  }
  throw new Error('commands: start, next, done, skip, halt, report')
}
if (isMain(import.meta.url)) cli(main)
