// Answers that sounded surer than they were. Each case here was once accepted, and an independent review found it.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { refusals } from '../template/.ai-kit/backlog.mjs'
import { chance, weigh } from '../template/.ai-kit/compare.mjs'
import { main as experiment } from '../template/.ai-kit/experiment.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { keepState, main as loop } from '../template/.ai-kit/loop.mjs'
import { leaning, lessons, main as memory } from '../template/.ai-kit/memory.mjs'
import { main as reason } from '../template/.ai-kit/reason.mjs'
import { load, save, shortId } from '../template/.ai-kit/state.mjs'
import { using } from './helpers.mjs'

const C = DEFAULTS
const text = (r) => (typeof r === 'string' ? r : r.text)
test('chance: three tasks without a spread are not certain because the other side has many', () => {
  const [a, b] = [[1, 1, 1], [...Array(10).fill(1), ...Array(4).fill(0)]]
  assert.ok(Math.abs(chance(a, b, false) - 286 / 680) < 0.02, `${chance(a, b, false)}`)
  const x = (first) => ({ correct: 1, accepted: 1, first })
  assert.notEqual(weigh(a.map(x), b.map(x)).verdict, 'improved')
})
const setUp = (r, more = {}, n = 5) => {
  const run = (...args) => experiment(args, r.dir, C)
  r.write('.git/check.sh', 'grep -q right out.txt\n')
  const cases = Array.from({ length: n }, (_, i) => ({ id: `c${i}`, task: `Write answer ${i}`, checks: [`sh ${r.dir}/.git/check.sh`] }))
  r.write('.git/in.json', { objective: 'fewer wrong answers', hypothesis: 'nothing says which one counts', lens: 'clearer requirements', subject: { kind: 'prompt', name: 'p', baseline: 'Write it.', candidate: 'Write it, name the source.' }, cases, ...more })
  const start = () => run('plan', `${r.dir}/.git/in.json`)
  const enter = (good, only = () => true, prepare = () => {}) => load('experiment', null, r.dir).jobs.forEach((j, i) => {
    if (j.result || !only(j)) return
    const dir = join(r.dir, '.git/work', `${i}`)
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'out.txt'), good(j) ? 'right\n' : 'wrong\n')
    prepare(dir, j)
    run('enter', `${i + 1}`, '--dir', dir)
  })
  return { run, start, enter, cases }
}
test('experiment: a task done three times is one task', () => using({ 'a.txt': '1' }, (r) => {
  const { start, enter, run } = setUp(r, { repeats: 3 }, 2)
  start(); enter((j) => j.side === 'with')
  assert.match(run('decide'), /^INCONCLUSIVE/)
}))
test('experiment: what was not entered cannot be left out of the answer', () => using({ 'a.txt': '1' }, (r) => {
  const { start, enter, run } = setUp(r, { minutes: 1 }, 7)
  start(); enter((j) => j.side === 'with', (j) => ['c0', 'c1', 'c2', 'c3'].includes(j.case))
  save('experiment', { ...load('experiment', null, r.dir), started: new Date(Date.now() - 120_000).toISOString() }, r.dir)
  assert.match(run('decide', '--why', 'time is up'), /^INCONCLUSIVE: 3 of 7 tasks have no complete result/)
}))
test('experiment: the command itself is sealed, and a path upwards is refused', () => using({ 'a.txt': '1' }, (r) => {
  r.write('.git/c.sh', '#!/bin/sh\ngrep -q right out.txt\n'); r.run('hash-object', '.git/c.sh')
  const cases = ['a', 'b'].map((id) => ({ id, task: 't', checks: [`${r.dir}/.git/c.sh`] }))
  const x = setUp(r, { cases })
  x.start()
  r.write('.git/c.sh', 'exit 0\n')
  assert.throws(() => x.enter(() => false), /the measure was changed/)
  x.run('decide', '--why', 'the measure was changed')
  assert.throws(() => setUp(r, { cases: cases.map((k) => ({ ...k, checks: ['node ../checks/r.mjs'] })), hypothesis: 'another reason entirely' }).start(), /by their whole path/)
}))
test('experiment: committed work has its lines, and a folder outside of a repository can be judged', () => using({ 'a.txt': '1' }, (r) => {
  const { start, enter } = setUp(r)
  start()
  enter(() => true, (j) => j.case === 'c0', (dir, j) => {
    const git = (...a) => r.run('-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a)
    writeFileSync(join(dir, 'b.txt'), '1\n'); git('init', '-q'); git('add', 'b.txt'); git('commit', '-qm', 'start')
    if (j.side === 'with') { git('add', '-A'); git('commit', '-qm', 'work') }
  })
  assert.deepEqual(load('experiment', null, r.dir).jobs.filter((j) => j.result).map((j) => j.result.lines), [1, 1])
}))
test('decision: a serious objection is not shaken off by handing in the same again', () => using({ 'src/a.js': 'export const limit = 5\n' }, (r) => {
  const run = (...a) => text(reason(a, r.dir))
  const put = (v) => { r.write('.git/d.json', v); return `${r.dir}/.git/d.json` }
  const option = (name, how) => ({ name, how, kind: 'improve', value: 3, effort: 2, risk: 'low', upkeep: 'same', against: 'it may not be enough' })
  const draft = (choice, more = {}) => put({ options: [option('one', 'rename the column in place'), option('two', 'write both columns for a month'), option('three', 'keep the name and add a view')], assumptions: [], choice, because: 'short', fails: 'old readers break', nothing: 'it stays confusing', ...more })
  run('open', 'rename a column', '--risk', 'high', '--files', 'db/migrations/1.sql')
  run('decide', draft('one'))
  const serious = put({ by: 'adviser', looked: ['correctness'], findings: [{ aspect: 'correctness', finding: 'running readers fail at once', serious: true, source: 'src/a.js:1' }] })
  assert.match(run('critique', serious), /REFINE/)
  assert.match(run('decide', draft('one')), /a serious objection stands against this approach/)
  assert.match(run('decide', draft('two')), /CRITICISE/)
  assert.throws(() => run('critique', put({ by: 'self', looked: ['correctness'], findings: [] })), /somebody else has to look/)
  r.write('.git/d.json', { by: 'adviser', looked: ['correctness'], findings: [{ aspect: 'correctness', finding: 'two writers disagree about the truth', serious: true, source: 'src/a.js:1' }] })
  assert.match(run('critique', `${r.dir}/.git/d.json`), /STOP refining/)
  assert.match(run('decide', draft('three')), /ask the owner/)
  assert.match(run('decide', draft('two', { owner: 'I accept a month of both' })), /DECIDED: two[\s\S]*Their words are your report/)
  assert.throws(() => run('show', 'nosuchid'), /no decision nosuchid/)
}))
test('ideas: something missing does not carry a quote that is not there', () => {
  const repo = { paths: ['src/a.js'], text: () => 'export const list = []\n' }
  const x = (evidence) => refusals({ title: 'Archive', type: 'bug', who: 'a reader', problem: 'Old entries stay.', solution: 'Put them away.', evidence, value: 3, impact: 3, innovation: 1, technical: 1, effort: 1, risk: 'low', files: ['src/a.js'], requirements: ['r'], criteria: [{ text: 't', check: 'npm test' }] }, repo, C).join('\n')
  assert.match(x([{ at: 'src/nothere.js:1', has: 'this stands nowhere', absent: 'archive', in: 'src/**' }, { run: 'node src/a.js', shows: 'old entry' }]), /src\/nothere\.js:1: no such file/)
})
test('memory: what stops a failure is looked through like the rest', () => using({ 'a.txt': '1' }, (r) => {
  assert.throws(() => memory(['add', 'log in before the import', '--when', 'src/a.js', '--why', 'it failed', '--stops', `login failed for anna.miller@${'example.com'}`], r.dir, C), /a mail address/)
}))
test('memory: the newer word of the owner counts, and a report of an agent does not stretch it', () => using({ 'a.txt': '1' }, (r) => {
  const say = (said, lesson, effect, when) => memory(['feedback', lesson, '--said', said, '--when', when, '--effect', effect], r.dir, C)
  save('heard', ['less of it', 'more of it'].map(shortId), r.dir)
  const at = (kind) => leaning(lessons(r.dir, C), { kind })
  say('less of it', 'Suggest less performance work', 'less', 'performance')
  assert.ok(at('performance') < 1)
  say('never said', 'Suggest less performance work', 'less', 'bug,reliability')
  assert.equal(at('bug'), 1)
  say('more of it', 'Suggest more performance work', 'more', 'performance')
  assert.ok(at('performance') > 1)
}))
test('loop: a measure behind npm is a measure, a watched number has a beginning, and a second reader adds', () => using({ 'package.json': { scripts: { bench: 'node bench.mjs' } }, 'bench.mjs': 'console.log(100)\n', 'n.txt': '1\n', 'fail.sh': 'exit 1\n' }, (r) => {
  const run = (...a) => text(loop(a, r.dir))
  run('start', 'faster', '--score', 'npm run -s bench', '--better', 'lower', '--target', '10')
  r.write('bench.mjs', 'console.log(1)\n')
  assert.match(run('round', 'less work', '--because', 'seen'), /DOES NOT COUNT: outside: bench\.mjs measures this/)
  run('end'); r.run('checkout', '-q', '.')
  run('start', 'repair it', '--check', 'sh fail.sh', '--watch', 'lower 5 cat n.txt', '--scope', '*.sh,*.txt', '--review')
  r.write('fail.sh', 'exit 0\n'); r.write('n.txt', '1000\n')
  assert.match(run('round', 'leave it out', '--because', 'seen'), /1 became 1000/)
  r.write('n.txt', '1\n')
  run('findings', (r.write('.git/f.json', { by: 'a', findings: [{ aspect: 'incorrect', serious: true, at: 'fail.sh:1', what: 'checks nothing now' }] }), `${r.dir}/.git/f.json`))
  r.write('.git/f.json', { by: 'b', findings: [] })
  assert.match(run('findings', `${r.dir}/.git/f.json`), /SERIOUS/)
}))
test('kept states hold no private file that nobody ignored', () => using({ 'a.txt': '1' }, (r) => {
  r.write('.env', 'A=1\n'); r.write('b.txt', '2\n')
  assert.deepEqual(r.run('ls-tree', '--name-only', keepState('refs/ai-kit/x', r.dir)).trim().split('\n'), ['a.txt', 'b.txt'])
}))
