import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { about, complexity, meeting, quality, snapshotOf, trend } from '../template/.ai-kit/quality.mjs'

const measure = (files, commits) => quality({ paths: Object.keys(files), text: (p) => files[p] ?? '' }, commits, { c: DEFAULTS })
const commit = (subject, ...files) => ({ commit: 'abc1234', subject, repair: /^fix/.test(subject), files })
const times = (n, ...args) => Array(n).fill(commit(...args))

// hot: 6 changes, 2 repairs, 3 branches, heat 20. far: 5 changes, 2 repairs, heat 9. calm: 2 changes, heat 2.
const FILES = { 'src/hot.js': 'if (a) {}\nif (b && c) {}\nx', 'api/far.js': 'y', 'src/calm.js': 'x', 'src/once.js': 'x', 'test/calm.test.js': 'calm' }
const LOG = [
  ...times(2, 'fix: total', 'src/hot.js', 'api/far.js'), commit('feat: a', 'src/hot.js', 'api/far.js'), commit('feat: b', 'src/hot.js', 'api/far.js', 'test/calm.test.js'),
  ...times(2, 'feat: c', 'src/hot.js'), commit('feat: d', 'api/far.js'), ...times(2, 'feat: e', 'src/calm.js'), commit('feat: f', 'src/once.js'),
]
const Q = measure(FILES, LOG)

test('complexity: counts every place where the code can go two ways', () => {
  for (const word of ['if', 'elif', 'for', 'while', 'case', 'when', 'catch', 'except', 'match']) assert.equal(complexity(`${word} x`), 1, word)
  assert.equal(complexity('a && b || c'), 2)
  assert.equal(complexity('a ? b : c'), 1)
  assert.equal(complexity('if (a) {\n} else if (b && c) {\n}'), 3)
})
test('complexity: words that only contain a keyword, optional chaining and plain code count nothing', () => {
  for (const text of ['', 'const x = 1', 'notify(format, whenever, matches)', 'showcase(rematch)', 'a?.b?.c', 'a & b | c', 'else {}']) assert.equal(complexity(text), 0, text)
})

test('snapshot: share of repairs, summed heat, hot files without a test, first pass', () => {
  const { at, ...rest } = snapshotOf(Q, { first: 0.75 })
  assert.match(at, /^\d{4}-\d\d-\d\d$/)
  assert.deepEqual(rest, { repairShare: 0.2, heat: 31, untestedHot: 2, firstPass: 0.75 })
})
test('snapshot: only the ten hottest files count', () => {
  const names = Array.from({ length: 12 }, (_, i) => `src/part${String.fromCharCode(97 + i)}.js`)
  // Changed 2 to 13 times without a branch or a repair, so the heat of a file is its number of changes.
  const q = measure(Object.fromEntries(names.map((n) => [n, 'x'])), names.flatMap((n, i) => times(i + 2, 'feat: x', n)))
  assert.equal(q.hot.length, 12)
  const s = snapshotOf(q, { first: null })
  assert.equal(s.heat, 85, '4 + 5 + ... + 13, without the 2 and the 3')
  assert.equal(s.untestedHot, 10)
})
test('snapshot: a project without commits or runs has a share of zero and no first pass', () => {
  const { at, ...rest } = snapshotOf(measure({}, []), { first: null })
  assert.deepEqual(rest, { repairShare: 0, heat: 0, untestedHot: 0, firstPass: null })
})

const BEFORE = { at: '2026-01-02', repairShare: 0.5, heat: 40, untestedHot: 3, firstPass: 0.25 }
const NOW = { at: '2026-02-03', repairShare: 0.204, heat: 31, untestedHot: 2, firstPass: 0.75 }
test('trend: says from what to what, since the earlier measurement', () => {
  assert.equal(trend(BEFORE, NOW), 'since 2026-01-02: repairs among commits 50% -> 20%; heat of the top ten 40 -> 31; of those without a test 3 -> 2; first full check passed 25% -> 75%')
})
test('trend: nothing to compare with is said, not invented', () => {
  assert.equal(trend(undefined, NOW), 'no earlier measurement to compare with')
})
test('trend: the first full check is left out when one side has no runs, but zero is a result', () => {
  for (const [a, b] of [[null, 0.75], [0.25, null], [null, null]]) {
    const text = trend({ ...BEFORE, firstPass: a }, { ...NOW, firstPass: b })
    assert.match(text, /without a test 3 -> 2$/, `${a} -> ${b}`)
  }
  assert.match(trend({ ...BEFORE, firstPass: 0 }, NOW), /first full check passed 0% -> 75%$/)
  assert.match(trend(BEFORE, { ...NOW, firstPass: 0 }), /first full check passed 25% -> 0%$/)
})

test('about: numbers, rank, missing tests and the distant partner, from either side', () => {
  assert.equal(about('src/hot.js', Q), [
    'src/hot.js: 6 changes, 2 of them repairs, 5 without a test; 3 lines, 3 branches; rank 1 of 3',
    'tests that name it: none',
    'usually changes together with: api/far.js (80%)',
  ].join('\n'))
  assert.equal(about('api/far.js', Q), [
    'api/far.js: 5 changes, 2 of them repairs, 4 without a test; 1 lines, 0 branches; rank 2 of 3',
    'tests that name it: none',
    'usually changes together with: src/hot.js (80%)',
  ].join('\n'))
})
test('about: a file without partners gets no line about them, and its test is named', () => {
  assert.equal(about('src/calm.js', Q), 'src/calm.js: 2 changes, 0 of them repairs, 2 without a test; 1 lines, 0 branches; rank 3 of 3\ntests that name it: test/calm.test.js')
})
test('about: a file changed once, or never seen, has no numbers', () => {
  for (const path of ['src/once.js', 'src/unknown.js']) assert.equal(about(path, Q), `${path}: changed at most once in 180 days`)
})
test('about: names at most six tests', () => {
  const tests = [1, 2, 3, 4, 5, 6, 7].map((n) => `test/busy${n}.test.js`)
  const q = measure({ 'src/busy.js': 'x', ...Object.fromEntries(tests.map((t) => [t, ''])) }, times(2, 'feat: x', 'src/busy.js'))
  assert.equal(q.hot[0].tests.length, 7)
  assert.equal(about('src/busy.js', q).split('\n')[1], `tests that name it: ${tests.slice(0, 6).join(', ')}`)
})
test('pairs: only what changes together without saying so is hidden', () => {
  const pair = (text, commits) => measure({ 'src/a.js': text, 'api/b.js': 'x', ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`lib/c${n}.js`, 'x'])) }, commits).coupled.find((p) => p.a === 'api/b.js' && p.b === 'src/a.js')
  const together = times(4, 'feat: x', 'src/a.js', 'api/b.js')
  assert.equal(pair('x', together).hidden, true)
  for (const text of ["import { x } from '../api/b.js'", "const b = require('../api/b')", 'from api.b import x']) assert.equal(pair(text, together).hidden, false, text)
  assert.equal(pair('// see api/b.js', together).hidden, true, 'a remark loads nothing')
  assert.equal(pair("import { x } from '../api/ab.js'", together).hidden, true, 'another file')
  const sweep = pair('x', times(4, 'fix: review', 'src/a.js', 'api/b.js', ...[1, 2, 3, 4, 5].map((n) => `lib/c${n}.js`)))
  assert.deepEqual([sweep.together, sweep.hidden], [4, false], 'a sweep is no sign, and team.mjs still sees the pair')
})
test('where repairs meet: the function most of them changed, or nothing', () => {
  const hunk = (at, line) => `\x01\n@@ -3 +3 @@ ${at}\n-old\n+new\n`.replace('-old', `-${line}`)
  assert.deepEqual(meeting([1, 2, 3].map(() => hunk('export function judge(line) {', '  return 1')).join('')), { name: 'judge', times: 3 })
  assert.deepEqual(meeting([1, 2, 3].map(() => hunk('function above() {', 'export const judge = 1')).join('')), { name: 'judge', times: 3 }, 'a changed definition is not the one above it')
  assert.equal(meeting(['a', 'b', 'c'].map((n) => hunk(`function ${n}() {`, '  x')).join('')), null, 'scattered')
  assert.equal(meeting(`${hunk('function a() {', '  x')}${hunk('function a() {', '  x').slice(1)}${hunk('function a() {', '  x').slice(1)}`), null, 'three places of one repair are one repair')
  assert.equal(meeting(''), null)
})
