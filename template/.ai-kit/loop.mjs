#!/usr/bin/env node
// Improve something against criteria that were fixed beforehand, and stop in time.
//   node .ai-kit/loop.mjs start "faster import" --check "npm test" --score "node bench.mjs" --better lower [--target 200] [--rounds 5]
//   node .ai-kit/loop.mjs round "cache the parsed header"      judge the present state; says continue or stop
//   node .ai-kit/loop.mjs show | end
// --check must succeed (repeatable). --score prints a number; the last one in its output counts.
// Every round is kept as a commit outside all branches, so the best one can be taken back.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT, git, isMain } from './lib.mjs'
import { run as integrity } from './integrity.mjs'
import { condense } from './run.mjs'
import { cli, currentBranch, load, log, options, runCheck, save, slug } from './state.mjs'

const PATIENCE = 2
/** The working tree as a commit nobody has checked out. Neither the index nor any branch changes. */
export function keepState(ref, cwd = ROOT) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-index-'))
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') }
    const run = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    run('read-tree', 'HEAD')
    run('add', '-A')
    const commit = run('commit-tree', run('write-tree'), '-p', 'HEAD', '-m', ref)
    run('update-ref', ref, commit)
    return commit
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
/** "1,234.5" is one number: a comma before exactly three digits separates thousands. */
export const lastNumber = (text) => { const all = text.match(/-?(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?(?:e[+-]?\d+)?/gi); return all ? Number(all.at(-1).replaceAll(',', '')) : null }
const better = (a, b, how) => (b === null ? a !== null : a !== null && (how === 'lower' ? a < b : a > b))

/** The best round: all checks pass, then the score. An invalid round never counts. */
export function best(loop) {
  return loop.rounds.filter((r) => r.passed && !r.weakened.length).reduce((top, r) => (!top || (loop.score && better(r.score, top.score, loop.better)) ? r : top), null)
}
export function verdict(loop) {
  const now = loop.rounds.at(-1)
  const top = best(loop)
  const reached = now.passed && !now.weakened.length && (!loop.score || (loop.target !== null && now.score !== null && (loop.better === 'lower' ? now.score <= loop.target : now.score >= loop.target)))
  if (reached) return { stop: true, why: 'the criteria are met' }
  if (now.n >= loop.max) return { stop: true, why: `all ${loop.max} rounds are used` }
  const since = now.n - (top?.n ?? 0)
  if (now.n > 0 && since >= PATIENCE) return { stop: true, why: `${since} rounds without an improvement; another approach is needed, not another try` }
  return { stop: false, why: now.weakened.length ? 'this round does not count: a check was weakened' : !now.passed ? 'a check fails' : 'better is possible' }
}
function judge(loop, note, cwd) {
  const n = loop.rounds.length
  const failures = []
  for (const command of loop.checks) { const r = runCheck(command, { cwd }); if (!r.ok) { failures.push(`${command}\n${condense(r.output, false).text}`); if (r.refused) throw new Error(`${command}: ${r.output}`) } }
  let score = null
  if (loop.score && !failures.length) {
    const r = runCheck(loop.score, { cwd })
    if (r.refused) throw new Error(`${loop.score}: ${r.output}`)
    score = r.ok ? lastNumber(r.output) : null
    if (score === null) failures.push(`${loop.score}\nprinted no number${r.ok ? '' : ', and failed'}`)
  }
  // An easier test is not a better result. Without a base branch there is nothing to compare with.
  let weakened = []
  try { weakened = integrity({ cwd }).weakened } catch { /* said by verify */ }
  const ref = `refs/ai-kit/loop/${slug(loop.branch)}/${n}`
  loop.rounds.push({ n, note, passed: !failures.length, score, weakened, commit: keepState(ref, cwd), at: new Date().toISOString() })
  return failures
}
export function show(loop, failures = []) {
  const top = best(loop)
  const { stop, why } = verdict(loop)
  return [
    `goal: ${loop.goal}`,
    ...loop.rounds.map((r) => `${r === top ? '*' : ' '} ${r.n}  ${r.passed ? 'pass' : 'FAIL'}${loop.score ? `  ${r.score ?? '-'}` : ''}  ${r.note}${r.weakened.length ? `  DOES NOT COUNT: ${r.weakened.join('; ')}` : ''}`),
    ...failures,
    `${stop ? 'STOP' : 'CONTINUE'}: ${why}`,
    stop && top && top !== loop.rounds.at(-1) ? `Round ${top.n} was the best. See what came after it: git diff ${top.commit.slice(0, 12)}. Take back the files that made it worse: git restore --source ${top.commit.slice(0, 12)} -- <file>` : '',
  ].filter(Boolean).join('\n')
}
export function main(argv, cwd = ROOT) {
  const [command, ...rest] = argv
  const o = options(rest, { many: ['check'] })
  const branch = currentBranch(cwd)
  const name = `loops/${slug(branch)}`
  const loop = load(name, null, cwd)
  if (command === 'start') {
    if (loop) throw new Error('a loop is open on this branch: "show" it, or "end" it first')
    if (!o._.length || !(o.check.length || o.score)) throw new Error('a loop needs a goal and at least one --check or --score, decided before the first change')
    if (o.score && !['lower', 'higher'].includes(o.better)) throw new Error('--better is lower or higher')
    const next = { goal: o._.join(' '), branch, checks: o.check, score: o.score ?? null, better: o.better, target: o.target === undefined ? null : Number(o.target), max: Math.min(Number(o.rounds ?? 5), 20), rounds: [] }
    if (Number.isNaN(next.target) || Number.isNaN(next.max)) throw new Error('--target and --rounds are numbers')
    const failures = judge(next, 'before any change', cwd)
    save(name, next, cwd)
    return show(next, failures)
  }
  if (!loop) throw new Error('no loop is open on this branch')
  if (command === 'show') return show(loop)
  if (command === 'round') {
    if (verdict(loop).stop) throw new Error(`the loop has stopped: ${verdict(loop).why}. "end" it`)
    const failures = judge(loop, o._.join(' ') || '(no note)', cwd)
    save(name, loop, cwd)
    return show(loop, failures)
  }
  if (command === 'end') {
    const top = best(loop)
    log('loops', { goal: loop.goal, rounds: loop.rounds.length - 1, from: loop.rounds[0].score, to: top?.score ?? null, met: verdict(loop).why === 'the criteria are met', ...(loop.score && top?.n ? { helped: top.note, useless: loop.rounds.filter((r) => r.n && r !== top && !(r.score !== null && better(r.score, loop.rounds[0].score, loop.better))).map((r) => r.note).slice(0, 5) } : {}) }, cwd)
    for (const r of loop.rounds) if (r !== top) git(['update-ref', '-d', `refs/ai-kit/loop/${slug(loop.branch)}/${r.n}`], { cwd, allowFail: true })
    save(name, null, cwd)
    return `${show(loop)}\nended`
  }
  throw new Error('commands: start, round, show, end')
}
if (isMain(import.meta.url)) cli(main)
