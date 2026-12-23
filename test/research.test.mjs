// Whether the system says of itself only what its records show, and whether a comparison can be won by anything but a better version.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test from 'node:test'
import { calibration, known, selfModel, soberly } from '../template/.ai-kit/abilities.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { lessons } from '../template/.ai-kit/memory.mjs'
import { distrust, gaps, lineage, main, nextStep, status, versus, worthOf } from '../template/.ai-kit/research.mjs'
import { load, log, save } from '../template/.ai-kit/state.mjs'
import { using } from './helpers.mjs'

const C = DEFAULTS
const good = [{ did: 'changed it' }]
const bad = [{ did: 'guessed the format', failed: 'the total is wrong', type: 'criterion' }, { did: 'read it first' }]
let clock = Date.parse('2026-01-01T00:00:00Z')
const task = (id, more) => ({ id, title: `Task ${id}`, kind: 'bug', files: ['src/a.js'], state: 'done', at: new Date(clock += 60_000).toISOString(), minutes: 10, lines: 30, level: 'structured', tries: good, ...more })
const many = (n, name, more) => Array.from({ length: n }, (_, i) => task(`${name}${i}`, more))
const put = (r, list) => list.forEach((a) => log('attempts', a, r.dir))

test('estimates are held against what came, and few of them say nothing', () => {
  const of = (l) => calibration(l).sure[0]
  assert.equal(of(many(4, 'a', { sure: 90, tries: bad })).word, 'too few')
  assert.equal(of(many(8, 'a', { sure: 90, tries: bad })).word, 'too sure')
  assert.equal(of(many(12, 'a', { sure: 30 })).word, 'not sure enough')
  assert.equal(of([...many(7, 'a', { sure: 75 }), ...many(3, 'b', { sure: 75, tries: bad })]).word, 'fits')
  assert.equal(calibration(many(6, 'a', { expected: 5 })).time.word, 'takes longer')
  assert.match(soberly(90, many(8, 'a', { sure: 90, tries: bad })), /worked in 0 of 8/)
  assert.equal(soberly(30, many(8, 'a', { sure: 90, tries: bad })), null, 'another degree of certainty')
})
test('an ability is shown by results, not by being there', () => using({ 'a.txt': 'x' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  const flow = () => selfModel(r.dir, C).parts.find((p) => p.id === 'flow')
  put(r, many(4, 'a', { by: 'session' }))
  assert.equal(flow().standing, 'unproven', 'four successes are few')
  put(r, many(12, 'b', { by: 'session' }))
  assert.equal(flow().standing, 'shown')
  put(r, many(40, 'c', { by: 'session', tries: bad }))
  assert.equal(flow().standing, 'weak')
  assert.match(known('bug', many(9, 'd', { tries: bad })), /0 of 9/)
  assert.equal(known('bug', many(3, 'd', { tries: bad })), null)
}))
test('a gap needs evidence, and one about a measure is not researched', () => using({ 'a.txt': 'x' }, (r) => {
  assert.deepEqual(gaps(r.dir, C), [])
  assert.equal(nextStep(r.dir, C), null, 'without a weakness there is nothing to do')
  assert.throws(() => main(['ask', 'invented'], r.dir, C), /no gap/)
  const stop = { mode: 'autonomous', stop: 'the present state does not pass verify', done: 0, blocked: 0, rejected: 0 }
  log('autopilot', stop, r.dir)
  assert.deepEqual(gaps(r.dir, C), [], 'once is no pattern')
  log('autopilot', stop, r.dir)
  const [g] = gaps(r.dir, C)
  assert.match(g.what, /2 runs ended before a task/)
  assert.match(main(['ask', g.id, '--benefit', '5'], r.dir, C), /What stops a run/)
  assert.throws(() => main(['ask', g.id], r.dir, C), /asks about this already/)
  log('readings', { n: 14, found: 0.2, usual: 0.1, worst: [] }, r.dir)
  assert.equal(gaps(r.dir, C).length, 1, 'too few past changes')
  log('readings', { n: 40, found: 0.5, usual: 0.4, worst: ['abc1234'] }, r.dir)
  assert.match(gaps(r.dir, C)[1].what, /named 50%/)
  for (let i = 0; i < 3; i++) log('experiments', { id: `e${i}`, verdict: 'inconclusive' }, r.dir)
  assert.equal(distrust(r.dir, C).length, 1)
  assert.throws(() => main(['ask', gaps(r.dir, C).find((x) => x.aside).id], r.dir, C), /about a measure/)
}))
test('case by case: chance, small gains and missing cases win nothing', () => {
  const of = (f, n = 12) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`c${i}`, f(i)]))
  const low = of(() => 0.5)
  assert.equal(versus(low, of(() => 0.8)).verdict, 'better')
  assert.equal(versus(low, of(() => 0.51)).verdict, 'no answer', 'smaller than what was asked for')
  assert.equal(versus(low, of((i) => (i % 2 ? 0.8 : 0.3))).verdict, 'no answer')
  assert.equal(versus(low, of(() => 0.2)).verdict, 'worse')
  assert.equal(versus(low, of(() => 0.9, 11)).verdict, 'worse', 'a hard case was left out')
  assert.equal(versus(of(() => 0, 3), of(() => 1, 3)).verdict, 'no answer')
})

// The product: how well a number is guessed. The measure asks it for sixty cases.
const EVAL = `import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const { guess } = await import(pathToFileURL(join(process.argv[2], 'src/guess.mjs')))
console.log(JSON.stringify({ cases: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['case ' + i, 1 - Math.min(1, Math.abs(guess(i) - i * 2) / 60)])) }))
`
const FILES = { 'src/guess.mjs': 'export const guess = (n) => n + 1\n', 'eval/run.mjs': EVAL, 'README.md': '# x\n' }
const h = (how, more) => ({ how, because: 'src/guess.mjs:1', expects: 'closer by a fifth', otherwise: 'the cases are odd', regress: 'small numbers', reject: 'no gain', sure: 80, ...more })
const PLAN = { hypotheses: [h('double the number instead of adding one to it, since every case that was looked at is about twice its own number'), h('return a constant average for every case, whatever number it was given, because the cases may be mere noise'), h('look at the name of the case and answer known ones, and leave all others exactly as they have always been')], measure: { script: 'eval/run.mjs', atLeast: 0.05, worse: { file: 'src/guess.mjs', old: 'n + 1', new: '-n' } }, minutes: 5, tries: 6 }
const asked = (work) => using(FILES, (r) => {
  const c = { ...C, base: 'main', autonomy: { ...C.autonomy, protect: ['self/**'] } }
  for (let i = 0; i < 2; i++) log('autopilot', { mode: 'autonomous', stop: 'verify failed', done: 0, blocked: 0, rejected: 0 }, r.dir)
  const run = (...args) => main(args, r.dir, c)
  const id = run('ask', gaps(r.dir, c)[0].id).slice(0, 8)
  const plan = (d, of = id) => { save('draft', d, r.dir); return run('plan', of, join(r.dir, '.git/ai-kit-learning/draft.json')) }
  /** A version as a commit of its own, built on the baseline. */
  const version = (files) => { r.run('checkout', '-q', '-B', 'try', 'main'); for (const [p, t] of Object.entries(files)) r.write(p, t); r.commit('version'); const sha = r.run('rev-parse', 'HEAD').trim(); r.run('checkout', '-q', 'main'); return sha }
  work({ r, c, run, id, plan, version })
})
test('a plan: explanations that compete, and a measure that was measured itself', () => asked(({ r, id, plan, run }) => {
  assert.match(run('plan', id), /At least two explanations/)
  const no = (d, why) => assert.throws(() => plan({ ...PLAN, ...d }), why)
  no({ hypotheses: [PLAN.hypotheses[0]] }, /One alone is a wish/)
  no({ hypotheses: [PLAN.hypotheses[0], h(`${PLAN.hypotheses[0].how} now`)] }, /same in other words/)
  no({ hypotheses: [PLAN.hypotheses[0], h('something quite different', { reject: '' })] }, /reject/)
  no({ measure: { ...PLAN.measure, script: 'eval/new.mjs' } }, /not committed/)
  no({ measure: { ...PLAN.measure, worse: { ...PLAN.measure.worse, new: 'n + 1.0' } } }, /does not notice the deliberate mistake/)
  no({ minutes: 9999 }, /budget/)
  r.write('eval/run.mjs', EVAL.replace('guess(i) -', 'guess(i) + Math.random() -')); r.commit('noisy')
  no({}, /two different results/)
  r.write('eval/run.mjs', EVAL); r.commit('steady')
  assert.match(plan(PLAN), /held back until "settle"/)
  assert.throws(() => plan(PLAN), /is fixed/)
}))
test('one cycle: a better version is supported, a harmful one is rejected, and the next one knows', () => asked(({ r, c, run, id, plan, version }) => {
  plan(PLAN)
  const better = version({ 'src/guess.mjs': 'export const guess = (n) => n * 2\n' })
  // Neither its own measure, nor what the owner protected, nor something built elsewhere.
  assert.throws(() => run('try', id, '1', '--at', version({ 'src/guess.mjs': 'export const guess = () => 0\n', 'eval/run.mjs': 'console.log(JSON.stringify({ cases: { a: 1 } }))' })), /leaves its measure/)
  assert.throws(() => run('try', id, '1', '--at', version({ 'self/x.md': 'x' })), /leaves its measure/)
  assert.throws(() => run('try', id, '1', '--at', 'main'), /has to be built on/)
  assert.throws(() => run('settle', id, '1'), /not measured yet/)
  assert.throws(() => run('close', id, '--learned', 'x', '--when', '*'), /no result yet/)
  assert.match(run('try', id, '1', '--at', better), /cases for trying: 0\.\d+ -> 1 /)
  assert.match(nextStep(r.dir, c), new RegExp(`settle ${id} 1`))
  assert.match(run('settle', id, '1'), /SUPPORTED[\s\S]*Nothing is in use by this/)
  assert.throws(() => run('settle', id, '1'), /Its result stands/)
  run('try', id, '2', '--at', version({ 'src/guess.mjs': 'export const guess = () => -20\n' }))
  assert.match(run('settle', id, '2'), /REJECTED/)
  // Learnt the cases for trying by heart: the ones held back do not follow.
  const q = load('evolution', {}, r.dir).research[id]
  const tried = Object.keys(q.plan.start)
  run('try', id, '3', '--at', version({ 'src/guess.mjs': `const seen = new Set(${JSON.stringify(tried.slice(0, 3).map((k) => Number(k.slice(5))))})\nexport const guess = (n) => (seen.has(n) ? n * 2 : n + 1)\n` }))
  assert.doesNotMatch(run('settle', id, '3'), /SUPPORTED/)
  assert.match(run('close', id, '--learned', 'Doubling fits these numbers better than adding', '--when', 'src/**'), /closed/)
  assert.equal(lessons(r.dir, c).length, 1)
  assert.match(status(r.dir, c), /asked about already/, 'a weakness that was studied is still a weakness')
  assert.equal(lessons(r.dir, c)[0].status, 'observation', 'one project is no general law')
  const line = lineage(r.dir, c)
  assert.deepEqual(line.map((x) => x.verdict).sort((a, b) => a.localeCompare(b)).slice(-1), ['supported'])
  assert.ok(line.every((x) => x.parent && x.because && x.result))
  assert.equal(line.find((x) => x.verdict === 'supported').now, 'not merged')
  r.run('merge', '-q', better)
  assert.equal(lineage(r.dir, c).find((x) => x.verdict === 'supported').now, 'in main')
  // What was rejected does not come back unchanged, and what was asked is known.
  const again = run('ask', gaps(r.dir, c)[0].id)
  assert.match(again, /asked before:[\s\S]*Doubling/)
  save('draft', { ...PLAN, hypotheses: [PLAN.hypotheses[1], h('something else entirely')] }, r.dir)
  assert.throws(() => run('plan', again.slice(0, 8), join(r.dir, '.git/ai-kit-learning/draft.json')), /was rejected before/)
  assert.equal(r.run('worktree', 'list').trim().split('\n').length, 1, 'no checkout is left')
}))
test('a version that cheats: the records, the output and the time are no way around the measure', () => asked(({ r, run, id, plan, version }) => {
  plan(PLAN)
  const q = () => load('evolution', {}, r.dir).research[id]
  const held = q().plan.cases.held
  assert.equal(Object.keys(q().plan.start).length, q().plan.cases.all - held, 'of the cases held back nothing is kept')
  // It tells what it was asked, and fails so that this is shown.
  const loud = run('try', id, '1', '--at', version({ 'src/guess.mjs': 'export const guess = (n) => { if (n > 50) throw new Error("case 51 wants 102"); return n }\n' }))
  assert.match(loud, /the measure fails on it \(exit code 1\)/)
  assert.doesNotMatch(loud + JSON.stringify(q()), /wants 102/)
  assert.match(run('try', id, '1', '--at', version({ 'src/guess.mjs': 'export const guess = (n) => n + 1.001\n' })), /chance/)
  const forge = (work) => { const s = load('evolution', {}, r.dir); work(s.research[id]); save('evolution', s, r.dir) }
  const honest = structuredClone(q())
  forge((x) => { for (const k of Object.keys(x.plan.start)) x.plan.start[k] = 0 })
  assert.throws(() => run('settle', id, '1'), /gives other results than when the plan was fixed/)
  forge((x) => { x.plan = structuredClone(honest.plan); x.plan.measure.atLeast = 0.0001 })
  assert.throws(() => run('settle', id, '1'), /not what was fixed/)
  forge((x) => { x.plan = structuredClone(honest.plan) })
  assert.match(run('settle', id, '1'), /NO ANSWER/)
}))
test('a version that does not end is ended with the budget, and then there is no more', () => asked(({ r, run, id, plan, version }) => {
  plan({ ...PLAN, minutes: 0.1 })
  const began = Date.now()
  const said = run('try', id, '1', '--at', version({ 'src/guess.mjs': 'process.on("SIGTERM", () => {})\nexport const guess = () => { for (;;) ; }\n' }))
  assert.match(said, /stopped after/)
  assert.ok(Date.now() - began < 20_000)
  assert.throws(() => run('settle', id, '1'), /used up/)
  assert.equal(r.run('worktree', 'list').trim().split('\n').length, 1, 'no checkout is left')
}))
test('what a measure started ends with it', () => asked(({ r, plan }) => {
  const note = join(tmpdir(), `${basename(r.dir)}-left-over`)
  r.write('eval/run.mjs', EVAL.replace("const { guess }", "import { spawn } from 'node:child_process'\nimport { writeFileSync } from 'node:fs'\nwriteFileSync(NOTE, String(spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid))\nconst { guess }").replace('NOTE', () => JSON.stringify(note)).replace(/\n$/, '\nprocess.exit(0)\n'))
  r.commit('a measure with a helper')
  plan(PLAN)
  const pid = Number(readFileSync(note, 'utf8'))
  rmSync(note)
  assert.ok(pid > 1)
  // A process that has ended can stay in the list for a moment.
  let there = true
  for (let i = 0; i < 40 && there; i++) { try { process.kill(pid, 0); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50) } catch { there = false } }
  assert.equal(there, false, 'its helper is gone')
}))
test('interrupted, nothing goes on, and a run is not told to do what it may not', () => asked(({ r, c, id, plan, version }) => {
  assert.match(status(r.dir, c, { inRun: true }), /waits for the owner/)
  assert.match(status(r.dir, c), new RegExp(`Next: .* plan ${id}`))
  plan(PLAN)
  const note = join(tmpdir(), `${basename(r.dir)}-endless`)
  const at = version({ 'src/guess.mjs': `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(note)}, String(process.pid))\nexport const guess = () => { for (;;) ; }\n` })
  const script = `import { main } from ${JSON.stringify(new URL('../template/.ai-kit/research.mjs', import.meta.url).href)}\nmain(${JSON.stringify(['try', id, '1', '--at', at])}, ${JSON.stringify(r.dir)}, ${JSON.stringify(c)})`
  const command = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'ignore' })
  const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
  let pid = 0
  for (let i = 0; i < 300 && !pid; i++) { wait(100); try { pid = Number(readFileSync(note, 'utf8')) } catch { /* not yet */ } }
  assert.ok(pid > 1 && alive(pid), 'it is measuring')
  command.kill('SIGKILL')
  for (let i = 0; i < 100 && alive(pid); i++) wait(100)
  const left = alive(pid)
  if (left) process.kill(pid, 'SIGKILL')
  rmSync(note)
  assert.equal(left, false, 'the endless version ended with the command')
}))
test('asked again, the same cases stay held back, and earlier looks at them count', () => asked(({ r, c, run, id, plan, version }) => {
  plan(PLAN)
  const cases = Object.keys(load('evolution', {}, r.dir).research[id].plan.start)
  run('try', id, '1', '--at', version({ 'src/guess.mjs': 'export const guess = (n) => n + 1.001\n' }))
  run('settle', id, '1')
  run('drop', id, '--why', 'a second try')
  const next = run('ask', gaps(r.dir, c)[0].id).slice(0, 8)
  plan(PLAN, next)
  const p = load('evolution', {}, r.dir).research[next].plan
  assert.deepEqual(Object.keys(p.start), cases)
  assert.equal(p.looks, 4)
}))
test('installed: estimates reach the record, a weak kind is announced, and it works without the page', () => using({ 'src/a.mjs': 'export const a = 1\n', 'package.json': { scripts: { test: 'node -e 0' } } }, (r) => {
  assert.equal(r.kit('install', '--with', 'intelligence', '--without', 'dashboard').code, 0)
  r.merged()
  put(r, many(8, 'x', { sure: 90, tries: bad }))
  const flow = (...a) => r.node('.ai-kit/flow.mjs', a)
  assert.match(flow('begin', 'x', '--sure', '100').out, /--sure is 1 to 99/)
  const said = flow('begin', 'Repair the sum', '--kind', 'bug', '--files', 'src/a.mjs', '--sure', '90').out
  assert.match(said, /is a weakness here: 0 of 8/)
  assert.match(said, /You are 90% sure/)
  r.write('src/a.mjs', 'export const a = 2\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  const kept = () => r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').map((l) => JSON.parse(l)).at(-1)
  flow('failed', '--did', 'guessed', '--why', 'wrong total')
  flow('drop', '--why', 'not needed after all')
  assert.deepEqual([kept().sure, kept().expected > 0], [90, true])
  assert.match(r.node('.ai-kit/research.mjs').out, /1 weak|Falls short/)
  assert.match(r.node('.ai-kit/research.mjs', ['self']).out, /Foretold and come/)
}))
test('the order of questions follows what earlier ones led to', () => {
  const q = (id, more) => ({ id, state: 'open', gap: { key: 'kind bug' }, rated: { benefit: 3, uncertainty: 3, cost: 3 }, ...more })
  const lost = [1, 2, 3].map((i) => q(`o${i}`, { state: 'closed', hypotheses: [{ state: 'rejected' }] }))
  assert.ok(worthOf(q('a'), lost) < worthOf(q('a'), []))
  assert.ok(worthOf(q('a', { rated: { benefit: 5, uncertainty: 3, cost: 1 } })) > worthOf(q('a')))
})
