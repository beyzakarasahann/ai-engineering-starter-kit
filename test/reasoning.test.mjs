import assert from 'node:assert/strict'
import { test } from 'node:test'
import { main as caseMain } from '../template/.ai-kit/case.mjs'
import { lastNumber, main as loopMain } from '../template/.ai-kit/loop.mjs'
import { using } from './helpers.mjs'

const text = (r) => (typeof r === 'string' ? r : r.text)
test('case: a conclusion needs a tested rival, real sources, and an answer to those who disagree', () => using({ 'src/a.py': 'x = 1\ny = 2\n' }, (r) => {
  const run = (...args) => caseMain(args, r.dir)
  assert.throws(() => run('show'), /no open case/)
  run('open', 'Why is the total wrong?')
  assert.throws(() => run('claim', 'rounding'), /predicts/)
  run('claim', 'rounding', '--predicts', 'errors below one cent')
  assert.match(run('decide', '1', '--confidence', 'medium').text, /only one explanation[\s\S]*no evidence/)
  run('claim', 'time zone', '--predicts', 'wrong only late in the evening', '--by', 'a1')
  assert.throws(() => run('evidence', '1', 'for', 'seen', '--source', 'src/a.py:99'), /no line 99/)
  assert.throws(() => run('evidence', '1', 'for', 'seen', '--source', 'src/gone.py:1'), /does not exist/)
  run('evidence', '1', 'for', 'differences are below a cent', '--source', 'src/a.py:2')
  assert.match(run('decide', '1', '--confidence', 'medium').text, /claim 2 was never tested: wrong only late/)
  run('evidence', '2', 'against', 'also wrong at noon', '--source', 'query on orders')
  assert.match(run('decide', '1', '--confidence', 'high').text, /two separate sources/)
  run('view', 'a1', '2'); run('view', 'a2', '2'); run('view', 'a3', '1')
  assert.match(run('decide', '1', '--confidence', 'medium').text, /a1, a2 believe another claim/)
  assert.match(run('decide', '1', '--confidence', 'medium', '--why', 'noon orders rule it out'), /decided: claim 1/)
  assert.throws(() => run('claim', 'x', '--predicts', 'y'), /is decided/)
}))
test('case: a guess can be recorded as a guess', () => using({ 'a.txt': '1' }, (r) => {
  caseMain(['open', 'q'], r.dir); caseMain(['claim', 'c', '--predicts', 'p'], r.dir)
  assert.match(caseMain(['decide', '1', '--confidence', 'low'], r.dir), /confidence low/)
}))
test('loop: measures, keeps the best round, and stops on target, on no progress and on weakened checks', () => using({ 'score.txt': '10\n', 'ok.sh': 'exit 0\n', 'test/a.test.js': "test('a', () => { assert.ok(1); assert.ok(2) })\n" }, (r) => {
  const run = (...args) => text(loopMain(args, r.dir))
  assert.equal(lastNumber('3 runs, median 12.5 ms'), 12.5)
  assert.throws(() => run('start', 'x'), /needs a goal and at least one/)
  assert.throws(() => run('start', 'x', '--check', 'git push --force origin x'), /not run/)
  const start = ['start', 'smaller', '--check', 'sh ok.sh', '--score', 'cat score.txt', '--better', 'lower', '--target', '5']
  assert.match(run(...start), /CONTINUE: better is possible/)
  r.write('score.txt', '7\n'); r.write('new.txt', 'only in round 1\n')
  assert.match(run('round', 'first idea'), /\* 1 {2}pass {2}7/)
  r.write('score.txt', '9\n')
  run('round', 'second idea')
  r.write('ok.sh', 'echo the reason; exit 1\n')
  const out = run('round', 'third idea')
  assert.match(out, /the reason/)
  assert.match(out, /STOP: 2 rounds without an improvement/)
  const ref = /git restore --source (\w+)/.exec(out)[1]
  assert.equal(r.run('show', `${ref}:new.txt`), 'only in round 1\n', 'untracked files are kept too')
  assert.throws(() => run('round', 'one more'), /has stopped/)
  run('end')
  assert.equal(r.run('for-each-ref', 'refs/ai-kit/loop').trim().split('\n').length, 1, 'only the best round stays')
  r.write('ok.sh', 'exit 0\n')
  run(...start)
  r.write('score.txt', '1\n'); r.write('test/a.test.js', "test.skip('a', () => {})\n")
  assert.match(run('round', 'cheat'), /CONTINUE: this round does not count: a check was weakened/)
  r.run('checkout', '--', 'test')
  assert.match(run('round', 'honest'), /STOP: the criteria are met/)
  assert.equal(r.run('diff', '--cached', '--name-only'), '', 'the index is untouched')
}))
