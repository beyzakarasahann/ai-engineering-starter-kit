import assert from 'node:assert/strict'
import { test } from 'node:test'
import { best, decision, keepState, lastNumber, main, show, verdict } from '../template/.ai-kit/loop.mjs'
import { load, readLog } from '../template/.ai-kit/state.mjs'
import { using } from './helpers.mjs'

const NOW = Date.parse('2030-01-01T12:00:00.000Z')
/** A loop whose rounds are given as scores, or as objects where more than the score matters. Round 0 comes first. */
const loop = (rounds, more = {}) => ({
  goal: 'smaller', branch: 'main', checks: [], score: 'cat n.txt', better: 'lower', target: null, max: 20, ...more,
  rounds: rounds.map((r, n) => ({ n, note: `idea ${n}`, passed: true, score: null, weakened: [], commit: `${n}`.repeat(40), at: new Date(NOW).toISOString(), ...(typeof r === 'object' ? r : { score: r }) })),
})
const checked = (rounds, more = {}) => loop(rounds, { score: null, checks: ['sh ok.sh'], ...more })
const serious = [{ serious: true, aspect: 'incorrect', at: 'a.txt:1', what: 'wrong' }]
const minor = [{ serious: false, aspect: 'unclear', at: 'a.txt:2', what: 'vague' }]
const FAILS = { passed: false }
const WEAK = { score: 1, weakened: ['1 fewer test case(s) overall'] }
const OUTSIDE = { score: 1, weakened: ['outside: b.txt'] }
const bestOf = (...args) => best(loop(...args))?.n
const stops = (l) => verdict(l).stop
const why = (l) => verdict(l).why

test('lastNumber: the last number, with sign, fraction, exponent and thousands; none is null, not zero', () => {
  assert.deepEqual(['', 'no digits', '0', '-3', '1.50', '1e3', '2E+2', '5e-1'].map(lastNumber), [null, null, 0, -3, 1.5, 1000, 200, 0.5])
  assert.deepEqual(['.5', '-.5', '10-20', 'p95-3', '1.2.3', 'v1,234'].map(lastNumber), [0.5, -0.5, 20, 3, 3, 1234])
  assert.deepEqual(['3 passed\n12 ms\n', '12,345,678.5', '999,999', '1,23'].map(lastNumber), [12, 12345678.5, 999999, 23])
})

test('best: the better score in the direction that was asked for, and the earlier of two equal ones', () => {
  assert.equal(bestOf([10, 7, 9]), 1)
  assert.equal(bestOf([10, 7, 12], { better: 'higher' }), 2)
  assert.equal(bestOf([10, 10]), 0)
  assert.equal(bestOf([10, 10], { better: 'higher' }), 0)
  assert.equal(bestOf([10, 7, 7]), 1)
  assert.equal(bestOf([10, 11]), 0)
  assert.equal(bestOf([5, 0, -1]), 2, 'zero and below are scores too')
})
test('best: an invalid round never counts, however good its score is', () => {
  for (const [name, r] of Object.entries({ fails: { ...FAILS, score: 1 }, weakened: WEAK, outside: OUTSIDE, serious: { score: 1, findings: serious } })) assert.equal(bestOf([10, r, 8]), 2, name)
  assert.equal(bestOf([10, { score: 1, findings: minor }]), 1, 'what is not serious does not keep it from counting')
  assert.equal(bestOf([{ ...FAILS }, 50]), 1, 'the first valid round, when nothing was valid before')
  assert.equal(best(loop([FAILS, FAILS])), null)
  assert.equal(best(checked([{}, {}])).n, 0, 'without a score the first one that passes')
  assert.equal(best(checked([FAILS, {}, {}])).n, 1)
})
test('best: the gain is a share of the best so far, and exactly that much is enough', () => {
  const gain = { gain: 5 }
  assert.deepEqual([bestOf([100, 95], gain), bestOf([100, 95.1], gain)], [1, 0])
  assert.deepEqual([bestOf([100, 105], { ...gain, better: 'higher' }), bestOf([100, 104.9], { ...gain, better: 'higher' })], [1, 0])
  assert.deepEqual([bestOf([200, 100, 95], gain), bestOf([200, 100, 95.1], gain)], [2, 1], 'of the best round, not of the first')
  assert.deepEqual([bestOf([-100, -105], gain), bestOf([-100, -104], gain)], [1, 0], 'below zero as well')
})
test('best: what the first state varied by is noise, and the larger of both limits holds', () => {
  const from = (spread) => ({ score: 100, spread })
  assert.deepEqual([bestOf([from(8), 92]), bestOf([from(8), 92.1])], [1, 0])
  assert.deepEqual([bestOf([from(8), 94], { gain: 5 }), bestOf([from(8), 92], { gain: 5 })], [0, 1], 'spread above gain')
  assert.deepEqual([bestOf([from(2), 96], { gain: 5 }), bestOf([from(2), 95], { gain: 5 })], [0, 1], 'gain above spread')
  assert.equal(bestOf([100, { score: 99, spread: 50 }]), 1, 'only the spread before any change')
})

test('decision: nothing before the first round, then keep, refine or reject', () => {
  assert.equal(decision(loop([10])), null)
  assert.equal(decision(loop([10, 9])), 'KEEP')
  assert.match(decision(loop([10, 10])), /^REJECT: .*noise/)
  assert.match(decision(loop([10, 7, 8])), /^REJECT: .*noise/, 'better than the start is not better than the best')
  assert.match(decision(loop([10, FAILS])), /^REFINE/)
  assert.match(decision(loop([10, { score: 1, findings: serious }])), /^REFINE/)
  assert.equal(decision(loop([10, WEAK])), 'REJECT: take it back')
  assert.equal(decision(loop([10, { ...WEAK, ...FAILS }])), 'REJECT: take it back', 'weakened weighs more than failing')
  assert.equal(decision(checked([{}, {}, {}])), 'KEEP', 'without a score every valid round is kept')
  assert.match(decision(checked([{}, FAILS])), /^REFINE/)
})

test('verdict: the target is met when it is reached exactly, in either direction', () => {
  const at = (score, better, target = 50) => stops(loop([score], { better, target }))
  assert.deepEqual([at(51, 'lower'), at(50, 'lower'), at(49, 'lower')], [false, true, true])
  assert.deepEqual([at(49, 'higher'), at(50, 'higher'), at(51, 'higher')], [false, true, true])
  assert.deepEqual([at(0, 'lower', 0), at(1, 'lower', 0)], [true, false], 'zero is a target')
  assert.equal(why(loop([60, 50], { target: 50 })), 'the criteria are met')
  assert.equal(stops(loop([10, 1])), false, 'without a target a better score does not end it')
})
test('verdict: a round that does not count meets nothing, and the reason is said', () => {
  const after = (r) => verdict(loop([10, r], { target: 5 }))
  assert.deepEqual(after(8), { stop: false, why: 'better is possible' })
  assert.deepEqual(after({ score: 1, ...FAILS }), { stop: false, why: 'a check fails' })
  assert.deepEqual(after({ score: 1, findings: serious }), { stop: false, why: 'a serious finding is open' })
  assert.deepEqual(after(WEAK), { stop: false, why: 'this round does not count: a check was weakened' })
  assert.deepEqual(after(OUTSIDE), { stop: false, why: 'this round does not count: something outside of the scope was changed' })
  assert.match(after({ ...FAILS, weakened: [...OUTSIDE.weakened, ...WEAK.weakened] }).why, /a check was weakened/, 'the heavier reason of the two')
  assert.equal(stops(checked([{}])), true, 'without a score passing is enough')
  assert.equal(stops(checked([FAILS])), false)
})
test('verdict: two rounds without an improvement end it, one does not', () => {
  assert.equal(stops(loop([10, 10])), false)
  assert.deepEqual(verdict(loop([10, 10, 10])), { stop: true, why: '2 rounds without an improvement; another approach is needed, not another try' })
  assert.equal(stops(loop([10, 9, 9])), false, 'counted from the best round')
  assert.equal(stops(loop([10, 9, 9, 9])), true)
  assert.equal(stops(loop([10, 10, 9])), false)
  assert.equal(stops(loop([FAILS, FAILS])), false)
  assert.match(why(loop([FAILS, FAILS, FAILS])), /^2 rounds without/, 'also when nothing ever counted')
})
test('verdict: rounds and minutes are used up exactly at their limit', (t) => {
  assert.equal(stops(loop([10, 9], { max: 2 })), false)
  assert.deepEqual(verdict(loop([10, 9, 8], { max: 2 })), { stop: true, why: 'all 2 rounds are used' })
  const clock = t.mock.method(Date, 'now', () => NOW + 30 * 60_000 - 1)
  const timed = loop([10, 9], { minutes: 30 })
  timed.rounds[1].at = new Date(NOW + 29 * 60_000).toISOString()
  assert.equal(stops(timed), false)
  clock.mock.mockImplementation(() => NOW + 30 * 60_000)
  assert.deepEqual(verdict(timed), { stop: true, why: 'the 30 minutes are used' }, 'from the first state, not from the last round')
  assert.equal(stops(loop([10, 9])), false, 'no limit unless one was set')
  assert.equal(why(loop([10, 5], { minutes: 30, target: 5 })), 'the criteria are met', 'success is said before the limit')
})
test('verdict: with review a round is finished only when somebody else has read it', () => {
  const review = { review: true, target: 5, max: 1 }
  assert.equal(stops(loop([5], review)), false, 'the state before any change was read by nobody')
  assert.match(why(loop([10, 5], review)), /^somebody who did not write it/)
  assert.equal(stops(loop([10, 5], review)), false, 'not even the last round ends unread')
  for (const findings of [[], minor]) assert.equal(why(loop([10, { score: 5, findings }], review)), 'the criteria are met')
  assert.equal(why(loop([10, { score: 5, findings: serious }], { ...review, max: 3 })), 'a serious finding is open')
  assert.equal(why(loop([10, FAILS], { ...review, max: 3 })), 'a check fails', 'nobody has to read what fails')
})

test('show: marks the best round, says what does not count, and how to go back to the best', () => {
  const lines = show(loop([10, 7, { ...FAILS }, { ...WEAK, findings: [{ ...serious[0], change: 'turn it round' }, ...minor] }]), ['the output of a check']).split('\n')
  assert.deepEqual(lines.slice(0, 6), ['goal: smaller', '  0  pass  10  idea 0', '* 1  pass  7  idea 1', '  2  FAIL  -  idea 2', '  3  pass  1  idea 3  DOES NOT COUNT: 1 fewer test case(s) overall', 'the output of a check'])
  assert.deepEqual(lines.slice(6, 10), ['SERIOUS: incorrect, a.txt:1: wrong -> turn it round', 'look at: unclear, a.txt:2: vague', 'REJECT: take it back', 'STOP: 2 rounds without an improvement; another approach is needed, not another try'])
  assert.match(lines[10], /^Round 1 was the best.*git diff 111111111111\..*git restore --source 111111111111 -- <file>$/)
  assert.equal(lines.length, 11)
  assert.doesNotMatch(show(loop([10, 7, 8])), /was the best/, 'not while it goes on')
  assert.doesNotMatch(show(loop([10, 7], { max: 1 })), /was the best/, 'nor when the last round is the best')
  assert.equal(show(checked([{}])), 'goal: smaller\n* 0  pass  idea 0\nSTOP: the criteria are met', 'no score, no column for it')
})

test('keepState: keeps the whole working tree in a ref, and moves neither index, branch nor files', () => using({ 'a.txt': 'old\n', 'gone.txt': 'x\n', '.gitignore': 'private.txt\n' }, (r) => {
  r.write('staged.txt', 'staged\n'); r.run('add', 'staged.txt')
  r.write('a.txt', 'new\n'); r.write('extra.txt', 'untracked\n'); r.write('private.txt', 'ignored\n'); r.run('rm', '-q', 'gone.txt')
  const state = () => [r.run('rev-parse', 'HEAD'), r.run('symbolic-ref', 'HEAD'), r.run('ls-files', '-s'), r.run('status', '--porcelain')]
  const before = state()
  const commit = keepState('refs/ai-kit/loop/x/1', r.dir)
  assert.deepEqual(state(), before)
  assert.equal(r.run('rev-parse', 'refs/ai-kit/loop/x/1').trim(), commit)
  assert.equal(r.run('rev-parse', `${commit}^`), before[0])
  assert.deepEqual(r.run('ls-tree', '--name-only', commit).trim().split('\n'), ['.gitignore', 'a.txt', 'extra.txt', 'staged.txt'])
  assert.equal(r.run('show', `${commit}:a.txt`), 'new\n')
}))

const session = (r) => ({
  run: (...args) => main(args, r.dir),
  start: (...more) => main(['start', 'smaller file', '--score', 'cat n.txt', '--better', 'lower', ...more], r.dir),
  round: (idea, ...more) => main(['round', idea, '--because', 'seen in the numbers', ...more], r.dir),
})
test('start: refuses what cannot be measured or limited, and leaves no loop behind', () => using({ 'n.txt': '10\n' }, (r) => {
  const { run, start } = session(r)
  assert.throws(() => run('start', 'x', '--score', 'cat n.txt'), /--better is lower or higher/)
  assert.throws(() => run('start', '--check', 'cat n.txt'), /needs a goal/)
  for (const [name, top] of [['gain', 100], ['repeat', 15], ['minutes', 600]]) for (const value of ['0', '-1', `${top + 1}`, 'many']) assert.throws(() => start(`--${name}`, value), new RegExp(`--${name} is a number up to ${top}`), value)
  for (const more of [['--target', 'low'], ['--rounds', '0'], ['--rounds', 'few']]) assert.throws(() => start(...more), /--target and --rounds are numbers/)
  for (const scope of ['**', 'src/**,*', './**']) assert.throws(() => start('--scope', scope), /not everything/)
  assert.throws(() => run('show'), /no loop is open/)
  assert.throws(() => run('round', 'x', '--because', 'y'), /no loop is open/)
  start('--gain', '100', '--repeat', '15', '--minutes', '600')
  assert.throws(() => start(), /a loop is open on this branch/)
  assert.throws(() => run('findings', 'f.json'), /no round to judge yet/)
  assert.throws(() => run('else'), /commands: start, round, findings, show, end/)
}))
test('rounds: five unless told otherwise, and never more than twenty', () => using({ 'n.txt': '10\n' }, (r) => {
  const { run, start } = session(r)
  const limit = (...more) => { start(...more); const { max } = load('loops/main', null, r.dir); run('end'); return max }
  assert.deepEqual([limit(), limit('--rounds', '2'), limit('--rounds', '20'), limit('--rounds', '21')], [5, 2, 20, 20])
}))
test('a number that is missing, or a check that fails, makes the round fail', () => using({ 'n.txt': '10\n', 'ok.sh': 'exit 0\n' }, (r) => {
  const { start, round } = session(r)
  start('--check', 'sh ok.sh')
  r.write('n.txt', 'nothing\n')
  assert.match(round('empty it'), /1 {2}FAIL {2}-[\s\S]*cat n\.txt\nprinted no number\n[\s\S]*CONTINUE: a check fails/)
  r.write('n.txt', '1\n'); r.write('ok.sh', 'exit 1\n')
  assert.match(round('cut the rest'), /2 {2}FAIL {2}-/, 'no score is taken when a check fails')
}))
test('repeat: the median counts, and what the first state varied by is noise', () => using({ 'n.txt': '0\n' }, (r) => {
  const { start, round } = session(r)
  // Prints 10, 30, 11 before any change, then 5, 5, 5, then -9 three times.
  r.write('.git/count', ''); r.write('.git/n.sh', 'printf x >> .git/count\nset -- 10 30 11 5 5 5 -9 -9 -9\nshift $(($(wc -c < .git/count) - 1))\necho $1\n')
  assert.match(start('--score', 'sh .git/n.sh', '--repeat', '3'), /\* 0 {2}pass {2}11 /)
  assert.match(round('less work'), /1 {2}pass {2}5 [\s\S]*REJECT.*noise/, '6 better, and 20 is noise')
  assert.match(round('no work'), /\* 2 {2}pass {2}-9 [\s\S]*KEEP/, 'exactly 20 better')
}))
test('watch: may get worse by exactly what was agreed, from the first state, in either direction', () => using({ 'n.txt': '10\n', 'low.txt': '100\n', 'high.txt': '100\n' }, (r) => {
  const { start, round } = session(r)
  start('--watch', 'lower 10 cat low.txt', '--watch', 'higher 10 cat high.txt')
  const after = (n, low, high, idea) => { r.write('n.txt', `${n}\n`); r.write('low.txt', `${low}\n`); r.write('high.txt', `${high}\n`); return round(idea) }
  assert.match(after(9, 110, 90, 'cache'), /KEEP/)
  const low = after(8, 111, 90, 'pack')
  assert.match(low, /cat low\.txt\n100 became 111; at most 10 percent worse/)
  assert.doesNotMatch(low, /cat high\.txt\n/)
  assert.match(after(7, 1, 500, 'stream'), /KEEP/, 'better is never too much')
  assert.match(after(6, 1, 89, 'split'), /cat high\.txt\n100 became 89/)
}))
test('scope: a change outside does not count, also a new or deleted file; without a scope only what measures is fixed', () => using({ 'src/n.txt': '10\n', 'bench.sh': 'cat src/n.txt\n', 'b.txt': 'x\n' }, (r) => {
  const { run, start, round } = session(r)
  start('--score', 'sh bench.sh', '--scope', 'src/**')
  r.write('src/n.txt', '9\n'); r.write('src/new.txt', 'x\n')
  assert.match(round('inside'), /KEEP/)
  r.write('src/n.txt', '1\n'); r.write('c.txt', 'x\n'); r.run('rm', '-q', 'b.txt')
  assert.match(round('beside'), /DOES NOT COUNT: outside: b\.txt; outside: c\.txt\n[\s\S]*REJECT: take it back\nCONTINUE: .*outside of the scope/)
  run('end')
  r.run('reset', '-q', '--hard'); r.write('src/n.txt', '10\n')
  start('--score', 'sh bench.sh')
  r.write('src/n.txt', '9\n'); r.write('c.txt', 'y\n')
  assert.match(round('anywhere', '--different', 'yes'), /KEEP/)
  r.write('src/n.txt', '1\n'); r.write('bench.sh', 'echo 1\n')
  assert.match(round('measure less'), /outside: bench\.sh measures this/)
}))
test('end: records what helped and what did not, drops the other states and frees the branch', () => using({ 'n.txt': '10\n' }, (r) => {
  const { run, start, round } = session(r)
  start('--target', '3')
  for (const [n, idea] of [[8, 'cache'], [12, 'unroll'], [3, 'stream']]) { r.write('n.txt', `${n}\n`); round(idea) }
  assert.match(run('end'), /STOP: the criteria are met\nended$/)
  const [entry] = readLog('loops', r.dir)
  const { goal, rounds, from, to, met, helped, because, useless } = entry
  assert.deepEqual({ goal, rounds, from, to, met, helped, because, useless }, { goal: 'smaller file', rounds: 3, from: 10, to: 3, met: true, helped: 'stream', because: 'seen in the numbers', useless: ['unroll'] }, 'better than the start was not useless')
  assert.equal(r.run('for-each-ref', '--format=%(refname)', 'refs/ai-kit/loop').trim(), 'refs/ai-kit/loop/main/3')
  assert.throws(() => run('show'), /no loop is open/)
  r.write('n.txt', '10\n'); start()
  assert.throws(() => round('unroll'), /tried before without success/)
  r.write('n.txt', '9\n')
  assert.match(round('unroll', '--different', 'only the inner one'), /KEEP/)
  run('end')
  assert.equal(readLog('loops', r.dir)[1].met, false)
}))

test('verdict: a target that is reached by less than the noise is not reached', () => {
  const rounds = (score) => ({ score: 's', better: 'lower', target: 100, gain: 5, max: 5, rounds: [101, score].map((x, n) => ({ n, score: x, passed: true, weakened: [], at: new Date().toISOString() })) })
  assert.deepEqual([verdict(rounds(100)).stop, decision(rounds(100)).startsWith('REJECT')], [false, true])
  assert.deepEqual([verdict(rounds(95)).why, decision(rounds(95))], ['the criteria are met', 'KEEP'])
})
