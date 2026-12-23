// A fault is on the list because it was seen to happen, and leaves it because it was seen to be gone.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { refusals } from '../template/.ai-kit/backlog.mjs'
import { section } from '../template/.ai-kit/overview.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { using } from './helpers.mjs'

const FILES = { 'package.json': { type: 'module' }, 'src/sum.js': 'export const sum = (a, b) => a - b\n', 'say.js': "import { sum } from './src/sum.js'\nconsole.log('sum is', sum(2, 2))\n" }
const RUN = { run: 'node say.js', shows: 'sum is 0', says: 'two and two are nothing' }
const BUG = { title: 'Sums are wrong', type: 'bug', who: 'whoever adds', problem: 'Adding subtracts.', solution: 'Add.', evidence: [{ at: 'src/sum.js', has: '(a, b) => a - b' }, RUN], value: 4, impact: 4, innovation: 1, technical: 2, effort: 1, risk: 'low', files: ['src/sum.js'], requirements: ['add'], criteria: [{ text: 'it adds', manual: 'read it' }] }
const QUOTE = BUG.evidence[0]
const setUp = (r) => {
  r.kit('install', '--with', 'intelligence'); r.merged()
  r.run('switch', '-qc', 'fix/sums')
  const go = (...a) => r.node('.ai-kit/discover.mjs', a)
  const propose = (...evidence) => r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([{ ...BUG, evidence }]))
  const kept = () => JSON.parse(r.read('.git/ai-kit-learning/opportunities.json'))
  return { go, propose, kept, id: () => Object.keys(kept().ideas)[0], add: (e = RUN) => { const x = propose(QUOTE, e); assert.equal(x.code, 0, x.out) } }
}
const repo = { paths: ['src/sum.js'], text: () => FILES['src/sum.js'] }
const why = (...evidence) => refusals({ ...BUG, evidence }, repo, DEFAULTS).join('\n')

test('proof: a line of code is a suspicion and no bug; a bet may say so', () => {
  assert.equal(why(QUOTE, RUN), '')
  assert.match(why(QUOTE), /a bug has to be seen happening/)
  assert.equal(refusals({ ...BUG, evidence: [QUOTE], basis: 'speculative', assumes: ['it is called'], test: 'call it' }, repo, DEFAULTS).join(), '')
  assert.match(why(QUOTE, { run: 'cat src/sum.js', shows: 'a - b' }), /what stands in a file, not what happens/)
  assert.match(why(QUOTE, { run: 'node -e "console.log(\'broken\')"', shows: 'broken' }), /stands in the command itself/)
  assert.match(why(QUOTE, { run: 'node say.js' }), /"shows"/)
})
test('proof: what is claimed is run before it is believed', () => using({ ...FILES, 'moody.js': "import { existsSync, writeFileSync } from 'node:fs'\nif (!existsSync('.git/x')) console.log('it failed')\nwriteFileSync('.git/x', '')\n", 'writes.js': "import { writeFileSync } from 'node:fs'\nwriteFileSync('src/new.js', '1')\nconsole.log('it failed')\n" }, (r) => {
  const { propose, kept, add, go, id } = setUp(r)
  assert.match(propose(QUOTE, { ...RUN, shows: 'sum is 9' }).out, /refused[\s\S]*did not print "sum is 9" the first time\. It printed: sum is 0/)
  assert.match(propose(QUOTE, { run: 'node moody.js', shows: 'it failed' }).out, /the second time/)
  assert.match(propose(QUOTE, { run: 'node writes.js', shows: 'it failed' }).out, /changes files of the project/)
  assert.match(propose(QUOTE, { run: 'git push --force; node say.js', shows: 'sum is 0' }).out, /not run/)
  assert.deepEqual(Object.keys(kept().ideas), [])
  r.run('clean', '-qf')
  add()
  assert.match(go('brief', id()).out, /`node say\.js` prints: "sum is 0"/)
}))
test('proof: done is refused while it happens, and when it only broke earlier', () => using(FILES, (r) => {
  const { go, add, id, kept } = setUp(r)
  add()
  assert.match(go('done', id()).out, /not done:[\s\S]*it still happens/)
  assert.match(go('done', id(), '--saw', 'I am sure').out, /it still happens/, 'a word does not outweigh it')
  r.write('src/sum.js', 'export const sum = (a, b) => {\n')
  assert.match(go('done', id()).out, /it fails, and what breaks earlier hides a fault too/)
  assert.equal(kept().decisions[id()], undefined)
  r.write('src/sum.js', 'export const sum = (a, b) => a + b\n')
  assert.match(go('done', id()).out, /done\. node say\.js: "sum is 0" before, now sum is 4/)
  assert.deepEqual(kept().decisions[id()].proof, [{ how: 'node say.js', was: 'sum is 0', now: 'sum is 4' }])
  assert.match(go('backlog').out, /done .*sum is 4/)
}))
test('proof: "then" has to be printed at the end', () => using(FILES, (r) => {
  const { go, add, id } = setUp(r)
  add({ ...RUN, then: 'sum is 4' })
  r.write('src/sum.js', 'export const sum = (a, b) => a * b * 2\n')
  assert.match(go('done', id()).out, /but not "sum is 4" either/)
}))
test('proof: the everyday way asks for the same, and says when a fault is gone already', () => using(FILES, (r) => {
  const { add, id, kept } = setUp(r)
  const flow = (...a) => r.node('.ai-kit/flow.mjs', a).out
  add()
  r.write('src/sum.js', 'export const sum = (a, b) => a + b // (a, b) => a - b\n')
  assert.match(flow('begin', id()), /IT DOES NOT HAPPEN ANY MORE/)
  r.write('src/sum.js', 'export const sum = (a, b) => a - b\n// tried\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(flow('done', '--did', 'x'), /not done yet:[\s\S]*it still happens/)
  r.write('src/sum.js', 'export const sum = (a, b) => a + b\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(flow('done', '--did', 'added'), /^done: [\s\S]*Proof: node say\.js/)
  assert.equal(kept().decisions[id()].proof[0].now, 'sum is 4')
  const [shown] = section('solved', r.dir).data.list.filter((x) => x.from === 'task')
  assert.deepEqual([shown.level, shown.proof[0].was, shown.proof[0].now], ['shown', 'sum is 0', 'sum is 4'], 'the page Solved has it too')
}))
test('proof: what a script counted is looked for again', () => using({ ...FILES, 'src/old.js': 'export const lonely = 1\n' }, (r) => {
  const { go } = setUp(r)
  const x = JSON.parse(go('--all', '--json').out).find((y) => y.kind === 'unused file' && y.files[0] === 'src/old.js')
  assert.ok(x, 'the file is found')
  assert.match(go('done', x.id).out, /it is still found/)
}))
test('proof: a screen needs a new picture, and both are kept', () => using({ ...FILES, 'src/page.html': '<h1>a</h1>\n' }, (r) => {
  const { go, add, id, kept } = setUp(r)
  const seen = (problems, picture, ...more) => { r.write('.git/shot.png', picture); return r.node('.ai-kit/interface.mjs', ['enter', '-', '--view', 'home', '--shot', '.git/shot.png', ...more], JSON.stringify({ version: 1, path: '/', width: 375, height: 800, problems, style: {}, counts: {} })) }
  const fault = [{ kind: 'contrast', at: '#pay', what: '2.0 instead of 4.5' }]
  assert.equal(seen(fault, 'old').code, 0)
  add({ seen: 'home@375', has: '2.0 instead of 4.5' })
  assert.match(go('done', id()).out, /nobody saw home@375 with this content: .*--view home --widths 375 --when after/)
  r.write('src/page.html', '<h1>b</h1>\n')
  seen(fault, 'same', '--when', 'after')
  assert.match(go('done', id()).out, /still seen in home@375/)
  r.write('src/page.html', '<h1>c</h1>\n')
  seen([], 'new', '--when', 'after')
  assert.match(go('done', id()).out, /done\..*measured again: gone/)
  const [p] = kept().decisions[id()].proof
  assert.deepEqual([p.before, p.after].map((f) => r.read(join('.git/ai-kit-learning/pictures', f))), ['old', 'new'])
  assert.ok(existsSync(join(r.dir, '.git/ai-kit-learning/pictures', p.after)))
}))
