import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brake, ineligible, pick } from '../template/.ai-kit/autopilot.mjs'
import { judgeCommand, judgeRun } from '../template/.ai-kit/hooks/guard.mjs'
import { carryOn } from '../template/.ai-kit/hooks/session.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { barred, barredCommand, limitsOf } from '../template/.ai-kit/limits.mjs'
import { using } from './helpers.mjs'

const A = { ...DEFAULTS.autonomy, mode: 'autonomous' }
const runWith = (limits = {}, more = {}) => ({ started: new Date().toISOString(), tasks: [], open: null, accepted: [], goal: null, limits: limitsOf({ ...A, ...limits }), ...more })
const entry = (more = {}) => ({ id: 'a', kind: 'bug', title: 'Round the total', risk: 'low', score: 30, files: ['src/a.js'], ...more })
const no = (x, run) => ineligible(entry(x), run, DEFAULTS)

test('limits: options only narrow, the mode is off until the owner sets it', () => {
  assert.equal(DEFAULTS.autonomy.mode, 'discovery')
  assert.throws(() => limitsOf(DEFAULTS.autonomy, { mode: 'autonomous' }), /the owner allows/)
  const l = limitsOf(A, { tasks: '99', minutes: '10', kinds: 'bug', scope: 'src/**' })
  assert.deepEqual([l.maxTasks, l.maxMinutes, l.kinds, l.narrow], [5, 10, ['bug'], ['src/**']])
  assert.throws(() => limitsOf(A, { kinds: 'new feature' }), /not in autonomy\.kinds/)
  assert.throws(() => limitsOf({ ...A, maxRisk: 'high' }), /low or medium/)
  assert.throws(() => limitsOf(A, { tasks: '0' }), /above 0/)
  assert.throws(() => limitsOf(A, { taks: '1' }), /start knows/)
})
test('limits: closed places stay closed in every mode', () => {
  const c = merge(DEFAULTS, { risk: { access: ['src/auth/**'] } })
  const l = limitsOf({ ...A, scope: ['src/**', '.ai-kit/**', '.env'], protect: ['src/pay/**'] }, { scope: 'src/**' })
  assert.equal(barred('src/a.js', l, c), null)
  for (const [path, why] of [['.ai-kit/config.json', /passed/], ['.env', /secrets/], ['src/pay/a.js', /protects/], ['lib/a.js', /outside/], ['src/auth/a.js', /high risk/], ['src/migrations/1.sql', /high risk/]]) assert.match(barred(path, l, c), why, path)
  assert.match(barred('src/a.js', { ...l, mode: 'discovery' }, c), /changes nothing/)
  for (const line of [['git', '-C', 'x', 'push'], ['gh', 'pr', 'create'], ['npm', 'install', 'left-pad'], ['npm', 'publish'], ['node', '.ai-kit/autopilot.mjs', 'start'], ['node', '.ai-kit/discover.mjs', 'accept', 'a']]) assert.ok(barredCommand(line, l), line.join(' '))
  for (const line of [['git', 'commit', '-m', 'x'], ['gh', 'pr', 'view', '1'], ['npm', 'install'], ['npm', 'test'], ['node', '.ai-kit/discover.mjs', 'propose', 'x']]) assert.equal(barredCommand(line, l), null, line.join(' '))
})
test('guard: the owner confirms a start once; during a run nothing asks, and it is refused instead', () => {
  const c = merge(DEFAULTS, { autonomy: { mode: 'autonomous' } })
  const start = judgeCommand('node .ai-kit/autopilot.mjs start --tasks 2', { settings: c })
  assert.equal(start.decision, 'ask')
  assert.match(start.reason, /at most 2 tasks/)
  assert.equal(judgeCommand('node .ai-kit/autopilot.mjs start --mode discovery', { settings: c }), null)
  assert.equal(judgeCommand('node .ai-kit/discover.mjs accept abc', { settings: c }).decision, 'ask')
  assert.equal(judgeCommand('echo "{}" > .git/ai-kit-learning/autopilot.json', { settings: c }).decision, 'deny')
  const run = runWith()
  const asked = { decision: 'ask', reason: 'Destructive SQL.' }
  assert.equal(judgeRun(null, { line: 'psql', verdict: asked }), asked)
  assert.match(judgeRun(run, { line: 'psql', verdict: asked }).reason, /needs the owner/)
  assert.equal(judgeRun(run, { line: 'git add a && git push' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/r/src/a.js', root: '/r' }), null)
  assert.equal(judgeRun({ ...run, halted: true }, { path: '/r/src/a.js', root: '/r' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/r/CLAUDE.md', root: '/r' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/elsewhere/ideas.json', root: '/r' }), null)
})
test('brake: every limit stops the run', () => {
  const done = (n, lines = 1) => Array(n).fill({ state: 'done', lines })
  assert.equal(brake(runWith()), null)
  assert.match(brake(runWith({}, { halted: true })), /halted/)
  assert.match(brake(runWith({}, { started: '2020-01-01' })), /minutes/)
  assert.match(brake(runWith({}, { tasks: done(5) })), /limit of 5 tasks/)
  assert.match(brake(runWith({}, { tasks: done(1, 500) })), /500 lines/)
  const failed = Array(3).fill({ state: 'blocked' })
  assert.match(brake(runWith({}, { tasks: failed })), /in a row/)
  assert.equal(brake(runWith({}, { tasks: [...failed.slice(1), ...done(1)] })), null)
})
test('choice: permitted kinds, risk, size and worth; the yes of the owner opens kinds and not closed places', () => {
  const run = runWith()
  assert.equal(no({}, run), null)
  assert.match(no({ kind: 'new feature' }, run), /permitted/)
  assert.equal(no({ kind: 'new feature' }, runWith({ kinds: ['new feature'] })), null, 'a feature needs no extra yes when its kind is permitted')
  assert.match(no({ risk: 'medium' }, run), /medium risk/)
  assert.match(no({ idea: { effort: 5 } }, run), /owner's/)
  assert.match(no({ score: 3 }, run), /below/)
  assert.match(no({ state: 'blocked', because: 'no key' }, run), /no key/)
  assert.match(no({ idea: { effort: 1, criteria: [{ check: 'git push --force origin main' }] } }, run), /unattended/)
  assert.match(no({}, runWith({}, { limits: limitsOf(A, { mode: 'assisted' }) })), /waits for the owner/)
  const accepted = runWith({}, { accepted: ['a'], limits: limitsOf(A, { mode: 'assisted' }) })
  assert.equal(no({ kind: 'new feature', risk: 'medium' }, accepted), null)
  assert.match(no({ files: ['CLAUDE.md'] }, accepted), /passed/)
})
test('choice: uses what the run has seen', () => {
  const list = [entry({ id: 'bug2', score: 30, files: ['src/b.js'] }), entry({ id: 'ux', kind: 'accessibility', title: 'Name the buttons', score: 27, files: ['src/c.js'] })]
  assert.equal(pick(list, runWith(), DEFAULTS).id, 'bug2')
  const done = { id: 'x', side: 'reliability', state: 'done', files: [], lines: 1 }
  assert.equal(pick(list, runWith({}, { tasks: [done] }), DEFAULTS).id, 'ux', 'another side after a repair')
  assert.equal(pick(list, runWith({}, { tasks: [{ id: 'x', side: 'product', state: 'blocked', files: ['src/b.js'] }] }), DEFAULTS).id, 'ux', 'not where something just failed')
  assert.equal(pick(list, runWith({}, { goal: 'better buttons' }), DEFAULTS).id, 'ux', 'the goal')
  assert.equal(pick(list, runWith({}, { tasks: [{ id: 'bug2', state: 'done', files: [], lines: 1 }] }), DEFAULTS).id, 'ux', 'never twice')
  assert.equal(pick([entry({ id: 'add', first: 'less' }), entry({ id: 'less', kind: 'simplification', score: 9 })], runWith(), DEFAULTS).id, 'less')
})
test('session: goes on while something happens, and lets go when nothing does', () => {
  const run = runWith()
  assert.match(carryOn(run, '1', undefined), /autopilot\.mjs next/)
  assert.match(carryOn({ ...run, open: 'abc' }, '2', '1'), /abc is open/)
  assert.equal(carryOn(run, '1', '1'), null)
  assert.equal(carryOn({ ...run, halted: true }, '2', '1'), null)
  assert.equal(carryOn(null, '2', '1'), null)
})

const WORDS = [['alpha', 'qwertz', 'hello'], ['beta', 'asdfgh', 'welcome'], ['gamma', 'yxcvbn', 'cheers']]
const idea = (n, more = {}) => ({ title: `Polite ${WORDS[n][0]}`, type: 'bug', who: 'a reader', problem: `The ${WORDS[n][1]} is rude.`, solution: `Write ${WORDS[n][2]}.`, evidence: [{ at: `src/f${n}.js`, has: `export const g${n} = 'go away'` }], value: 4, impact: 4, innovation: 1, technical: 2, effort: 1, risk: 'low', files: [`src/f${n}.js`], requirements: ['be polite'], criteria: [{ text: 'it is polite', check: `grep -q hello src/f${n}.js` }], ...more })
const CODE = { ...Object.fromEntries([0, 1, 2].map((n) => [`src/f${n}.js`, `export const g${n} = 'go away'\n`])), 'src/index.js': [0, 1, 2].map((n) => `import { g${n} } from './f${n}.js'\ng${n}\n`).join('') }
const setUp = (r, autonomy) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'own', run: 'sh check.sh', when: ['src/**'] }], autonomy })
  r.write('check.sh', '! grep -rq BROKEN src\n')
  r.merged()
  r.run('switch', '-qc', 'auto/polite')
  const state = () => JSON.parse(r.read('.git/ai-kit-learning/autopilot.json'))
  return {
    state, open: () => state().open,
    pilot: (...args) => r.node('.ai-kit/autopilot.mjs', args),
    propose: (list) => { const out = r.node('.ai-kit/discover.mjs', ['propose', '-', '--looked', 'product'], JSON.stringify(list)); assert.equal(out.code, 0, out.out); return out.out },
    /** Commits a text to the file of the open task. */
    work: (text = 'hello') => { const t = state().tasks.at(-1); r.write(t.files[0], `export const g${t.files[0][5]} = '${text}'\n`); r.run('add', t.files[0]); r.run('commit', '-qm', `fix: polite\n\nTask: ${t.id}`) },
  }
}
test('installed: one start, several tasks; a failure is taken back alone and the run goes on', () => using(CODE, (r) => {
  const { pilot, propose, work, open } = setUp(r, { mode: 'autonomous', maxTasks: 2 })
  propose([idea(0), idea(1), idea(2)])
  r.write('mine.txt', 'x')
  assert.match(pilot('start').out, /put away the present changes/)
  r.run('clean', '-qf')
  const first = pilot('start', '--goal', 'alpha')
  assert.match(first.out, /Polite alpha[\s\S]*autopilot\.mjs done/)
  assert.doesNotMatch(first.out, /NOT AGREED|discover\.mjs dismiss/)
  const id = open()
  assert.match(pilot('done', id, '--did', 'x').out, /no commit since/)
  // Somebody else commits meanwhile: that stays, whatever happens to the task.
  r.write('notes.txt', 'of the owner\n'); r.commit('docs: notes')
  work('get lost')
  assert.match(pilot('done', id, '--did', 'rude again').out, /NOT ACCEPTED[\s\S]*criterion 1[\s\S]*REVISE: 1 attempt/)
  assert.match(pilot('next').out, /earlier attempts:\n- rude again/, 'the same task again, with what failed')
  // The criterion holds now, and the project's own check breaks.
  work('hello BROKEN')
  assert.match(pilot('done', id, '--did', 'broke the rest').out, /verify does not pass[\s\S]*blocked: Polite alpha[\s\S]*2 commit\(s\) taken back[\s\S]*So far:[\s\S]*# Polite/)
  assert.equal(r.read('src/f0.js'), CODE['src/f0.js'])
  assert.equal(r.read('notes.txt'), 'of the owner\n')
  assert.match(r.hook('session.mjs', { session_id: 's' }, 'start').stdout, /A run of the skill autopilot is open/)
  work()
  assert.match(pilot('done', open(), '--did', 'politely').out, /KEPT[\s\S]*# Polite/, 'the next task without being asked')
  work()
  assert.match(pilot('done', open(), '--did', 'politely').out, /KEPT[\s\S]*STOP: the limit of 2 tasks[\s\S]*Failed approaches:\n- \w+: rude again[\s\S]*Checks on the present content: passed[\s\S]*Nothing was pushed/)
  assert.match(pilot('status').out, /no run is open\. The last one/)
  assert.match(r.node('.ai-kit/discover.mjs', ['backlog']).out, /\(blocked: 2 attempt/)
  const list = r.node('.ai-kit/discover.mjs', ['--all']).out
  assert.doesNotMatch(list, /answers so far/, 'what a run did is no approval')
  assert.doesNotMatch(r.node('.ai-kit/quality.mjs').out, /f[012]\.js/, 'and no sign of an unstable project')
  assert.deepEqual(r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').map((l) => JSON.parse(l).state), ['blocked', 'done', 'done'])
}))
test('installed: closed places, uncommitted work, weakened tests and false claims are not accepted', () => using({ ...CODE, 'test/a.test.js': "test('a', () => { assert.ok(1) })\n" }, (r) => {
  const { pilot, propose, work, open, state } = setUp(r, { mode: 'autonomous', protect: ['secret/**'], maxAttempts: 1 })
  propose([idea(0, { criteria: [{ text: 'polite', check: 'true' }, { text: 'reads well', manual: 'read it' }] }), idea(1), idea(2)])
  pilot('start', '--goal', 'alpha')
  work()
  assert.match(pilot('done', open(), '--did', 'x').out, /criterion 1 .*proves nothing alone[\s\S]*criterion 2/)
  r.write('secret/a.js', 'x\n'); r.commit(`x\n\nTask: ${open()}`)
  assert.match(pilot('done', open(), '--did', 'x', '--met', '1: read', '--unchecked', '2: no screen').out, /the owner protects it[\s\S]*blocked/)
  assert.equal(r.read('secret/a.js'), null)
  const at = state().tasks.at(-1).files[0]
  r.write(at, 'hello\n'); r.write('owner.txt', 'x')
  assert.match(pilot('block', open(), '--why', 'no').out, /not yet: .*owner\.txt/)
  assert.match(pilot('block', open(), '--why', 'no', '--foreign', 'owner.txt').out, /uncommitted work kept as/)
  assert.match(r.read(at), /go away/)
  assert.equal(r.read('owner.txt'), 'x')
  r.write('test/a.test.js', "test.skip('a', () => {})\n"); r.run('add', 'test'); work()
  assert.match(pilot('done', open(), '--did', 'x').out, /weakens a check[\s\S]*STOP: 3 tasks in a row failed/)
}))
test('installed: discovery looks, changes nothing and ends; the hooks hold the run', () => using(CODE, (r) => {
  const { pilot, propose } = setUp(r, {})
  const hook = (tool_name, tool_input) => r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name, tool_input }).stdout
  const stop = () => r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'stop').stdout
  r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'start')
  assert.match(pilot('start', '--mode', 'autonomous').out, /the owner allows the mode "discovery"/)
  assert.match(pilot('start').out, /DISCOVER[\s\S]*# This project/)
  assert.equal(hook('Edit', { file_path: `${r.dir}/src/f0.js` }), '', 'another session is not limited')
  assert.equal(hook('Bash', { command: 'node .ai-kit/autopilot.mjs next' }), '')
  assert.match(hook('Edit', { file_path: `${r.dir}/src/f0.js` }), /deny.*discovery/)
  assert.match(stop(), /"block".*The run is not finished/)
  assert.equal(stop(), '', 'nothing happened since')
  propose([idea(0)])
  assert.match(pilot('next').out, /DISCOVER: the last look/)
  // A new session asks again without having looked: the look is repeated, and not for ever.
  assert.match(pilot('next').out, /DISCOVER: nothing was handed in for this look yet/)
  assert.match(pilot('next').out, /here it is again/)
  assert.match(pilot('next').out, /STOP: the look was asked for three times[\s\S]*Best entries:\n- \w{8} Polite alpha/)
  assert.equal(r.run('status', '--porcelain'), '')
  assert.equal(stop(), '')
}))
test('installed: the mode assisted does what was accepted before the start, and the owner can halt it', () => using(CODE, (r) => {
  const { pilot, propose, open } = setUp(r, { mode: 'assisted' })
  const id = /added +(\w{8}).*new feature/.exec(propose([idea(0), idea(1, { type: 'new feature', instead: 'nothing', evidence: [idea(1).evidence[0], { absent: 'welcome' }] })]))[1]
  assert.match(pilot('start').out, /STOP: no accepted entry is left/)
  r.node('.ai-kit/discover.mjs', ['accept', id])
  assert.match(pilot('start').out, /Polite beta/)
  assert.equal(open(), id)
  pilot('halt')
  assert.match(pilot('next').out, /STOP: the owner halted it[\s\S]*Left open/)
}))
