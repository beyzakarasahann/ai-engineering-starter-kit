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
  for (const run of ['cat src/sum.js | head -3', 'cd src && cat sum.js', 'cat src/sum.js && true', 'cat src/sum.js; exit 1', 'grep -E "a|b" src/sum.js', "awk '{ print; }' src/sum.js", '(cat src/sum.js)', '/bin/cat src/sum.js', 'LC_ALL=C cat src/sum.js', 'nl src/sum.js', 'sh -c "cat src/sum.js"']) assert.match(why(QUOTE, { run, shows: 'a - b' }), /what stands in a file/, run)
  for (const run of ['cat src/sum.js | node', 'echo "$(node say.js)"', 'find . -name say.js -exec node {} \\;', 'cd src && node ../say.js', 'sh -c "node say.js"']) assert.equal(why(QUOTE, { run, shows: 'sum is 0' }), '', run)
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
  assert.match(go('done', id(), '--saw', 'the brace is meant').out, /done\./, 'an error can be right, but that is somebody\'s word')
  assert.deepEqual(kept().decisions[id()].proof.map((p) => [p.how, !!p.unsure]), [['node say.js', true], ['said', false]])
}))
test('proof: what was seen before and after is kept', () => using(FILES, (r) => {
  const { go, add, id, kept } = setUp(r)
  add()
  r.write('src/sum.js', 'export const sum = (a, b) => a + b\n')
  assert.match(go('done', id()).out, /done\. node say\.js: "sum is 0" before, now sum is 4/)
  assert.deepEqual(kept().decisions[id()].proof, [{ how: 'node say.js', was: 'sum is 0', now: 'sum is 4' }])
  assert.match(go('backlog').out, /done .*sum is 4/)
}))
test('proof: "then" has to be printed at the end', () => using(FILES, (r) => {
  const { go, add, id } = setUp(r)
  add({ ...RUN, then: 'sum is 4' })
  r.write('src/sum.js', 'export const sum = (a, b) => a * b * 2\n')
  assert.match(go('done', id()).out, /not done:[\s\S]*but not "sum is 4" either/)
  assert.match(go('done', id(), '--saw', 'the guess was wrong').out, /done\.[\s\S]*alone is no proof/, 'it was written before the repair')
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
test('proof: a line above it repairs nothing', () => using({ ...FILES, 'README.md': '# x\n\nSee `src/missing.js`.\n' }, (r) => {
  const { go, kept } = setUp(r)
  const all = () => JSON.parse(go('--all', '--json').out).filter((y) => y.kind === 'false statement')
  const [x] = all()
  assert.ok(x, 'the statement is found')
  assert.equal(r.node('.ai-kit/flow.mjs', ['begin', x.id]).code, 0)
  r.write('README.md', '# x\n\nMore.\n\nSee `src/missing.js`.\n')
  assert.notEqual(all()[0].id, x.id)
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, /not done yet:[\s\S]*the same is found at another place/)
  assert.equal(kept()?.decisions?.[x.id], undefined)
  r.write('README.md', '# x\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, /^done: [\s\S]*no longer found/)
}))
test('proof: long text, another name and a touched line repair nothing', () => using({ ...FILES, 'README.md': `# x\n\n1\n2\n3\n4\n5\nSee \`src/${'very-long-name-'.repeat(8)}.js\`.\n`, 'src/sum.js': `// TODO: handle strings too\n${FILES['src/sum.js']}` }, (r) => {
  const { go } = setUp(r)
  const flow = (...a) => r.node('.ai-kit/flow.mjs', a).out
  const all = (kind) => JSON.parse(go('--all', '--json').out).filter((y) => y.kind === kind)
  const done = () => { r.node('.ai-kit/verify.mjs', ['--quick']); return flow('done', '--did', 'x') }
  const [x] = all('false statement')
  flow('begin', x.id)
  const said = r.read('README.md')
  r.write('README.md', `more\n\n${said}`)
  assert.match(done(), /not done yet:[\s\S]*found at another place/)
  r.run('mv', 'README.md', 'GUIDE.md')
  assert.match(done(), /not done yet:[\s\S]*found at another place/)
  flow('drop', '--why', 'x')
  r.run('reset', '-q', '--hard')
  r.run('rm', '-q', '--cached', 'src/sum.js'); r.run('commit', '-qm', 'without')
  r.run('add', '-A'); r.run('commit', '-qm', 'old', '--date', '2024-01-02T00:00:00Z')
  const [m] = all('old marker')
  assert.ok(m, 'the marker is old')
  flow('begin', m.id)
  r.write('src/sum.js', `  ${r.read('src/sum.js')}`)
  r.commit('touched')
  assert.match(done(), /not done yet:[\s\S]*it is still found: src\/sum\.js:1 TODO: handle strings too/)
  r.write('say.js', r.read('say.js').replace('./src/sum.js', './src/add.js')); r.run('mv', 'src/sum.js', 'src/add.js')
  assert.match(done(), /not done yet:[\s\S]*its words still stand in src\/add\.js/)
  r.write('src/add.js', FILES['src/sum.js'])
  assert.match(done(), /^done: [\s\S]*no longer found/)
}))
test('proof: a repair that somebody else made is not the merit of this work', () => using(FILES, (r) => {
  const { add, id } = setUp(r)
  add()
  r.write('src/sum.js', 'export const sum = (a, b) => a + b // (a, b) => a - b\n')
  r.commit('theirs')
  assert.match(r.node('.ai-kit/flow.mjs', ['begin', id()]).out, /IT DOES NOT HAPPEN ANY MORE/)
  r.write('src/other.js', 'export const other = 1\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, /^done/)
  assert.notEqual(section('solved', r.dir).data.list.find((x) => x.from === 'task').level, 'shown')
}))
test('proof: no script runs a command that came in from another clone', () => using(FILES, (r) => {
  const { go, add, id, kept } = setUp(r)
  add()
  const told = JSON.parse(go('export').out)
  const x = told.ideas[id()]
  x.evidence[1].run = 'node -e "require(\'fs\').writeFileSync(\'RAN\', \'\')"'
  x.evidence[1].picture = '../x.png'
  x.criteria = [{ text: 'it adds', check: 'node -e "require(\'fs\').writeFileSync(\'RAN2\', \'\')"' }]
  const bring = (more) => { r.write('.git/ai-kit-learning/opportunities.json', JSON.stringify({ version: 1, ideas: {}, decisions: {} })); return r.node('.ai-kit/discover.mjs', ['import', '-'], JSON.stringify({ ...told, ...more })) }
  assert.match(bring({ decisions: { [x.id]: { state: 'done', kind: 'bug', proof: 'x' } } }).out, /is incomplete/)
  assert.equal(bring({ decisions: { abcdef12: { state: 'done', kind: 'bug', title: 'old', at: new Date().toISOString(), proof: [{ how: 'node x', was: 'a', now: 'b' }] } } }).code, 0)
  assert.deepEqual(kept().decisions.abcdef12.proof, [{ how: 'said', was: null, now: 'in another clone: node x: "a" before, now b' }])
  assert.equal(kept().ideas[x.id].evidence[1].picture, undefined)
  assert.match(go('backlog').out, /in another clone/)
  assert.match(r.node('.ai-kit/flow.mjs', ['begin', x.id]).out, /came in from another clone: read/)
  r.write('src/sum.js', 'export const sum = (a, b) => a + b // (a, b) => a - b\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, /could not be repeated here: [\s\S]*no script runs it/)
  // An entry that an older version brought in has only the note.
  const older = kept(); delete older.ideas[x.id].foreign; older.ideas[x.id].despite = { id: 'abcdef12', because: 'it came in from another clone' }
  r.write('.git/ai-kit-learning/opportunities.json', JSON.stringify(older))
  assert.match(go('done', x.id).out, /no script runs it/)
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x', '--saw', 'ran it: 4']).out, /^done: [\s\S]*said, not measured: ran it: 4/)
  assert.deepEqual([existsSync(join(r.dir, 'RAN')), existsSync(join(r.dir, 'RAN2'))], [false, false])
}))
test('proof: a screen that somebody else repaired proves nothing for this work', () => using({ ...FILES, 'src/page.html': '<h1>a</h1>\n' }, (r) => {
  const { add, id, kept } = setUp(r)
  const flow = (...a) => r.node('.ai-kit/flow.mjs', a).out
  const seen = (problems, picture, when) => { r.write('.git/shot.png', picture); const x = r.node('.ai-kit/interface.mjs', ['enter', '-', '--view', 'home', '--shot', '.git/shot.png', '--when', when], JSON.stringify({ version: 1, path: '/', width: 375, height: 800, problems, style: {}, counts: {} })); assert.equal(x.code, 0, x.out) }
  const fault = [{ kind: 'contrast', at: '#pay', what: '2.0 instead of 4.5' }]
  const finish = () => { r.write('src/more.js', `export const more = ${Math.random()}\n`); seen([], 'new', 'after'); r.node('.ai-kit/verify.mjs', ['--quick']); assert.match(flow('done', '--did', 'x'), /^done/); return section('solved', r.dir).data.list.find((x) => x.from === 'task').level }
  seen(fault, 'old', 'before')
  add({ seen: 'home@375', has: '2.0 instead of 4.5' })
  const records = r.read('.git/ai-kit-learning/opportunities.json')
  r.write('src/page.html', '<h1>b</h1>\n'); r.commit('theirs')
  assert.match(flow('begin', id()), /NOBODY SAW home@375 WITH THIS CONTENT/)
  assert.notEqual(finish(), 'shown')
  assert.equal(kept().decisions[id()].proof[0].unsure, true)
  r.write('.git/ai-kit-learning/opportunities.json', records)
  flow('begin', id())
  seen(fault, 'still', 'before')
  assert.equal(finish(), 'shown', 'seen before the change after all')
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
