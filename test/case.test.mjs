import assert from 'node:assert/strict'
import { test } from 'node:test'
import { badSource, gaps, main, show } from '../template/.ai-kit/case.mjs'
import { load, readLog, save, shortId } from '../template/.ai-kit/state.mjs'
import { using } from './helpers.mjs'

const claim = (n, more = {}) => ({ n, text: `text ${n}`, predicts: `sign ${n}`, ...more })
const seen = (n, side, source = 'a query') => ({ claim: n, side, text: `${side} ${n}`, source })
const view = (by, n, why) => ({ by, claim: n, why })
const record = (more = {}) => ({ id: 'abc', question: 'why?', claims: [claim(1), claim(2)], evidence: [], views: [], ...more })
/** Claim 1 is supported and its rival tested: enough for medium confidence, and not for high. */
const tested = [seen(1, 'for'), seen(2, 'against')]
const last = (c) => show(c).split('\n').at(-1)

test('case badSource: a cited line exists; anything else is a description', () => using({ 'src/a.py': 'one\ntwo\nthree', 'app/[id]/@x-y.b.ts': 'one' }, (r) => {
  const bad = (source) => badSource(source, r.dir)
  for (const none of [undefined, null, '']) assert.match(bad(none), /needs --source/)
  for (const fine of ['src/a.py:1', 'src/a.py:3', 'src/a.py:2-3', 'app/[id]/@x-y.b.ts:1']) assert.equal(bad(fine), null, fine)
  assert.equal(bad('src/a.py:4'), 'src/a.py has no line 4')
  assert.equal(bad('src/a.py:10'), 'src/a.py has no line 10')
  assert.equal(bad('src/a.py:4-5'), 'src/a.py has no line 4')
  assert.equal(bad('app/[id]/@x-y.b.ts:2'), 'app/[id]/@x-y.b.ts has no line 2')
  assert.equal(bad('src/gone.py:1'), 'src/gone.py does not exist')
  for (const described of ['npm test', 'src/gone.py', 'see src/gone.py:1', 'src/gone.py:1 and more', 'src/gone.py:x', 'localhost:99']) assert.equal(bad(described), null, described)
}))

test('case gaps: an answer needs a rival, evidence for it, and every rival tested', () => {
  assert.deepEqual(gaps(record({ evidence: tested }), 1), [])
  assert.deepEqual(gaps(record({ evidence: tested }), 3), ['there is no claim 3'], 'nothing else is said about a claim that is not there')
  assert.deepEqual(gaps(record({ claims: [claim(1)], evidence: [seen(1, 'for')] }), 1), ['only one explanation was considered; name the strongest rival'])
  assert.deepEqual(gaps(record({ evidence: [seen(2, 'for')] }), 1), ['claim 1 has no evidence for it'], 'evidence for the rival is not evidence for it')
  assert.deepEqual(gaps(record({ evidence: [seen(1, 'for')] }), 1), ['claim 2 was never tested: sign 2'])
  assert.deepEqual(gaps(record({ evidence: [seen(1, 'for'), seen(2, 'for')] }), 1), [], 'either side is a test at medium confidence')
  assert.deepEqual(gaps(record({ claims: [claim(1), claim(2), claim(3), claim(4)], evidence: [seen(1, 'for'), seen(3, 'against')] }), 1),
    ['claim 2 was never tested: sign 2', 'claim 4 was never tested: sign 4'])
  assert.deepEqual(gaps(record(), 1), ['claim 1 has no evidence for it', 'claim 2 was never tested: sign 2'])
})

test('case gaps: evidence against the answer has to be explained, and only explained', () => {
  const c = record({ evidence: [...tested, seen(1, 'against')] })
  assert.deepEqual(gaps(c, 1), ['claim 1 has evidence against it; explain that with --why'])
  assert.deepEqual(gaps(c, 1, { why: 'measured wrongly' }), [])
  assert.deepEqual(gaps(record({ evidence: [seen(1, 'against'), seen(2, 'against')] }), 1, { why: 'x' }), ['claim 1 has no evidence for it'], 'a reason does not replace evidence')
})

test('case gaps: high confidence needs two different sources and evidence against each tested rival', () => {
  const high = (evidence, more) => gaps(record({ evidence, ...more }), 1, { confidence: 'high' })
  const sources = 'high confidence needs two separate sources'
  assert.deepEqual(high(tested), [sources])
  assert.deepEqual(high([...tested, seen(1, 'for')]), [sources], 'the same source twice is one source')
  assert.deepEqual(high([...tested, seen(2, 'for', 'other')]), [sources], 'a source for the rival does not count')
  assert.deepEqual(gaps(record({ evidence: [...tested, seen(1, 'against', 'other')] }), 1, { confidence: 'high', why: 'x' }), [sources], 'neither does one against it')
  assert.deepEqual(high([...tested, seen(1, 'for', 'other')]), [])
  const two = [seen(1, 'for'), seen(1, 'for', 'other')]
  assert.deepEqual(high([...two, seen(2, 'for')]), ['high confidence needs evidence against claim 2'])
  assert.deepEqual(high(two), ['claim 2 was never tested: sign 2'], 'an untested rival is named once')
  assert.deepEqual(high([...two, seen(2, 'against')], { claims: [claim(1), claim(2), claim(3)] }), ['claim 3 was never tested: sign 3'])
  for (const confidence of ['medium', undefined]) assert.deepEqual(gaps(record({ evidence: [seen(1, 'for'), seen(2, 'for')] }), 1, { confidence }), [])
})

test('case gaps: a majority that believes something else has to be answered; half of them not', () => {
  const others = (...views) => gaps(record({ evidence: tested, views }), 1)
  assert.deepEqual(others(view('a', 1), view('b', 1), view('c', 2)), [])
  assert.deepEqual(others(view('a', 1), view('b', 2)), [], 'exactly half')
  assert.deepEqual(others(view('a', 2), view('b', 1), view('c', 2)), ['a, c believe another claim; answer their reason with --why'])
  assert.deepEqual(others(view('a', 2)), ['a believe another claim; answer their reason with --why'])
  assert.deepEqual(gaps(record({ evidence: tested, views: [view('a', 2)] }), 1, { why: 'ruled out' }), [])
})

test('case show: claims with their own evidence, views and the decision', () => {
  const c = record({
    claims: [claim(1), claim(2, { by: 'a1' })],
    evidence: [seen(2, 'against', 'log'), seen(1, 'for', 'src/a.py:1')],
    views: [view('a1', 2, 'looks like it'), view('a2', 1)],
  })
  const lines = ['case abc: why?', '1. text 1', '   predicts: sign 1', '   + for 1  [src/a.py:1]', '2. text 2 (a1)', '   predicts: sign 2', '   - against 2  [log]', 'a1 believes 2: looks like it', 'a2 believes 1']
  assert.equal(show(c), [...lines, 'next: decide, or look for what would disprove the leading claim'].join('\n'))
  assert.equal(show({ ...c, decision: { claim: 1, confidence: 'high', why: 'noon' } }), [...lines, 'decided: claim 1, confidence high - noon'].join('\n'))
  assert.equal(last({ ...c, decision: { claim: 1, confidence: 'low' } }), 'decided: claim 1, confidence low')
})

test('case show: the next step is a rival, then the untested claims, then the decision', () => {
  const rival = 'next: name a rival explanation with a different prediction'
  assert.equal(last(record({ claims: [] })), rival)
  assert.equal(last(record({ claims: [claim(1)] })), rival)
  assert.equal(last(record()), 'next: test what tells them apart - claim 1: sign 1; claim 2: sign 2')
  assert.equal(last(record({ evidence: [seen(1, 'against')] })), 'next: test what tells them apart - claim 2: sign 2')
  assert.equal(last(record({ evidence: tested })), 'next: decide, or look for what would disprove the leading claim')
  assert.equal(last(record({ claims: [claim(1)], decision: { claim: 1, confidence: 'low' } })), 'decided: claim 1, confidence low', 'a decided case asks for nothing more')
})

test('case main: what is recorded, and what is refused without being recorded', () => using({ 'a.txt': 'one' }, (r) => {
  const run = (...args) => main(args, r.dir)
  const now = () => { const all = load('cases', null, r.dir); return all.cases[all.current] }
  assert.equal(run('list'), 'no cases')
  assert.throws(() => run('open'), /what is the question/)
  assert.throws(() => run('claim', 'x', '--predicts', 'y'), /no open case/)
  assert.match(run('open', 'why', 'so?'), /^case \w{8}: why so\?\nnext: name a rival/)
  assert.throws(() => run('claim', 'no prediction'), /--predicts/)
  assert.throws(() => run('claim', '--predicts', 'no text'), /--predicts/)
  run('claim', 'time', 'zone', '--predicts', 'late only', '--by', 'a1')
  run('claim', 'rounding', '--predicts', 'cents')
  assert.deepEqual(now().claims, [{ n: 1, text: 'time zone', predicts: 'late only', by: 'a1' }, { n: 2, text: 'rounding', predicts: 'cents' }])

  for (const wrong of [['3', 'for', 'x'], ['0', 'for', 'x'], ['1', 'maybe', 'x'], ['1', 'for']]) assert.throws(() => run('evidence', ...wrong, '--source', 'log'), /usage: evidence/, wrong.join(' '))
  assert.throws(() => run('evidence', '1', 'for', 'x'), /needs --source/)
  assert.throws(() => run('evidence', '1', 'for', 'x', '--source', 'a.txt:2'), /a\.txt has no line 2/)
  assert.deepEqual(now().evidence, [])
  run('evidence', '1', 'for', 'seen', 'late', '--source', 'a.txt:1')
  run('evidence', '2', 'against', 'whole euros', '--source', 'log')
  assert.deepEqual(now().evidence, [{ claim: 1, side: 'for', text: 'seen late', source: 'a.txt:1' }, { claim: 2, side: 'against', text: 'whole euros', source: 'log' }])

  assert.throws(() => run('view'), /usage: view/)
  assert.throws(() => run('view', 'a1', '3'), /usage: view/)
  run('view', 'a1', '2', '--why', 'first'); run('view', 'a2', '1'); run('view', 'a1', '1', '--why', 'second')
  assert.deepEqual(now().views, [{ by: 'a2', claim: 1 }, { by: 'a1', claim: 1, why: 'second' }], 'a reader has one view, the latest')
  assert.throws(() => run('nonsense'), /commands: open/)
}))

test('case main: deciding refuses with code 1, keeps the case open, and closes it once', () => using({ 'a.txt': 'one' }, (r) => {
  const run = (...args) => main(args, r.dir)
  run('open', 'q'); run('claim', 'c', '--predicts', 'p')
  for (const wrong of [[], ['--confidence', 'certain']]) assert.throws(() => run('decide', '1', ...wrong), /low, medium or high/)
  for (const confidence of ['medium', 'high']) {
    const refused = run('decide', '1', '--confidence', confidence)
    assert.equal(refused.code, 1)
    assert.match(refused.text, /^not decided:\n- only one explanation.*\n- claim 1 has no evidence for it/)
  }
  assert.deepEqual(run('decide', '2', '--confidence', 'low'), { text: 'not decided:\n- there is no claim 2', code: 1 }, 'a guess is still about a claim')
  assert.match(run('list'), /^\w{8} {2}open {2}q$/)
  assert.deepEqual(readLog('decisions', r.dir), [])
  assert.match(run('decide', '1', '--confidence', 'low', '--why', 'a hunch'), /decided: claim 1, confidence low - a hunch$/)
  const [{ at, case: id, ...logged }, ...more] = readLog('decisions', r.dir)
  assert.deepEqual([logged, more], [{ confidence: 'low', claims: 1, evidence: 0, views: 0 }, []])
  assert.equal(run('list'), `${id}  decided  q`)
  for (const late of [['claim', 'x', '--predicts', 'y'], ['evidence', '1', 'for', 'x', '--source', 'log'], ['view', 'a', '1'], ['decide', '1', '--confidence', 'low']]) assert.throws(() => run(...late), /is decided/, late[0])
  assert.match(run('show'), /decided: claim 1/)
}))

test('case main: --case reaches an earlier case, and the newest stays the current one', () => using({ 'a.txt': 'one' }, (r) => {
  const run = (...args) => main(args, r.dir)
  const first = /^case (\w+)/.exec(run('open', 'first'))[1]
  run('open', 'second')
  assert.match(run('claim', 'c', '--predicts', 'p', '--case', first), /: first\n1\. c/)
  assert.match(run('show'), /: second\nnext/)
  assert.match(run('show', '--case', first), /: first\n1\. c/)
  assert.throws(() => run('show', '--case', 'gone'), /no open case/)
}))

test('case main: fifty cases are kept, and the oldest makes room', (t) => using({ 'a.txt': 'one' }, (r) => {
  t.mock.method(Date, 'now', () => 1) // The id depends on the time; a fixed one gives the same id in every run.
  const ids = (count) => {
    const cases = Object.fromEntries(Array.from({ length: count }, (_, i) => [`old${i}`, record({ id: `old${i}` })]))
    save('cases', { current: null, cases }, r.dir)
    main(['open', 'new'], r.dir)
    return Object.keys(load('cases', null, r.dir).cases)
  }
  const full = ids(49)
  assert.deepEqual([full.length, full[0]], [50, 'old0'])
  const over = ids(50)
  assert.deepEqual([over.length, over[0], over.at(-1)], [50, 'old1', full.at(-1)])
}))

test('case: a source names lines that exist, from the first to the last', () => using({ 'a.txt': 'one\ntwo\n' }, (r) => {
  assert.deepEqual(['a.txt:1', 'a.txt:2', 'a.txt:1-2'].map((s) => badSource(s, r.dir)), [null, null, null])
  for (const s of ['a.txt:0', 'a.txt:3', 'a.txt:1-9', 'a.txt:2-1']) assert.match(badSource(s, r.dir) ?? 'accepted', /^a\.txt has no line/, s)
}))
test('case: the oldest is dropped, also when the new id has only digits', () => using({ 'a.txt': '1\n' }, (r) => {
  const cases = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`a${String(i).padStart(7, '0')}`, { id: `a${String(i).padStart(7, '0')}`, question: 'q', at: new Date(1e12 + (50 - i) * 1000).toISOString(), claims: [], evidence: [], views: [] }]))
  save('cases', { current: null, cases }, r.dir)
  let n = 0
  while (!/^[1-9]\d{7}$/.test(shortId(`q${2e12 + n}`))) n++
  const now = Date.now
  Date.now = () => 2e12 + n
  try { assert.match(main(['open', 'q'], r.dir), /^case [1-9]\d{7}: q/) } finally { Date.now = now }
  const left = load('cases', null, r.dir).cases
  assert.deepEqual([Object.keys(left).length, !!left.a0000049, !!left.a0000048], [50, false, true])
}))
