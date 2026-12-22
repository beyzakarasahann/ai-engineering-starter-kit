import assert from 'node:assert/strict'
import { test } from 'node:test'
import { admit, basisOf, refusals } from '../template/.ai-kit/backlog.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { alike, assess, beliefs, failed, main, merit, open, weaknesses } from '../template/.ai-kit/reason.mjs'
import { skillsFor } from '../template/.ai-kit/skills.mjs'
import { using } from './helpers.mjs'

const C = DEFAULTS
const text = (r) => (typeof r === 'string' ? r : r.text)
const level = (f) => assess({ files: ['src/a.js'], effort: 1, impact: 3, risk: 'low', ...f }, C).level
test('assess: small things directly, the expensive way only where a mistake is expensive', () => {
  assert.equal(level({}), 'direct')
  assert.equal(level({ effort: 2, proof: 0.8 }), 'direct')
  assert.equal(level({ effort: 3, proof: 0.65 }), 'structured', 'uncertain and larger')
  assert.equal(level({ failures: 1 }), 'structured')
  assert.equal(level({ failures: 2 }), 'advanced')
  assert.equal(level({ risk: 'high' }), 'advanced')
  assert.equal(level({ files: ['db/migrations/1.sql'] }), 'advanced', 'hard to take back')
  assert.equal(level({ files: ['pyproject.toml'] }), 'advanced')
  assert.equal(level({ effort: 5, adds: true, users: 5, impact: 5 }), 'advanced')
  assert.match(assess({ files: [], effort: 4, impact: 5, risk: 'medium' }, C).why.join(), /large,high impact,medium risk/)
})

const option = (name, how, more = {}) => ({ name, how, kind: 'improve', value: 3, effort: 2, risk: 'low', upkeep: 'same', against: 'it may not be enough', ...more })
const draft = (more = {}) => ({ options: [option('cache', 'keep the parsed file in memory between calls'), option('less', 'read only the header instead of everything', { kind: 'smaller', effort: 1 })], assumptions: [], choice: 'less', because: 'it removes the work', fails: 'a caller needs the body; its test fails', nothing: 'the page stays slow', ...more })
const FILES = { 'src/a.js': 'export const limit = 5\nexport const b = 2\n', '.env': 'KEY=secret-value\n' }
const bad = (more, item = {}, earlier = []) => (r) => weaknesses(draft(more), { level: 'advanced', failures: [], ...item }, { root: r.dir, c: C, earlier }).join('\n')

test('decide: options that differ, assumptions with their proof, nothing invented', () => using(FILES, (r) => {
  const says = (...args) => bad(...args)(r)
  assert.equal(says({}), '')
  assert.match(says({ options: [option('less', 'read only the header')] }), /a second real option, or "only"/)
  assert.equal(says({ options: [option('less', 'read only the header')], only: 'the format has nothing else' }), '', 'an honest "there is no other" is accepted')
  assert.match(says({ options: [option('less', 'read only the header of the file'), option('b', 'read the header of the file only')] }), /same option in other words/)
  assert.match(says({ nothing: '' }), /nothing: what happens/)
  const a = (x) => says({ assumptions: [{ text: 'callers need the header alone', matters: true, ...x }] })
  assert.equal(a({ state: 'verified', at: 'src/a.js:1', has: 'limit = 5' }), '')
  assert.match(a({ state: 'verified', at: 'src/a.js', has: 'limit = 6' }), /does not contain/)
  assert.match(a({ state: 'verified', at: '.env', has: 'KEY' }), /private/)
  assert.match(a({ state: 'verified', at: '../x', has: 'KEY' }), /does not exist/)
  assert.match(a({ state: 'verified', at: './.env', has: 'KEY' }), /private/)
  assert.match(a({ state: 'verified', source: 'I know it' }), /verified needs/)
  assert.equal(a({ state: 'verified', check: 'grep -q limit src/a.js' }), '')
  assert.match(a({ state: 'verified', check: 'grep -q nothere src/a.js' }), /fails/)
  assert.match(a({ state: 'verified', check: 'git push --force origin main' }), /not run/)
  assert.match(a({ state: 'supported' }), /supported by what/)
  assert.match(a({ state: 'unverified' }), /nobody has checked it/)
  assert.match(a({ state: 'unverified', response: 'check', then: 'grep the callers' }), /do that first/)
  assert.match(a({ state: 'unverified', response: 'owner', then: 'ask' }), /only the owner knows/)
  assert.equal(a({ state: 'unverified', response: 'reversible', then: 'behind the old function' }), '')
  assert.match(a({ state: 'contradicted' }), /choose another way/)
  const before = [{ text: 'callers need the header alone', state: 'contradicted', source: 'src/a.js:2' }]
  assert.match(says({ assumptions: [{ text: 'callers need the header alone', state: 'supported', source: 'memory' }] }, {}, before), /was found to be false \(src\/a\.js:2\)/)
  assert.match(says({}, { failures: [{ how: 'read only the header instead of everything', failed: 'body missing' }] }), /cause:[\s\S]*this is the approach that failed: body missing/)
  // Less thinking asks for less paper.
  assert.deepEqual(weaknesses({ options: [{ name: 'a', how: 'b' }], assumptions: [], choice: 'a', because: 'c', fails: 'd' }, { level: 'structured', failures: [] }, { root: r.dir, c: C }), [])
}))

test('critique: serious needs a source, repetition is no progress, and the owner keeps what cannot be undone', () => using(FILES, (r) => {
  const run = (...args) => text(main(args, r.dir))
  const give = (command, value) => { r.write('in.json', value); return run(command, `${r.dir}/in.json`) }
  const finding = (f, more = {}) => ({ by: 'self', looked: ['correctness'], findings: [{ aspect: 'correctness', finding: f, serious: true, source: 'src/a.js:2', ...more }] })
  assert.match(run('open', 'Rename a label'), /Thinking: direct\. Understood and small/)
  assert.throws(() => run('open', 'x', '--risk', 'high', '--level', 'direct', '--why', 'easy'), /only raises/)
  assert.match(run('open', 'How to make reading faster', '--effort', '4', '--impact', '5', '--level', 'advanced', '--why', 'many users'), /compare ways that really differ[\s\S]*No web search/)
  assert.throws(() => run('decide', `${r.dir}/.env`), (e) => /^not valid JSON/.test(e.message) && !/secret|KEY/.test(e.message))
  assert.match(give('decide', draft()), /CRITICISE[\s\S]*Do it yourself/)
  assert.throws(() => run('settle', '--why', 'x'), /first the criticism/)
  assert.match(give('critique', finding('the body is read by b', { source: 'src/a.js:99' })), /no line 99/)
  assert.match(give('critique', finding('the body is read by b')), /REFINE, 1 round\(s\) left[\s\S]*Not looked at: simplicity/)
  assert.throws(() => give('critique', finding('x')), /change it first/)
  give('decide', draft({ choice: 'cache' }))
  assert.match(give('critique', finding('the body is also read by b')), /STOP refining: the same objections again/)
  assert.match(run('settle', '--why', 'b goes away next week'), /DECIDED: cache[\s\S]*"less" is worth more/)
  assert.throws(() => give('decide', draft()), /is settled/)
  // A mistake that cannot be taken back: no way around the objection.
  assert.match(run('open', 'Change the table', '--files', 'db/migrations/1.sql'), /Thinking: advanced \(hard to take back/)
  assert.match(give('decide', draft()), /let one `advisor` agent/)
  give('critique', finding('old rows are lost')); give('decide', draft({ choice: 'cache' }))
  assert.throws(() => give('critique', finding('the lock blocks writers')), /somebody else has to look/)
  assert.match(give('critique', { ...finding('the lock blocks writers'), by: 'adviser-1' }), /the rounds are used up[\s\S]*it goes to the owner/)
  assert.throws(() => run('settle', '--why', 'fine'), /the owner decides/)
  // Nothing found is a result, and so is doing nothing.
  run('open', 'Add a setting', '--level', 'advanced', '--why', 'x')
  give('decide', draft({ choice: 'no', options: [option('no', 'leave it as it is', { kind: 'nothing', effort: 1 }), option('yes', 'add the setting', { kind: 'new' })] }))
  assert.match(give('critique', { by: 'self', looked: ['correctness', 'simplicity'], findings: [{ finding: 'a matter of taste' }] }), /DECIDED: do nothing/)
  assert.match(run('list'), /settled {2}advanced {2}Add a setting/)
}))
test('a failure opens the decision again, raises the level, and doubts stay doubts for the next task', () => using(FILES, (r) => {
  open({ key: 'k1', question: 'Trim the file', files: ['src/a.js'], level: 'direct' }, r.dir)
  assert.equal(failed('k1', { did: 'cut the end', failed: 'body missing', type: 'criterion' }, r.dir).level, 'structured')
  const item = failed('k1', { did: 'cut the start', failed: 'header missing', type: 'criterion' }, r.dir)
  assert.deepEqual([item.level, item.settled, item.failures.map((f) => f.how)], ['advanced', null, ['cut the end', 'cut the start']])
  assert.equal(open({ key: 'k1', question: 'x', level: 'direct' }, r.dir).level, 'advanced', 'a level is not talked down')
  open({ key: 'k2', question: 'Second', files: ['src/a.js'], level: 'structured' }, r.dir)
  r.write('in.json', { options: [{ name: 'a', how: 'b' }], choice: 'a', because: 'c', fails: 'd', assumptions: [{ text: 'nobody reads the body', state: 'supported', source: 'a look', matters: true }] })
  assert.match(text(main(['decide', `${r.dir}/in.json`], r.dir)), /Still not proved: nobody reads the body/)
  assert.deepEqual(beliefs(['src/a.js'], 'k3', r.dir).map((a) => a.state), ['supported'])
  assert.deepEqual(beliefs(['src/b.js'], 'k3', r.dir), [])
  assert.equal(alike('read the header', 'write a letter'), false)
  assert.ok(merit(option('a', 'b', { upkeep: 'less' })) > merit(option('a', 'b', { upkeep: 'more' })))
}))
test('skills: only what is installed and fits, the project\'s own too, never all of them', () => using({
  '.claude/skills/optimize/SKILL.md': '---\nname: optimize\ndescription: measured\n---\n', '.claude/skills/invoices/SKILL.md': '---\nname: invoices\ndescription: How invoice totals, rounding and currency work here\n---\n',
  '.claude/skills/release/SKILL.md': '---\nname: release\ndescription: invoice totals rounding currency\ndisable-model-invocation: true\n---\n',
}, (r) => {
  const names = (f, l = 'direct') => skillsFor({ files: [], ...f }, l, r.dir).map((s) => s.name)
  assert.deepEqual(names({ kind: 'bug', title: 'Fix a label' }), [])
  assert.deepEqual(names({ kind: 'performance', title: 'Faster start' }), ['optimize'])
  assert.deepEqual(names({ kind: 'bug', title: 'Invoice totals lose cents by rounding' }), ['invoices'], 'and not what only the owner starts')
  assert.deepEqual(names({ kind: 'bug', title: 'x', failures: 2 }, 'advanced'), [], 'not installed, so not named')
}))
test('ideas: a bet is called a bet, an original idea shows its parts, and nobody invents demand', () => {
  const repo = { paths: ['src/a.js', 'src/b.js', 'docs/talks.md'], text: (p) => ({ 'src/a.js': 'export const history = []', 'src/b.js': 'export const search = 1', 'docs/talks.md': 'We were asked for an export twice' })[p] }
  const x = (more) => ({ title: 'Search the history', type: 'user experience', who: 'a reader', problem: 'Old entries are hard to find.', solution: 'Let search look into the history.', evidence: [{ at: 'src/a.js', has: 'export const history' }], value: 3, impact: 3, innovation: 3, technical: 1, effort: 1, risk: 'low', files: ['src/a.js'], requirements: ['r'], criteria: [{ text: 't', check: 'npm test' }], ...more })
  const no = (more) => refusals(x(more), repo, C).join('\n')
  assert.equal(no({}), '')
  assert.match(no({ basis: 'original' }), /quote the parts it connects/)
  const both = [{ at: 'src/a.js', has: 'export const history' }, { at: 'src/b.js', has: 'export const search' }]
  assert.equal(no({ basis: 'original', evidence: both }), '')
  assert.match(no({ basis: 'speculative' }), /"assumes".*"test"/)
  assert.equal(no({ basis: 'speculative', assumes: ['people look back'], test: 'count the visits for a week' }), '')
  assert.match(no({ problem: 'Many users want this.' }), /"users want": who said so\?/)
  assert.equal(no({ problem: 'People asked for an export.', evidence: [{ at: 'docs/talks.md', has: 'asked for an export twice' }] }), '', 'somebody wrote it down')
  assert.equal(basisOf({ type: 'new feature', evidence: [1] }), 'speculative')
  const { added } = admit([x({ basis: 'original', evidence: both })], { repo, known: [], ideas: {}, c: merge(C, {}) })
  assert.equal(added[0].basis, 'original')
})
