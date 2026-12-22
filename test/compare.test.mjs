import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASPECTS, METRICS, REVIEW, chance, judgement, median, table, weigh } from '../template/.ai-kit/compare.mjs'

const near = (x, y, within = 1e-6) => assert.ok(Math.abs(x - y) <= within, `${x} is not ${y}`)
const times = (n, x) => Array(n).fill(x)
/** n runs; a list gives each run its own value, anything else is the same in all of them. */
const runs = (n, values) => Array.from({ length: n }, (_, i) => Object.fromEntries(Object.entries({ correct: 1, ...values }).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v])))
const pair = (x, y, { n = 5, ...o } = {}) => weigh(runs(n, x), runs(n, y), { paired: true, ...o })
const measure = (r, name) => r.metrics.find((m) => m.name === name)
const word = (r, name) => measure(r, name)?.word
/** Values with which a measure is clearly better, whatever its direction. */
const good = (m) => (METRICS[m].up ? 1 : 0)
const bad = (m) => 1 - good(m)
const HARD = ['correct', 'accepted', 'asked']
const COSTS = ['minutes', 'tokens', 'lines', 'given', 'context']

test('median: the middle by size, the mean of two, and the list stays as it was', () => {
  const list = [10, 9, 2]
  assert.equal(median(list), 9)
  assert.deepEqual(list, [10, 9, 2])
  assert.equal(median([100, 1, 4, 2]), 3)
  assert.equal(median([7]), 7)
})

test('chance, paired: exact share of the sign patterns, equal pairs left out', () => {
  assert.equal(chance([1, 1, 1], [0, 0, 0], true), 1 / 8)
  assert.equal(chance([0, 0, 0], [1, 1, 1], true), 1 / 8)
  assert.equal(chance([2, 1, 1], [0, 0, 2], true), 3 / 8) // 2, 1, -1: three of eight patterns reach 2
  assert.equal(chance([1, 1, 1, 5], [0, 0, 0, 5], true), 1 / 8)
  assert.equal(chance([3, 4], [3, 4], true), 1)
  assert.equal(chance([0.1, 0.2, 0], [0, 0, 0.3], true), 5 / 8) // as with 1, 2, -3: rounding of fractions loses no tie
})
test('chance, paired: exact up to 14 differences, the normal curve from 15', () => {
  assert.equal(chance(times(14, 1), times(14, 0), true), 1 / 2 ** 14)
  assert.equal(chance(times(20, 1), [...times(14, 0), ...times(6, 1)], true), 1 / 2 ** 14)
  near(chance(times(15, 1), times(15, 0), true), 5.38e-5, 1e-6)
  const won = (k) => chance([...times(k, 1), ...times(16 - k, 0)], [...times(k, 0), ...times(16 - k, 1)], true)
  near(won(8), 0.5)
  near(won(10), 0.1586553)
  near(won(12), 0.0227501)
  near(won(4), 0.0227501)
})
test('chance, unpaired: exact share of the ways to divide the runs', () => {
  assert.equal(chance([1, 1, 1], [0, 0, 0], false), 1 / 20)
  assert.equal(chance([0, 0, 0], [1, 1, 1], false), 1 / 20)
  assert.equal(chance([5, 6], [1, 2, 3], false), 1 / 10)
  assert.equal(chance([2, 4], [1, 3], false), 2 / 6)
  assert.equal(chance([1, 2], [5, 6, 9], false), 1 / 10) // the side that is behind is counted in its own direction
  assert.equal(chance([1, 1], [1, 1], false), 1)
})
test('chance, unpaired: exact up to 16 runs, drawn from 17, the same every time', () => {
  assert.equal(chance(times(8, 1), times(8, 0), false), 1 / 12870)
  assert.ok(chance(times(9, 1), times(8, 0), false) < 0.001)
  assert.equal(chance(times(9, 1), times(8, 1), false), 1)
  const [a, b] = [times(5, [1, 3]).flat(), times(5, [0, 2]).flat()]
  assert.equal(chance(a, b, false), chance(a, b, false))
  for (const p of [chance(a, b, false), chance(b, a, false)]) assert.ok(p > 0.015 && p < 0.05, `${p}`)
})

test('measures: which way is better, what counts as a share and what as a cost', () => {
  const up = ['correct', 'accepted', 'first', 'quality', 'upkeep', 'value', 'creativity']
  const share = ['correct', 'accepted', 'first', 'quality']
  assert.deepEqual(Object.keys(METRICS).sort(), [...up, 'asked', 'corrections', 'tries', ...COSTS].sort())
  for (const m of Object.keys(METRICS)) {
    assert.equal(word(pair({ [m]: 3 }, { [m]: 1 }), m), up.includes(m) ? 'better' : 'worse', m)
    // 0.04 apart is nothing for a share, and much for something that is counted
    const r = weigh(runs(5, { [m]: 0.1 }), runs(5, { [m]: 0.06 }))
    assert.equal(word(r, m) === 'same', share.includes(m), m)
  }
})
test('measures: the weight decides what a gain may cost', () => {
  const weights = { correct: 5, accepted: 4, first: 3, quality: 3, asked: 3, corrections: 2, tries: 2, upkeep: 2, value: 2, creativity: 1 }
  for (const [m, w] of Object.entries(weights)) {
    const at = (minutes) => pair({ [m]: good(m), minutes: 20 }, { [m]: bad(m), minutes: 10 }, { priorities: { minutes } })
    assert.equal(at(w).verdict, 'equivalent', m)
    assert.equal(at(w).why, 'what was won is not worth what it costs')
    assert.equal(at(w - 0.5).verdict, 'improved', m)
    assert.equal(at(w - 0.5).why, `${m} got better, for more minutes`)
  }
  for (const m of COSTS) {
    const at = (first) => pair({ first: 1, [m]: 20 }, { first: 0, [m]: 10 }, { priorities: { first } })
    assert.deepEqual([at(1).verdict, at(1).why], ['equivalent', 'what was won is not worth what it costs'], m)
    assert.deepEqual([at(1.5).verdict, at(1.5).why], ['improved', `first got better, for more ${m}`], m)
  }
})

test('a difference: 0.05 of a share and a tenth of anything else are still none', () => {
  const first = (x) => word(weigh(runs(5, { first: x }), runs(5, { first: 0 })), 'first')
  assert.deepEqual([first(0.05), first(0.051)], ['same', 'better'])
  const minutes = (x) => word(pair({ minutes: x }, { minutes: 100 }), 'minutes')
  assert.deepEqual([89, 90, 110, 111].map(minutes), ['better', 'same', 'same', 'worse'])
  assert.equal(word(pair({ corrections: 0.01 }, { corrections: 0 }), 'corrections'), 'worse')
})
test('a difference: three tasks at least, and no more chance than allowed', () => {
  const first = (n, o) => word(pair({ first: 1 }, { first: 0 }, { n, ...o }), 'first')
  assert.deepEqual([first(3), first(4)], ['unclear', 'better']) // 1/8 and 1/16 against 0.1
  assert.deepEqual([first(3, { maxChance: 0.125 }), first(3, { maxChance: 0.124 })], ['better', 'unclear'])
  assert.equal(first(2, { maxChance: 1 }), 'unclear')
})
test('no difference: needs enough tasks, five unless said otherwise', () => {
  const same = (n, o) => pair({}, {}, { n, ...o })
  assert.deepEqual([word(same(5), 'correct'), word(same(4), 'correct')], ['same', 'unclear'])
  assert.deepEqual([word(same(6, { minPairs: 7 }), 'correct'), word(same(7, { minPairs: 7 }), 'correct')], ['unclear', 'same'])
  assert.deepEqual([same(5).verdict, same(4).verdict], ['equivalent', 'inconclusive'])
  assert.equal(same(4).why, '4 tasks on each side do not settle correct')
})
test('no difference: shares that differ in more than a fifth of the paired tasks are not equal', () => {
  const [one, two] = [[0.9, 1, 1, 1, 1], [0.9, 1, 1, 1, 1.1]]
  assert.equal(word(pair({ first: one }, { first: 1 }), 'first'), 'same')
  assert.equal(word(pair({ first: two }, { first: 1 }), 'first'), 'unclear')
  assert.equal(word(weigh(runs(5, { first: two }), runs(5, { first: 1 })), 'first'), 'same') // no pairs, nothing to compare one by one
  assert.equal(word(pair({ tries: two }, { tries: 1 }), 'tries'), 'same') // counted, not a share
})
test('unpaired is the default, and pairs are compared task by task', () => {
  const [a, b] = [runs(4, { minutes: [10, 20, 30, 40] }), runs(4, { minutes: [12, 24, 36, 48] })]
  assert.equal(word(weigh(a, b), 'minutes'), 'unclear')
  assert.equal(word(weigh(a, b, { paired: true }), 'minutes'), 'better')
})

test('missing numbers: only what both sides measured counts', () => {
  const a = runs(6, { minutes: [1, 1, 1, 1, undefined, NaN], tokens: 5, lines: null })
  const b = runs(6, { minutes: [undefined, 9, 9, 9, 9, 9], lines: 3 })
  const paired = weigh(a, b, { paired: true })
  assert.deepEqual([measure(paired, 'minutes').n, measure(paired, 'minutes').without], [3, 9])
  assert.equal(measure(weigh(a, b), 'minutes').n, 4)
  assert.deepEqual(paired.metrics.map((m) => m.name), ['correct', 'minutes'])
  assert.equal(weigh(runs(7, {}), runs(5, {})).pairs, 5)
})
test('what comes back: rounded numbers and nothing internal', () => {
  assert.deepEqual(pair({ minutes: 10.126 }, { minutes: 20 }).metrics[1], { name: 'minutes', with: 10.13, without: 20, n: 5, word: 'better', chance: 0.03 })
})

test('verdict: without knowing whether the results are right there is none', () => {
  const only = (m) => weigh(times(5, { [m]: good(m), first: 1 }), times(5, { [m]: good(m), first: 0 }), { paired: true })
  assert.equal(only('asked').verdict, 'inconclusive')
  assert.equal(only('asked').why, 'nobody measured whether the results are right')
  assert.deepEqual([only('correct').verdict, only('accepted').verdict], ['improved', 'improved'])
  assert.equal(weigh([], []).verdict, 'inconclusive')
})
test('verdict: nothing pays for a hard measure, whatever the priorities say', () => {
  for (const m of HARD) {
    const others = Object.keys(METRICS).filter((x) => x !== m && x !== 'correct')
    const all = (of) => Object.fromEntries(others.map((x) => [x, of(x)]))
    for (const priorities of [{}, { [m]: 0, first: 10 }]) {
      const r = pair({ ...all(good), [m]: bad(m) }, { ...all(bad), [m]: good(m) }, { priorities })
      assert.deepEqual([r.verdict, r.why], ['worse', `${m} got worse, and nothing pays for that`])
    }
  }
})
test('verdict: a soft measure may be paid with, as long as more is won than lost', () => {
  const r = pair({ first: 1, corrections: 1 }, { first: 0, corrections: 0 })
  assert.deepEqual([r.verdict, r.why], ['improved', 'first got better'])
  const back = pair({ first: 0, corrections: 0 }, { first: 1, corrections: 1 })
  assert.deepEqual([back.verdict, back.why], ['worse', 'first got worse'])
  assert.equal(pair({ first: 1, corrections: 1 }, { first: 0, corrections: 0 }, { priorities: { corrections: 4 } }).verdict, 'worse')
})
test('verdict: a priority of 0 leaves a soft measure out', () => {
  const r = pair({ first: 0 }, { first: 1 }, { priorities: { first: 0 } })
  assert.equal(measure(r, 'first'), undefined)
  assert.equal(r.verdict, 'equivalent')
})
test('verdict: a gain does not hide that a hard measure may have got worse', () => {
  const asked = (x, y) => pair({ first: 1, asked: x }, { first: 0, asked: y })
  const r = asked([1, 0, 0, 0, 0], 0)
  assert.deepEqual([r.verdict, r.why], ['inconclusive', 'first got better, but asked may have got worse'])
  assert.equal(asked(0, [1, 0, 0, 0, 0]).verdict, 'improved') // in doubt, but not for the worse
  assert.equal(pair({ first: 1 }, { first: 0 }, { n: 4 }).verdict, 'improved') // too few to call correct the same, but no loss seen
  assert.equal(pair({ first: 1, correct: 0.96 }, { first: 0, correct: 1 }, { n: 4 }).verdict, 'improved') // a loss too small to count
  assert.equal(pair({ first: 1, corrections: [1, 0, 0, 0, 0] }, { first: 0, corrections: 0 }).verdict, 'improved') // not a hard one
})
test('verdict: an open outcome is no equality, an open cost does not matter', () => {
  const some = [1, 0, 0, 0, 0]
  const r = pair({ corrections: some, minutes: 1 }, { corrections: 0, minutes: 9 })
  assert.deepEqual([r.verdict, r.why], ['inconclusive', '5 tasks on each side do not settle corrections'])
  assert.equal(pair({ minutes: some }, { minutes: 0 }).verdict, 'equivalent')
})
test('verdict: costs decide only when the outcome is the same, and wrong stays wrong', () => {
  const cheap = pair({ correct: 0.8, minutes: 1 }, { correct: 0.8, minutes: 9 })
  assert.deepEqual([cheap.verdict, cheap.why], ['improved', 'as good, for less minutes'])
  const dear = pair({ correct: 0.8, minutes: 9 }, { correct: 0.8, minutes: 1 })
  assert.deepEqual([dear.verdict, dear.why], ['equivalent', 'no difference in the result, for more minutes'])
  const even = pair({ correct: 0.8, minutes: 9, tokens: 1 }, { correct: 0.8, minutes: 1, tokens: 9 })
  assert.deepEqual([even.verdict, even.why], ['equivalent', 'no difference in the result'])
  assert.equal(pair({ first: 0, minutes: 1 }, { first: 1, minutes: 9 }, { priorities: { minutes: 10 } }).verdict, 'worse')
})
test('verdict: says when the tasks may have been too easy', () => {
  const easy = /both sides got everything right, so the tasks may be too easy/
  assert.match(pair({ accepted: 1 }, { accepted: 1 }).why, easy)
  assert.match(pair({ minutes: 1 }, { minutes: 9 }).why, easy)
  assert.doesNotMatch(pair({ accepted: 0 }, { accepted: 0 }).why, easy)
  for (const [x, y] of [[0.96, 1], [1, 0.96]]) {
    const r = weigh(runs(5, { correct: x }), runs(5, { correct: y }))
    assert.deepEqual([r.verdict, r.why], ['equivalent', 'no difference in the result'])
  }
})

test('table: one line for each measure, chance only where there is a difference to doubt', () => {
  const r = pair({ first: 1, asked: [1, 0, 0, 0, 0], corrections: 1, minutes: 95 }, { first: 0, asked: 0, corrections: 0, minutes: 100 })
  assert.equal(table(r), [
    '  correct: 1 with it, 1 without, same',
    '  first: 1 with it, 0 without, better (by chance in 3 of 100)',
    '  asked: 0.2 with it, 0 without, unclear (by chance in 50 of 100)',
    '  corrections: 1 with it, 0 without, worse (by chance in 3 of 100)',
    '  minutes: 95 with it, 100 without, same',
  ].join('\n'))
  assert.equal(table(pair({}, {}, { n: 2 })), '  correct: 1 with it, 1 without, unclear')
  assert.equal(table({ metrics: [] }), '')
})

const finding = (more = {}) => ({ aspect: 'incorrect', at: 'src/a.js:3', what: 'adds twice', ...more })
const judged = (more = {}) => judgement({ by: 'a reviewer', findings: [], ...more })

test('judgement: refuses one without a judge or a list, and shows the form', () => {
  for (const d of [undefined, null, {}, { findings: [] }, { by: ' ', findings: [] }, { by: 3, findings: [] }, { by: 'a reviewer' }, { by: 'a reviewer', findings: 'none' }]) {
    assert.throws(() => judgement(d), (e) => e.message === `a judgement is ${REVIEW}`)
  }
  for (const a of ASPECTS) assert.ok(REVIEW.includes(a), a)
})
test('judgement: refuses the author as judge', () => {
  for (const by of ['me', 'Self', 'AUTHOR', 'optimizer', ' the author ']) assert.throws(() => judged({ by }), /whoever wrote it does not judge it/)
  for (const by of ['acme', 'a fellow author', 'the author of another module']) assert.equal(judged({ by }).by, by)
})
test('judgement: refuses a finding of an unknown kind, without a place or without a content', () => {
  for (const f of [finding({ aspect: 'ugly' }), finding({ aspect: undefined }), null]) assert.throws(() => judged({ findings: [finding(), f] }), /"aspect" is one of: incorrect, /)
  for (const f of [finding({ at: '' }), finding({ at: undefined }), finding({ what: ' ' }), finding({ what: 7 })]) assert.throws(() => judged({ findings: [finding(), f] }), /needs "at" and "what"/)
  assert.equal(judged({ findings: ASPECTS.map((aspect) => finding({ aspect })) }).findings.length, 9)
})
test('judgement: keeps what is known, cut to a length', () => {
  const long = 'x'.repeat(400)
  const r = judged({ by: long, extra: 1, findings: [finding({ at: long, what: long, change: long, serious: 'yes', extra: 1 }), finding({ change: ' ', serious: true })] })
  assert.deepEqual(Object.keys(r).sort(), ['by', 'findings', 'quality', 'ratings'])
  assert.equal(r.by.length, 80)
  assert.deepEqual(r.findings, [
    { aspect: 'incorrect', serious: false, at: 'x'.repeat(200), what: 'x'.repeat(300), change: 'x'.repeat(300) },
    { aspect: 'incorrect', serious: true, at: 'src/a.js:3', what: 'adds twice' },
  ])
})
test('judgement: ratings from 1 to 5 of the three judged measures, the rest is dropped', () => {
  assert.deepEqual(judged({ ratings: { upkeep: 1, value: 5, creativity: 3, correct: 5 } }).ratings, { upkeep: 1, value: 5, creativity: 3 })
  assert.deepEqual(judged({ ratings: { upkeep: 0.9, value: 5.1, creativity: null } }).ratings, {})
  assert.deepEqual(judged().ratings, {})
})
test('judgement: quality falls by 0.4 for a serious finding and 0.1 for another, never below 0', () => {
  const quality = (serious, light) => judged({ findings: [...times(serious, finding({ serious: true })), ...times(light, finding())] }).quality
  assert.equal(quality(0, 0), 1)
  near(quality(0, 1), 0.9)
  near(quality(1, 0), 0.6)
  near(quality(2, 1), 0.1)
  assert.equal(quality(3, 0), 0)
})
test('judgement: twelve findings count, and a bad one after them is refused all the same', () => {
  const many = judged({ findings: [...times(12, finding()), finding({ what: 'the thirteenth', serious: true })] })
  assert.equal(many.findings.length, 12)
  assert.ok(many.findings.every((f) => f.what === 'adds twice'))
  assert.throws(() => judged({ findings: [...times(12, finding()), finding({ at: '' })] }), /needs "at" and "what"/)
})

test('weigh: a gain and a loss of the same weight are no equality, and 0.05 is none wherever it lies', () => {
  const five = (o) => Array.from({ length: 5 }, () => ({ correct: 1, accepted: 1, ...o }))
  const r = weigh(five({ first: 1, quality: 0, minutes: 1 }), five({ first: 0, quality: 1, minutes: 9 }), { paired: true })
  assert.deepEqual([r.verdict, /first got better and quality worse/.test(r.why)], ['inconclusive', true])
  for (const [a, b] of [[0.95, 1], [0.85, 0.9], [0.45, 0.5]]) assert.notEqual(weigh(five({ correct: a }), five({ correct: b }), { paired: true }).verdict, 'worse')
})
