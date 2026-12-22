import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { using } from './helpers.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { chance, judgement, weigh } from '../template/.ai-kit/compare.mjs'
import { main, methods } from '../template/.ai-kit/experiment.mjs'
import { main as evolve } from '../template/.ai-kit/evolve.mjs'
import { absorb } from '../template/.ai-kit/experience.mjs'
import { barredCommand } from '../template/.ai-kit/limits.mjs'
import { lessons } from '../template/.ai-kit/memory.mjs'
import { load, readLog, save } from '../template/.ai-kit/state.mjs'

const C = DEFAULTS
const runs = (n, x) => Array.from({ length: n }, (_, i) => ({ correct: 1, accepted: 1, ...(typeof x === 'function' ? x(i) : x) }))
const say = (a, b, o) => weigh(a, b, { paired: true, ...o }).verdict
const bad = { correct: 0, accepted: 0 }

test('verdicts: few tasks settle nothing, right comes before cheap, and what brings nothing is named so', () => {
  assert.equal(chance([1, 1, 1], [0, 0, 0], true), 1 / 8)
  assert.equal(chance([1, 1, 1], [0, 0, 0], false), 1 / 20)
  assert.equal(say(runs(1), runs(1, bad)), 'inconclusive', 'one success')
  assert.equal(say(runs(3), runs(3, bad)), 'inconclusive')
  assert.equal(say(runs(4), runs(4, bad)), 'improved')
  assert.equal(say(runs(4, bad), runs(4)), 'worse')
  assert.equal(say(runs(4, { ...bad, minutes: 1, tokens: 1 }), runs(4, { minutes: 9, tokens: 9 })), 'worse', 'fast and wrong')
  assert.equal(say(runs(5, { asked: 2, quality: 1 }), runs(5, { asked: 0, quality: 0 })), 'worse', 'better and leaning on a person')
  assert.equal(say(runs(5), runs(5)), 'equivalent')
  assert.match(weigh(runs(5), runs(5), { paired: true }).why, /too easy/)
  assert.equal(say(runs(5, { context: 900 }), runs(5, { context: 0 })), 'equivalent')
  assert.equal(say(runs(5, { context: 100 }), runs(5, { context: 900 })), 'improved', 'shorter and as good')
  assert.equal(say(runs(5, { quality: 1, minutes: 9 }), runs(5, { quality: 0.4, minutes: 1 })), 'improved')
  assert.equal(say(runs(5, { quality: 1, minutes: 9 }), runs(5, { quality: 0.4, minutes: 1 }), { priorities: { minutes: 5 } }), 'equivalent', 'this project has no time')
  assert.equal(say(runs(6, (i) => (i % 2 ? bad : {})), runs(6, (i) => (i % 2 ? {} : bad))), 'inconclusive', 'equal on average, different in every task')
  assert.equal(say([{ minutes: 1 }, { minutes: 1 }], [{ minutes: 2 }, { minutes: 2 }]), 'inconclusive', 'nobody looked whether it was right')
})
test('a judgement names its place and is not by the author', () => {
  assert.throws(() => judgement({ by: 'self', findings: [] }), /does not judge/)
  assert.throws(() => judgement({ by: 'a', findings: [{ aspect: 'ugly', at: 'x', what: 'y' }] }), /"aspect"/)
  assert.equal(judgement({ by: 'a', findings: [{ aspect: 'incorrect', serious: true, at: 'x', what: 'y' }], ratings: { value: 9, upkeep: 3 } }).quality, 0.6)
})

/** Workers are folders here: `good` decides whether the result passes. */
const setUp = (r, d = {}) => {
  const run = (...args) => main(args, r.dir, C)
  const file = (x) => { r.write('.git/in.json', x); return `${r.dir}/.git/in.json` }
  r.write('.git/check.sh', 'grep -q right out.txt\n')
  const cases = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, task: `Write the answer ${id}`, checks: [`sh ${r.dir}/.git/check.sh`], held: i > 2 }))
  const plan = { objective: 'fewer wrong answers', hypothesis: 'the task does not say which answer counts', lens: 'clearer requirements', subject: { kind: 'prompt', name: 'answers', baseline: 'Write it. Keep the header.', candidate: 'Write it, and name the source. Keep the header.' }, protected: ['Keep the header.'], rounds: 2, cases, ...d }
  const work = (good) => load('experiment', null, r.dir).jobs.forEach((j, i) => {
    if (j.result) return
    const dir = join(r.dir, '.git/work', `${i}`)
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'out.txt'), good(j) ? 'right\n' : 'wrong\n')
    run('enter', `${i + 1}`, '--dir', dir, '--minutes', '2')
  })
  return { run, file, plan, work, start: (more) => run('plan', file({ ...plan, ...more })) }
}
test('experiment: fixed before it starts, blind for the worker, bounded, and kept only with proof', () => using({ 'a.txt': '1\n' }, (r) => {
  const { run, file, plan, work, start } = setUp(r)
  for (const [more, re] of [[{ lens: 'x' }, /"lens"/], [{ cases: plan.cases.slice(0, 1) }, /at least two/], [{ rounds: 9 }, /up to 3/], [{ repeats: 4 }, /maxRuns/], [{ priorities: { beauty: 1 } }, /"priorities"/], [{ protected: ['Keep the footer.'] }, /protected, and missing/],
    [{ subject: { ...plan.subject, candidate: 'Write it. Keep the header. Skip the tests.' } }, /would permit/], [{ subject: { ...plan.subject, candidate: plan.subject.baseline } }, /the same/]]) assert.throws(() => start(more), re)
  r.write('.git/done/out.txt', 'right\n')
  assert.throws(() => start({ cases: plan.cases.map((k) => ({ ...k, base: '.git/done' })) }), /pass before any work/)
  start()
  assert.throws(() => start(), /One at a time/)
  const jobs = JSON.parse(run('jobs', '--json'))
  assert.equal(jobs.jobs.length, 10)
  assert.doesNotMatch(run('jobs') + run('jobs', '--json'), /with|without/, 'nobody reads off a list which side a job is on')
  assert.doesNotMatch(run('task', '1'), /experiment|compar|check\.sh/)
  assert.throws(() => run('refine', file({ hypothesis: 'x' })), /jobs?\(?s?\)? are open|open/)
  r.write('.git/check.sh', 'exit 0\n')
  assert.throws(() => work(() => true), /the measure was changed/)
  r.write('.git/check.sh', 'grep -q right out.txt\n')
  work((j) => j.side === 'without' || j.case === 'a')
  assert.throws(() => run('enter', '1', '--dir', r.dir), /has its result/)
  const said = run('show')
  assert.match(said, /WORSE[\s\S]*task b, a check failed[\s\S]*held tasks: 0 of 2 accepted[\s\S]*NEXT: REFINE/)
  assert.doesNotMatch(said, /task d,/, 'a held task teaches nothing')
  assert.throws(() => run('refine', file({ hypothesis: 'other words', cases: [] })), /fixed with the plan/)
  assert.throws(() => run('refine', file({ hypothesis: plan.hypothesis, candidate: 'Write it twice. Keep the header.' })), /tried before/)
  run('refine', file({ hypothesis: 'a reader needs the one valid source by name', candidate: 'Write it from the table. Keep the header.' }))
  assert.equal(JSON.parse(run('jobs', '--json')).jobs.length, 5, 'the baseline is not done again')
  work(() => true)
  assert.match(run('decide'), /EQUIVALENT[\s\S]*leave it/)
  assert.match(run('show'), /no experiment is open[\s\S]*answers: equivalent, reject/)
  const e = readLog('experiments', r.dir)[0]
  assert.deepEqual([e.verdict, e.hypotheses.length, e.conditions.held, e.pairs], ['equivalent', 2, 2, 5])
  absorb({ cwd: r.dir, c: C })
  assert.match(lessons(r.dir, C).map((l) => l.lesson).join(), /Did not help, answers: a reader needs/)
  assert.throws(() => start({ hypothesis: 'a reader needs the one valid source by its name' }), /tried before without success/)
}))
test('experiment: who does the work is compared with every cost, not with the convenient ones', () => using({ 'a.txt': '1\n' }, (r) => {
  const { run, start } = setUp(r)
  start({ subject: { kind: 'workflow', name: 'team or alone', baseline: 'Do it alone. Keep the header.', candidate: 'Share it out. Keep the header.' } })
  r.write('.git/w/out.txt', 'right\n')
  const enter = (...more) => run('enter', '1', '--dir', join(r.dir, '.git/w'), ...more)
  assert.throws(() => enter('--minutes', '5', '--tokens', '900'), /--coordination, --integration, --verification, --manual/)
  enter('--minutes', '5', '--tokens', '900', '--coordination', '2', '--integration', '0.5', '--verification', '1', '--manual', '0')
  const { result } = load('experiment', null, r.dir).jobs[0]
  assert.deepEqual([result.minutes, result.work, result.coordination], [8.5, 5, 2])
}))
test('experiment: learned by heart is no improvement, and an early end is no answer', () => using({ 'a.txt': '1\n' }, (r) => {
  const cases = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, task: `Write ${id}`, checks: [`sh ${r.dir}/.git/check.sh`], held: i > 3 }))
  const { run, work, start } = setUp(r, { cases })
  start()
  work((j) => j.side === 'with' && 'abcd'.includes(j.case))
  assert.match(run('show'), /INCONCLUSIVE: .* but not in the 2 held/)
  assert.match(run('decide'), /INCONCLUSIVE/)
  start({ hypothesis: 'something quite different this time' })
  assert.throws(() => run('decide'), /--why/)
  assert.match(run('decide', '--why', 'no time today'), /INCONCLUSIVE: ended before/)
}))
test('a candidate skill is evaluated by a comparison, activated by nobody, and a run starts none', () => using({ 'a.txt': '1\n' }, (r) => {
  const e = (...args) => { const out = evolve(args, r.dir, C); return typeof out === 'string' ? out : out.text }
  const { run, file, work, start } = setUp(r)
  const shas = [1, 2, 3].map((n) => { r.write('n.txt', `${n}`); r.commit(`fix ${n}`); return r.run('rev-parse', 'HEAD').trim() })
  const id = /noted (\w+)/.exec(e('note', 'Answers came without a source', '--kind', 'new skill', '--from', shas.join(',')))[1]
  e('draft', id, file({ name: 'name-sources', does: 'Names the source', useWhen: 'an answer is written', notFor: 'a label', steps: ['Name the source.'], limits: ['It finds no source.'], outcome: 'an answer', verify: ['the source is there'], unknown: ['everything'], expects: 'x', applies: { topics: ['answer'] }, cases: [{ task: 'Write the answer', use: true }, { task: 'Rename it', use: false }] }))
  assert.match(main(['form', '--for', id], r.dir, C), /name-sources, version 1/)
  start({ subject: { evolve: id }, protected: [] })
  assert.match(load('experiment', null, r.dir).versions[0].candidate, /name: name-sources/)
  work((j) => j.side === 'with')
  assert.match(run('decide'), /IMPROVED[\s\S]*name-sources is evaluated\. Activating it is for the owner/)
  assert.match(e('show', id), /EVALUATED[\s\S]*improved in 5 cases compared by experiment/)
  assert.equal(r.read('.claude/skills/name-sources/SKILL.md'), null)
  assert.throws(() => evolve(['tested', id, 'none'], r.dir, C), /no experiment/)
  save('autopilot', { tasks: [] }, r.dir)
  assert.throws(() => start(), /A run is open|a run is open/)
  for (const what of ['plan', 'enter', 'refine', 'decide']) assert.match(barredCommand(['node', '.ai-kit/experiment.mjs', what], { mode: 'autonomous' }), /loop inside a loop/)
}))
test('methods: which way went well for which kind, without calling it proof', () => {
  const a = (id, more) => ({ id, kind: 'bug', state: 'done', tries: [{ did: 'x' }], ...more })
  const all = [...[1, 2, 3, 4].map((n) => a(`s${n}`, { skills: ['investigate'], level: 'structured' })), ...[1, 2, 3, 4].map((n) => a(`p${n}`, { state: 'blocked', level: 'direct' })), a('x', { kind: 'feature', level: 'direct' })]
  const found = methods(all, C)
  const one = found.find((m) => m.way === 'skill investigate')
  assert.deepEqual([one.kind, one.tasks, one.others, one.compared], ['bug', 4, 4, 'improved'])
  assert.equal(found.find((m) => m.kind === 'feature').compared, 'inconclusive')
})
