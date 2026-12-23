// Whether the evaluation itself can tell right from wrong: every part sees a wrong case it has to name.
import { runCheck } from '../template/.ai-kit/state.mjs'
import { spawn, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { bare, between, choose, confusion, mistakes, openIn, trend } from '../template/.ai-kit/evaluate.mjs'
import { hollow } from '../template/.ai-kit/state.mjs'
import { barredHelper } from '../template/.ai-kit/limits.mjs'
import { KIT, using } from './helpers.mjs'

test('mistakes: only in code, one at a time, never in words', () => {
  assert.equal(bare("a('x > 1') // y > 2"), "a('     ')         ")
  assert.equal(bare('a = 1 # b == 2', 'x.py'), 'a = 1         ')
  const of = (line, path = 'a.js') => mistakes(path, [1], [line]).map((m) => m.text)
  assert.deepEqual(of("if (a >= 'b > c')"), ["if (a > 'b > c')"])
  assert.deepEqual(of('return a === b && !c'), ['return a !== b && !c', 'return a === b || !c', 'return a === b && c'])
  assert.deepEqual(of('const f = (x) => x'), [])
  assert.deepEqual(of('import { a } from "b" // 1 + 1'), [])
  assert.deepEqual(of('if a and b:', 'a.py'), ['if a or b:'])
  assert.deepEqual(of('n + 1'), ['n - 1', 'n + 2'])
  const all = [1, 2].flatMap((line) => ['a', 'b'].map((now) => ({ path: 'x', line, at: 0, now })))
  assert.deepEqual(choose(all, 2).map((m) => m.line), [1, 2], 'every line before a second one on the same')
})
test('numbers: small ones give a wide answer', () => {
  assert.deepEqual(between(0, 0), [0, 1])
  assert.ok(between(3, 3)[0] < 0.5)
  assert.ok(between(60, 60)[0] > 0.9)
  const r = confusion([{ name: 'a', truth: 'bad', said: 'good' }, { name: 'b', truth: 'bad', said: 'bad' }, { name: 'c', truth: 'good', said: 'bad' }])
  assert.deepEqual([r.misses, r.alarms, r.good, r.bad], [['a'], ['c'], 1, 2])
})
test('criteria: what cannot fail, and what is not asked', () => {
  for (const c of ['true', 'echo ok', 'npm test || true', 'test -f a.js', 'grep -q x a.js', 'ls dist']) assert.ok(hollow(c), c)
  for (const c of ['npm test', 'grep -c x a.js | grep -q 3', 'node a.js && grep -q x out', 'node --test']) assert.equal(hollow(c), null, c)
  assert.match(openIn([{ text: 'it is repaired', check: 'npm test' }], 'bug').join(), /fails without the repair/)
  assert.deepEqual(openIn([{ text: 'the empty list fails before and passes now', check: 'npm test' }], 'bug'), [])
  assert.match(openIn([{ text: 'nicer' }], 'user experience').join('\n'), /no criterion has a command[\s\S]*sees who uses it/)
  assert.match(openIn([{ text: 'a', check: 'npm test' }, { text: 'b', check: 'npm test' }]).join(), /same command/)
})
test('trend: slower and worse are named, few tasks are not judged', () => {
  const task = (i, tries) => ({ id: `t${i}`, state: 'done', tries: Array.from({ length: tries }, () => ({})), minutes: 5, lines: 9 })
  const runs = [...Array(20)].map((_, i) => ({ steps: [{ name: 'all', ok: true, seconds: i < 10 ? 4 : 9 }] }))
  const t = trend([...Array(16)].map((_, i) => task(i, i < 8 ? 1 : 3)), runs)
  assert.equal(t.tasks.verdict, 'worse')
  assert.deepEqual(t.slower, [{ name: 'all', before: 4, now: 9 }])
  assert.equal(trend([task(1, 1), task(2, 1)], []).tasks, null)
})
test('agents do not write the evidence', () => assert.match(barredHelper(['node', '.ai-kit/evaluate.mjs', 'judged']), /one writer/))

const BASE = { 'src/fee.mjs': 'export const fee = (n) => 0\n', 'test/fee.test.mjs': "import '../src/fee.mjs'\n", 'n.txt': '9\n' }
function project(r) {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'node --test', when: ['**'] }], changedTests: [{ match: ['test/**'], run: 'node {files}' }], audit: { required: false } })
  r.merged()
  r.run('switch', '-qc', 'feat/x')
  const node = (script) => (...args) => r.node(`.ai-kit/${script}.mjs`, args)
  return { evaluate: node('evaluate'), flow: node('flow'), loop: node('loop'), plan: node('plan'), experiment: node('experiment'), verify: node('verify'), put: (v) => { const p = join(r.dir, '.git', 'x.json'); writeFileSync(p, JSON.stringify(v)); return p } }
}
const FEE = 'export const fee = (n) => {\n  if (n >= 100) return 0\n  return n + 5\n}\n'
const TEST = (lines) => `import assert from 'node:assert/strict'\nimport { fee } from '../src/fee.mjs'\n${lines}\n`
test('probe: a test that sees nothing is told apart from one that sees', () => using(BASE, (r) => {
  const t = project(r)
  t.flow('begin', 'a fee below a hundred', '--files', 'src/fee.mjs', '--kind', 'bug')
  r.write('src/fee.mjs', FEE)
  r.write('test/fee.test.mjs', TEST('assert.ok(fee(1) > 0)'))
  const weak = t.evaluate('probe')
  assert.equal(weak.code, 1)
  assert.match(weak.out, /NOT NOTICED {2}src\/fee\.mjs:2: ">=" became ">"/)
  assert.equal(r.read('src/fee.mjs'), FEE, 'the project itself is never touched')
  assert.equal(r.run('worktree', 'list').trim().split('\n').length, 1)
  assert.equal(r.run('for-each-ref', 'refs/ai-kit/probe'), '')
  t.verify('--quick')
  assert.doesNotMatch(t.evaluate().out, /failed once and passed once/)
  const id = /\b[0-9a-f]{16}\b/.exec(t.verify('--status').out)[0]
  writeFileSync(join(r.dir, '.git/ai-kit-learning/runs.jsonl'), ['failed', undefined].map((failed) => JSON.stringify({ id, failed })).join('\n'))
  assert.match(t.evaluate().out, /= reliability: the same content failed once and passed once/)
  assert.match(t.evaluate().out, /= correct: checks on this content: quick.*noticed \d of \d deliberate mistakes/)
  assert.match(t.flow('done', '--did', 'five below a hundred').out, /Say so in your report[\s\S]*NOT NOTICED/)
  r.write('test/fee.test.mjs', TEST('assert.equal(fee(100), 0)\nassert.equal(fee(99), 104)\nassert.equal(fee(101), 0)'))
  assert.match(t.evaluate().out, /nobody knows whether they would notice|nothing was checked/, 'evidence of other content does not count')
  const good = t.evaluate('probe')
  assert.equal(good.code, 0, good.out)
  assert.match(good.out, /^(\d+) of \1 deliberate mistakes/)
  r.write('test/fee.test.mjs', TEST('assert.equal(fee(100), 7)'))
  assert.match(t.evaluate('probe').out, /NOTHING LEARNED: the checks fail without any mistake/, 'red anyway is no proof')
}))
test('trust: misses, false alarms and changing answers of a check', () => using(BASE, (r) => {
  const t = project(r)
  for (const [d, n] of [['good', 1], ['bad', 2], ['worse', 3]]) r.write(`f/${d}/n.txt`, `${n}\n`)
  const d = (check, more) => t.put({ check, good: ['f/good'], bad: ['f/bad', 'f/worse'], ...more })
  assert.match(t.evaluate('trust', d('grep -q 1 n.txt')).out, /held up on these cases[\s\S]*missed 0 of 2 wrong ones; up to \d\d%/)
  const miss = t.evaluate('trust', d('grep -qv 3 n.txt'))
  assert.equal(miss.code, 1)
  assert.match(miss.out, /MISSES WHAT IS WRONG[\s\S]*missed 1 of 2 wrong ones \(f\/bad\)/)
  assert.match(t.evaluate('trust', d('grep -q 9 n.txt')).out, /RAISES FALSE ALARMS/)
  assert.match(t.evaluate('trust', d('test ! -e seen && touch seen')).out, /UNSTABLE[\s\S]*missed 2 of 2 wrong ones[\s\S]*false alarm for 1 of 1/, 'passing once lets a wrong one through, failing once stops a right one')
  assert.match(t.evaluate('trust', d('true', { bad: ['f/none'] })).out, /is no folder/)
  assert.match(t.evaluate('trust', t.put({ check: 'x', good: ['f/good'] })).out, /saw both, right and wrong/)
}))
test('criteria that were true before, gains that are gone, and wrong results an experiment has to notice', () => using(BASE, (r) => {
  const t = project(r)
  t.flow('begin', 'less in n', '--kind', 'performance', '--files', 'n.txt')
  const steps = [{ id: 1, do: 'less', files: ['n.txt'], check: 'true' }]
  assert.match(t.plan('set', t.put({ goal: 'less', criteria: [{ text: 'a number less than 9', check: 'awk "{exit !(\\$1<9)}" n.txt' }, { text: 'n is a number', check: 'awk "{exit !(\\$1>0)}" n.txt' }], steps })).out, /Weak checks[\s\S]*step 1" proves nothing: it always passes/)
  assert.match(t.evaluate('criteria').out, /"n is a number" was true before the work/)
  assert.doesNotMatch(t.evaluate('criteria').out, /"a number less than 9"/)
  t.loop('start', 'less in n', '--score', 'cat n.txt', '--better', 'lower', '--scope', 'n.txt')
  r.write('n.txt', '3\n')
  t.loop('round', 'count twice as rarely', '--because', 'it is counted for each line')
  t.loop('end')
  assert.match(t.evaluate('hold').out, /still there: less in n, 9 -> 3 then, 3 now/)
  r.write('n.txt', '10\n')
  const gone = t.evaluate('hold')
  assert.equal(gone.code, 1)
  assert.match(gone.out, /^GONE/)
  r.write('w/n.txt', '3\n')
  const x = (check) => t.put({ objective: 'o', hypothesis: 'h', lens: 'better context', subject: { kind: 'prompt', name: 'p', candidate: 'look first' }, cases: ['a', 'b'].map((id) => ({ id, task: 't', checks: [check], wrong: join(r.dir, 'w') })) })
  assert.match(t.experiment('plan', x('test -s n.txt')).out, /its checks accept .*which is wrong/)
  assert.match(t.experiment('plan', x('grep -q 4 n.txt')).out, /Fixed now/)
}))
test('what never ends is stopped with all it started', { skip: process.platform === 'win32' }, () => using({ 'x.js': '' }, (r) => {
  const mark = `never-${process.pid}`
  r.write(`${mark}.cjs`, 'for (;;) {}')
  assert.equal(runCheck(`cd . && node ${mark}.cjs && true`, { cwd: r.dir, minutes: 0.02, alone: true }).ok, false)
  // It was told to end; how soon it is gone from the list of processes depends on how busy the computer is.
  const running = () => spawnSync('pgrep', ['-f', `${mark}.cjs`], { encoding: 'utf8' }).stdout.trim()
  for (let i = 0; i < 50 && running(); i++) spawnSync('sleep', ['0.1'])
  assert.equal(running(), '')
}))
test('stopped from outside, it leaves nothing running', { skip: process.platform === 'win32' }, async () => {
  const mark = `orphan-${process.pid}`
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import { runCheck } from ${JSON.stringify(join(KIT, 'template/.ai-kit/state.mjs'))}; runCheck('sleep 47 && echo ${mark}', { minutes: 1, alone: true })`], { stdio: 'ignore' })
  const running = () => spawnSync('pgrep', ['-f', mark], { encoding: 'utf8' }).stdout.trim().split('\n').filter((p) => p && Number(p) !== child.pid).length
  const until = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await new Promise((y) => setTimeout(y, 100)); return ok() }
  assert.ok(await until(() => running() > 0), 'it runs')
  child.kill('SIGKILL')
  assert.ok(await until(() => running() === 0), 'it is gone')
})
