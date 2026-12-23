// One way through the scripts: begun, routed, not done while a part of it is open, and remembered.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { outcome, route, standing } from '../template/.ai-kit/flow.mjs'
import { open } from '../template/.ai-kit/reason.mjs'
import { barredHelper } from '../template/.ai-kit/limits.mjs'
import { using } from './helpers.mjs'

const BASE = { 'src/total.js': 'export const total = (a) => a\n', 'src/print.js': "import { total } from './total.js'\nexport const print = total\n", 'lib/other.js': 'export const other = 1\n', 'n.txt': '9\n' }
function project(r, config = {}) {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'sh -c true', when: ['**'] }], audit: { required: false }, ...config })
  r.merged()
  r.run('switch', '-qc', 'feat/x')
  const node = (script) => (...args) => r.node(`.ai-kit/${script}.mjs`, args)
  const put = (v) => { const p = join(r.dir, '.git', 'x.json'); writeFileSync(p, JSON.stringify(v)); return p }
  const log = (name) => (r.read(`.git/ai-kit-learning/${name}.jsonl`) ?? '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return { flow: node('flow'), plan: node('plan'), loop: node('loop'), reason: node('reason'), verify: () => r.node('.ai-kit/verify.mjs', ['--quick']), put, log }
}
test('route: most work needs no plan and no measurement', () => {
  const f = (more) => ({ title: 'round "it"', kind: 'bug', effort: 2, files: ['src/a.js', 'test/a.test.js'], ...more })
  assert.deepEqual(route(f(), 'direct'), [])
  assert.deepEqual(route(f({ effort: 3 }), 'structured'), [], 'one place')
  assert.match(route(f({ effort: 3, files: ['src/a.js', 'lib/b.js'] }), 'structured').join(), /flow\.mjs draft/)
  assert.match(route(f({ effort: 5 }), 'advanced').join(), /flow\.mjs draft/)
  assert.match(route(f({ kind: 'performance' }), 'direct').join(), /loop\.mjs start "round it"[^\n]*--scope "src\/a\.js,test\/a\.test\.js"/)
})
test('flow: agents do not keep these records', () => assert.match(barredHelper(['node', '.ai-kit/flow.mjs', 'done']), /one writer/))
test('flow: small work goes straight through, has to be checked, and is remembered', () => using(BASE, (r) => {
  const t = project(r)
  assert.match(r.read('CLAUDE.md'), /Every piece of work\n`node \.ai-kit\/flow\.mjs begin/)
  assert.match(t.flow().out, /nothing is open here/)
  const begun = t.flow('begin', 'round the total', '--kind', 'bug', '--files', 'src/total.js').out
  assert.match(begun, /Thinking: direct/)
  assert.doesNotMatch(begun, /flow\.mjs draft|loop\.mjs start|reason\.mjs ask/)
  assert.match(t.flow('begin', 'another').out, /open on this branch: round the total/)
  assert.match(t.flow().out, /Work on this branch: round the total\. Go on with: node \.ai-kit\/flow\.mjs done/)
  r.write('src/total.js', 'export const total = (a) => Math.round(a)\n')
  const early = t.flow('done', '--did', 'rounded where the total is made')
  assert.equal(early.code, 1)
  assert.match(early.out, /nothing was checked on this content/)
  t.verify()
  r.commit('round')
  assert.match(t.flow('done', '--did', 'rounded where the total is made').out, /^done: round the total\. Checks on this content: quick/)
  const [a] = t.log('attempts')
  assert.deepEqual([a.by, a.kind, a.state, a.level, a.lines, a.commits.length, a.tries.length], ['session', 'bug', 'done', 'direct', 2, 1, 1])
  assert.match(t.flow().out, /nothing is open here/)
}))
test('flow: a test that fails without the change speaks for the task that brought it, not for the next one on the branch', () => using(BASE, (r) => {
  const t = project(r, { changedTests: [{ match: ['test/**'], run: 'node --test {files}' }] })
  const finish = () => { assert.equal(r.node('.ai-kit/verify.mjs').code, 0); assert.match(t.flow('done', '--did', 'x').out, /^done/) }
  t.flow('begin', 'round the total', '--kind', 'bug', '--files', 'src/total.js')
  r.write('src/total.js', 'export const total = (a) => Math.round(a)\n')
  r.write('test/total.test.mjs', "import assert from 'node:assert'\nimport { readFileSync } from 'node:fs'\nimport test from 'node:test'\ntest('rounds', () => assert.match(readFileSync('src/total.js', 'utf8'), /round/))\n")
  r.commit('round'); finish()
  t.flow('begin', 'another number', '--kind', 'bug', '--files', 'lib/other.js')
  r.write('lib/other.js', 'export const other = 2\n')
  r.commit('other'); finish()
  assert.deepEqual(t.log('attempts').map((a) => [a.checked, a.red]), [['passed', true], ['passed', undefined]])
  // The test comes with another branch that was merged meanwhile.
  r.run('switch', '-qc', 'feat/y', 'main')
  t.flow('begin', 'a third number', '--kind', 'bug', '--files', 'lib/other.js')
  r.write('lib/other.js', 'export const other = 3\n')
  r.commit('third')
  r.run('merge', '-q', '--no-edit', 'feat/x~1'); finish()
  assert.equal(t.log('attempts').at(-1).red, undefined)
}))
test('flow: a failed approach raises the thinking, and the next task at that place knows of it', () => using(BASE, (r) => {
  const t = project(r)
  t.flow('begin', 'keep the fraction', '--kind', 'bug', '--files', 'src/total.js')
  assert.match(t.flow('failed', '--did', 'cut the text after the comma', '--why', 'a comma is a thousand elsewhere', '--type', 'wrong').out, /--type is one of/)
  assert.match(t.flow('failed', '--did', 'cut the text after the comma', '--why', `a comma is a thousand elsewhere sk-ant-${'a1B2'.repeat(10)}`, '--type', 'criterion').out, /Thinking: structured[\s\S]*last approach failed/)
  assert.match(t.flow('done', '--did', 'parsed the number').out, /the decision is open/)
  assert.match(t.flow('drop', '--why', 'the format is not known yet').out, /dropped[\s\S]*did not work for: keep the fraction/)
  const again = t.flow('begin', 'print the fraction', '--kind', 'bug', '--files', 'src/total.js').out
  assert.match(again, /Did not work here before: cut the text after the comma/)
  assert.doesNotMatch(JSON.stringify(t.log('attempts')), /sk-ant-a1B2/)
  assert.match(t.flow('drop').out, /--why/)
}))
test('flow: a plan and a measurement made for the work end before it does, and their numbers stay', () => using(BASE, (r) => {
  const t = project(r)
  assert.match(t.flow('begin', 'less in n', '--kind', 'performance', '--files', 'n.txt,src/total.js,src/print.js,lib/other.js', '--effort', '4').out, /loop\.mjs start[\s\S]*flow\.mjs draft/)
  const d = JSON.parse(t.flow('draft').out)
  assert.deepEqual(d.steps.map((s) => s.files), [['n.txt'], ['src/total.js', 'src/print.js'], ['lib/other.js']], 'what uses each other is one step')
  assert.match(t.plan('set', t.put(d)).out, /cannot be followed yet/, 'a draft is not a plan')
  t.plan('set', t.put({ goal: 'less', criteria: [{ text: 'less', check: 'grep -q 5 n.txt' }], steps: [{ id: 1, do: 'less', files: ['n.txt'], check: 'grep -q 5 n.txt' }] }))
  t.loop('start', 'less in n', '--score', 'cat n.txt', '--better', 'lower', '--scope', 'n.txt')
  t.verify()
  const open = t.flow('done', '--did', 'x').out
  assert.match(open, /plan made for this is not finished \(0 of 1/)
  assert.match(open, /loop that measures this is open/)
  assert.match(open, /the decision is open/)
  assert.deepEqual(standing(r.dir).map((x) => x.text.split(' ')[0]), ['Open', 'Improvement', 'Plan', 'Work'], 'the innermost first')
  assert.match(r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'start').stdout, /Open decision[\s\S]*Go on with: node \.ai-kit\/reason\.mjs show/)
  // Measured without a gain: not kept as if it had one.
  t.loop('end')
  assert.match(t.flow('done', '--did', 'x').out, /nothing was better than before \(less in n: 9 -> 9\)/)
  r.write('n.txt', '9\n')
  t.loop('start', 'less in n', '--score', 'cat n.txt', '--better', 'lower', '--scope', 'n.txt')
  r.write('n.txt', '5\n')
  t.loop('round', 'store fewer', '--because', 'all are stored')
  t.loop('end')
  t.plan('done', '1'); t.plan('finish')
  const option = { name: 'fewer', how: 'store fewer', kind: 'smaller', value: 3, effort: 2, risk: 'low', upkeep: 'same', against: 'x' }
  t.reason('decide', t.put({ options: [option], choice: 'fewer', because: 'least', fails: 'too few', required: ['r'], affects: ['a'], assumptions: [] }))
  r.commit('fewer')
  t.verify()
  const done = t.flow('done', '--did', 'stored fewer').out
  assert.match(done, /measured: 9 -> 5/, done)
  const [a] = t.log('attempts')
  assert.deepEqual([a.measured.gain, a.plan.steps, a.team.agents, a.choice], [true, 1, 0, 'store fewer'])
}))
test('flow: an entry of the backlog is begun, closed there, and not counted as an answer of the owner', () => using({ ...BASE, 'src/dead.js': 'export function neverCalled() { return 1 }\n' }, (r) => {
  const t = project(r)
  const [x] = JSON.parse(r.node('.ai-kit/discover.mjs', ['--json']).out).list ?? JSON.parse(r.node('.ai-kit/discover.mjs', ['--json']).out)
  assert.match(t.flow('begin', '00000000').out, /no open entry/)
  const task = t.flow('begin', x.id).out
  assert.match(task, /## Objective[\s\S]*flow\.mjs drop --why[\s\S]*Thinking:/)
  assert.doesNotMatch(task, /discover\.mjs (dismiss|done)/, 'begun here, so it ends here')
  t.flow('drop', '--why', 'it is used by the build')
  const { decisions } = JSON.parse(r.read('.git/ai-kit-learning/opportunities.json'))
  assert.deepEqual([decisions[x.id].state, decisions[x.id].by], ['dismissed', 'run'])
}))
test('flow: a full check that covers not everything is no dead end, and one that failed is not passed over', () => using(BASE, (r) => {
  const t = project(r, { checks: [{ name: 'all', run: 'sh check.sh', when: ['**/*.js'] }] })
  r.write('check.sh', '! grep -rq BROKEN src\n')
  t.flow('begin', 'a script', '--files', 'new:src/a.py')
  r.write('src/a.py', 'print(1)\n')
  r.commit('script')
  assert.match(r.node('.ai-kit/verify.mjs', []).out, /PARTIAL/)
  assert.match(t.flow('done', '--did', 'wrote it').out, /^done: a script\. Checks on this content: partial; no check covers all of it/)
  t.flow('begin', 'print less', '--files', 'src/print.js')
  r.write('src/print.js', 'BROKEN\n')
  r.node('.ai-kit/verify.mjs', [])
  assert.match(t.flow('done', '--did', 'x').out, /the checks on this content failed/)
}))
test('flow: work that was given up is not the next step any more, and comes back with what was thought', () => using(BASE, (r) => {
  const t = project(r)
  t.flow('begin', 'stale one', '--files', 'src/total.js', '--risk', 'high')
  assert.match(t.flow().out, /Open decision \(advanced\): stale one/)
  t.flow('drop', '--why', 'the owner does not want it')
  r.run('switch', '-qc', 'feat/other')
  assert.match(t.flow().out, /nothing is open here/)
  assert.doesNotMatch(r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'start').stdout, /stale one\. Go on/)
  const id = t.log('attempts')[0].id
  open({ key: id, question: 'stale one', level: 'advanced' }, r.dir)
  assert.equal(standing(r.dir).length, 1)
}))
test('flow: a measurement belongs to the approach it was made for', () => using(BASE, (r) => {
  const t = project(r)
  t.flow('begin', 'less in n', '--kind', 'performance', '--files', 'n.txt')
  t.loop('start', 'less in n', '--score', 'cat n.txt', '--better', 'lower', '--scope', 'n.txt')
  t.loop('end')
  const work = JSON.parse(r.read('.git/ai-kit-learning/work/feat-x.json'))
  assert.equal(outcome(work, r.dir).measured.gain, false)
  const at = new Date(Date.now() + 1000).toISOString()
  assert.equal(outcome({ ...work, attempts: [{ at, did: 'a', failed: 'b' }] }, r.dir).measured.gain, false, 'it failed for that')
  assert.equal(outcome({ ...work, attempts: [{ at, did: 'a', failed: 'b' }, { did: 'c' }] }, r.dir).measured, undefined)
}))
test('flow: what the owner has not agreed to is said when it is done', () => using({ ...BASE, 'src/auth/login.js': 'export function neverCalled() { return 1 }\n' }, (r) => {
  const t = project(r, { risk: { access: ['src/auth/**'] } })
  const list = JSON.parse(r.node('.ai-kit/discover.mjs', ['--json']).out)
  const x = (list.list ?? list).find((y) => y.risk === 'high')
  t.flow('begin', x.id)
  t.reason('decide', t.put({}))
  const store = JSON.parse(r.read('.git/ai-kit-learning/reasoning.json'))
  store.items[x.id].settled = { at: new Date().toISOString() }
  r.write('.git/ai-kit-learning/reasoning.json', store)
  t.verify()
  assert.match(t.flow('done', '--did', 'removed it').out, /not done yet:[\s\S]*it is still found: src\/auth\/login\.js/, 'nobody removed anything')
  r.run('rm', '-q', 'src/auth/login.js')
  t.verify()
  assert.match(t.flow('done', '--did', 'removed it').out, /THE OWNER HAS NOT AGREED TO THIS/)
}))
