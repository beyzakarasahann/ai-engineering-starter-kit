import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { admit, answerWorth, delivered, gradeOf, misjudgements, refusals, stateOf, twin, unanswered, untrue, worth } from '../template/.ai-kit/backlog.mjs'
import { choose, fromIdeas, prompt, rank, specification } from '../template/.ai-kit/discover.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { leads, profile, select } from '../template/.ai-kit/perspectives.mjs'
import { using } from './helpers.mjs'

const repo = (files) => ({ paths: Object.keys(files), text: (p) => files[p] ?? '' })
const SHOP = {
  'README.md': '# Shop\n\nSmall shops take orders from their customers and keep track of them.\n',
  'src/orders.js': "app.post('/api/orders', create)\napp.get('/api/orders', list)\nfor (const o of orders) {\n  await db.query(o)\n}\n",
  'src/Page.jsx': "const x = fetch('/api/orders')\nreturn <div onClick={go}><img src={a}></div>\n",
  'src/db.sql': 'CREATE TABLE orders (id int);\n',
  '.env': 'SECRET_WORD=abcdefgh\n',
}
const R = repo(SHOP)
const NONE = { hot: [], coupled: [], commits: 10, repairs: 0 }
const IDEA = {
  title: 'Cancel an order', type: 'missing functionality', who: 'a customer who ordered the wrong thing', problem: 'An order can be created and listed, nothing takes it back.', solution: 'A cancel action while the order has not been sent.', instead: 'Telling people to phone: it exists today and costs the shop time.',
  nothing: 'the shop phones and corrects it by hand', success: 'fewer orders are corrected by hand within a month', mustNot: ['an order that was sent is not cancelled'],
  evidence: [{ at: 'src/orders.js:1', has: "app.post('/api/orders', create)", says: 'orders are created' }, { absent: 'cancel|refund', in: 'src/**', says: 'no way back' }],
  goal: 'keep track of them', value: 4, impact: 4, innovation: 2, technical: 1, effort: 2, risk: 'medium', files: ['src/orders.js', 'new:src/cancel.js'], requirements: ['only before it was sent'], notDoing: ['money back'], criteria: [{ text: 'an open order can be cancelled', check: 'node --test' }],
}
/** A bug is seen to happen; see proof.test.mjs. */
const SHOWN = { evidence: [...IDEA.evidence, { run: 'node src/orders.js', shows: 'no way back' }] }
const why = (change, r = R, c = DEFAULTS) => refusals({ ...IDEA, ...change }, r, c).join('\n')

test('perspectives: chosen from what the project is, and places to start', () => {
  const p = profile(R, { c: DEFAULTS })
  assert.deepEqual(Object.keys(p.traits).sort(), ['data', 'outside', 'ui'])
  assert.match(p.purpose, /Small shops/)
  assert.equal(profile(repo({ 'CLAUDE.md': 'These are instructions for an agent and they describe no product.' }), { c: DEFAULTS }).purpose, null)
  const chosen = select({ p, q: NONE, c: DEFAULTS })
  assert.equal(chosen[0].side, 'experience')
  assert.ok(!chosen.some((x) => x.side === 'simplification'), 'no reason, no look')
  const l = leads(R, p, { q: NONE })
  assert.match([...l.product.get('can be created only')].join(), /"orders" has post, get/)
  assert.deepEqual(l.performance.get('waits inside a loop'), ['src/orders.js:3'])
  for (const name of ['image without a text for those who do not see it', 'reacts to a click and not to the keyboard', 'loads data and never mentions an error']) assert.ok(l.experience.has(name), name)
  const tool = select({ p: profile(repo({ 'package.json': '{"bin":"cli.js"}', 'cli.js': 'process.argv\n' }), { c: DEFAULTS }), q: NONE, c: DEFAULTS })
  assert.match(tool.find((x) => x.side === 'experience').because.join(), /command line/)
})
test('perspectives: a pattern that looks for something is not the thing itself', () => {
  const none = repo({ 'src/signs.js': "export const SIGNS = { data: /\\bCREATE TABLE\\b|mongoose/, out: [/\\b(fetch|axios)\\(/, /coming soon/i] }\n" })
  const p = profile(none, { c: DEFAULTS })
  assert.deepEqual(p.traits, {})
  assert.equal(leads(none, p, { q: NONE }).product.size, 0)
  const real = repo({ 'src/a.js': "const half = total / 2 / rate\nfetch('/api/orders')\nshow('coming soon')\n", 'src/b.js': "if (/^GET/.test(m)) db.run('CREATE TABLE orders (id int)')\n" })
  const r = profile(real, { c: DEFAULTS })
  assert.deepEqual([r.traits.outside, r.traits.data], [['src/a.js'], ['src/b.js']], 'the same words in use still count')
  assert.deepEqual(leads(real, r, { q: NONE }).product.get('says itself that it is not finished'), ['src/a.js:3'])
})
test('perspectives: a style sheet that shows the focus elsewhere does not hide it', () => {
  const at = (css) => { const x = repo({ 'src/a.css': css }); return leads(x, profile(x, { c: DEFAULTS }), { q: NONE }).experience.has('the focus is made invisible') }
  assert.equal(at('a:focus { outline: none; }\n'), true)
  assert.equal(at(':focus-visible { outline: 2px solid; }\nmain:focus { outline: none; }\n'), false)
})
test('perspectives: one that was looked at rests until something changed; the owner can force or forbid one', () => {
  const p = profile(R, { c: DEFAULTS })
  const looked = { experience: { at: new Date().toISOString(), commit: 'x' } }
  assert.notEqual(select({ p, q: NONE, looked, changed: () => 2, c: DEFAULTS })[0].side, 'experience')
  assert.equal(select({ p, q: NONE, looked, changed: () => 50, c: DEFAULTS })[0].side, 'experience')
  const c = merge(DEFAULTS, { discovery: { always: ['architecture'], never: ['experience'] } })
  const own = select({ p, q: NONE, c }).map((x) => x.side)
  assert.equal(own[0], 'architecture')
  assert.ok(!own.includes('experience'))
  assert.throws(() => select({ p, q: NONE, c: merge(DEFAULTS, { discovery: { never: ['beauty'] } }) }), /no perspective "beauty"/)
})
test('backlog: refuses what is general, invented, already there or not checkable', () => {
  assert.equal(why({}), '')
  assert.match(why({ evidence: [{ absent: 'cancel' }] }), /would fit any project/)
  assert.match(why({ evidence: [IDEA.evidence[0]] }), /evidence that it does not exist yet/)
  assert.match(why({ evidence: [{ at: 'src/orders.js', has: 'app.delete(cancel)' }, IDEA.evidence[1]] }), /does not contain/)
  assert.match(why({ evidence: [IDEA.evidence[0], { absent: 'refund|list' }] }), /said to be missing and stands in src\/orders\.js:2/)
  assert.match(why({ evidence: [IDEA.evidence[0], { absent: 'cancel', in: 'lib/**' }] }), /nothing was searched/)
  assert.match(why({ evidence: [{ at: '.env', has: 'SECRET_WORD=abcdefgh' }, IDEA.evidence[1]] }), /private/)
  assert.match(why({ goal: 'conquer the world' }), /no document/)
  assert.equal(why({ goal: 'fewer calls' }, R, merge(DEFAULTS, { discovery: { goals: ['We want fewer calls.'] } })), '')
  assert.match(why({ instead: undefined }), /smaller change/)
  assert.equal(why({ instead: undefined, type: 'incomplete workflow' }), '')
  assert.match(why({ criteria: [{ text: 'works well' }] }), /needs "check"/)
  // An addition or a day of work answers more than a small repair, and by its own ratings it has to beat doing nothing.
  assert.match(why({ nothing: undefined, success: '', mustNot: [] }), /nothing: what happens[\s\S]*success: what can be seen[\s\S]*mustNot/)
  assert.equal(why({ nothing: undefined, success: undefined, mustNot: undefined, type: 'bug', ...SHOWN }), '')
  assert.match(why({ nothing: undefined, type: 'bug', effort: 3 }), /nothing: what happens/)
  assert.match(why({ effort: 5, value: 3, impact: 2 }), /doing nothing is better/)
  assert.match(why({ title: 'Add a dashboard', goal: undefined }), /"dashboard" fits any product/)
  assert.equal(why({ title: 'Add a dashboard' }), '', 'the owner wrote down that they want it')
  assert.match(why({ outside: [{ text: 'others do it', is: 'verified' }] }), /needs the address/)
  assert.equal(why({ outside: [{ text: 'others may do it', is: 'market guess' }] }), '')
  assert.match(why({ files: ['src/gone.js'] }), /does not exist/)
  assert.match(why({ value: 9, type: 'toString', solution: 'x'.repeat(1000) }), /type must be[\s\S]*solution: a text of at most[\s\S]*value: a whole number/)
  assert.deepEqual(refusals(null, R, DEFAULTS), ['not an object'])
})
test('backlog: the same idea in other words is refused, also after it was rejected or done', () => {
  const on = (state, reason) => [{ ...IDEA, id: 'aaaaaaaa', state, why: reason }]
  const again = { ...IDEA, title: 'Let customers cancel orders', solution: 'Cancelling while it was not sent.' }
  const go = (x, known) => admit([x], { repo: R, known, ideas: {}, c: DEFAULTS })
  assert.match(go(again, on('dismissed', 'shops want to be phoned')).refused[0].because[0], /said no: shops want to be phoned/)
  assert.match(go(again, on('done')).refused[0].because[0], /it is done/)
  const despite = go({ ...again, despite: { id: 'aaaaaaaa', because: 'the phone line was closed' } }, on('dismissed', 'x'))
  assert.equal(despite.added.length, 1)
  assert.equal(go({ ...again, despite: { id: 'bbbbbbbb', because: 'x' } }, on('dismissed', 'x')).added.length, 0)
  assert.equal(admit([IDEA, again], { repo: R, known: [], ideas: {}, c: DEFAULTS }).refused.length, 1, 'within one hand-in')
  const other = { ...IDEA, title: 'Export orders for the tax office', problem: 'Totals are copied by hand each month.', solution: 'A CSV file per month.' }
  assert.equal(twin(other, on()), null)
  // A known limit, named in the README: other words for the same thing.
  assert.equal(twin({ title: 'Take back a purchase', problem: 'Somebody bought by mistake.', solution: 'A button.', files: [] }, on()), null)
  assert.ok(twin({ ...other, title: 'CSV export of all orders for tax' }, [{ ...other, id: 'x' }]))
})
test('two ideas about the same few things in a small product are two; the same one in other words is one', () => {
  const since = { id: 'x', title: 'The list says since when each book is away, longest first', problem: 'the list names book and friend only, although the date is stored', solution: 'list prints the days since lending and sorts the oldest first', files: ['src/shelf.js'] }
  assert.equal(twin({ title: 'Lending a book that is already away asks first', problem: 'the same book can be lent twice and then disappears twice with one back', solution: 'lend refuses a book that is away and says who has it', files: ['src/shelf.js'] }, [since]), null)
  assert.ok(twin({ title: 'Show since when each book is away', problem: 'the list leaves out the date that is stored', solution: 'print the days since lending in the list', files: ['src/shelf.js'] }, [since]))
})
test('the purpose is read also when no empty line follows the heading', () => {
  assert.match(profile(repo({ 'README.md': '# Shelf\nA command for people who lend books to friends.\n## Use\nx' }), { c: DEFAULTS }).purpose, /^A command for people who lend books to friends\.$/)
})
test('ranking: meaning before ease, proof and aims count, removing beats adding at equal gain', () => {
  const x = { value: 3, impact: 3, innovation: 2, technical: 2, effort: 2, risk: 'low', sure: 0.8, aligned: true }
  const w = (change) => worth({ ...x, ...change }, { weights: DEFAULTS.discovery.weights })
  assert.ok(w({ value: 5, impact: 5, effort: 5 }) > 2 * w({ value: 1, impact: 1, innovation: 1, effort: 1 }))
  assert.ok(w({ upkeep: 'less' }) > w({}) && w({}) > w({ upkeep: 'more' }))
  for (const worse of [{ sure: 0.5 }, { aligned: false }, { risk: 'high' }, { effort: 5 }, { innovation: 1 }, { technical: 1 }]) assert.ok(w(worse) < w({}), JSON.stringify(worse))
})
const listOf = (...ideas) => rank(fromIdeas(admit(ideas, { repo: R, known: [], ideas: {}, c: DEFAULTS, prove: () => [] }).added.reduce((m, x) => ({ ...m, [x.id]: x }), {})), { q: NONE, c: DEFAULTS })
const REMOVE = { ...IDEA, title: 'Drop the picture nobody sees', type: 'simplification', problem: 'An unlabelled image.', solution: 'Remove it from the page.', evidence: [{ at: 'src/Page.jsx', has: '<img src={a}>' }], files: ['src/orders.js'] }
test('ranking: what adds to a place says which simplification of it comes first', () => {
  const list = listOf(IDEA, REMOVE)
  assert.equal(list.find((x) => x.title === IDEA.title).first, list.find((x) => x.title === REMOVE.title).id)
})
test('task: complete as text and as data, with the code it is about, and the owner decides on new functions', () => {
  const [x] = listOf(IDEA)
  const context = { q: NONE, repo: R, c: merge(DEFAULTS, { checks: [{ name: 'unit', run: 'npm test', when: ['src/**'] }] }) }
  const s = specification(x, context)
  for (const part of ['objective', 'context', 'problem', 'solution', 'requirements', 'constraints', 'acceptance', 'verification', 'risk', 'done']) assert.ok(s[part]?.length || Object.keys(s[part]).length, part)
  assert.equal(s.needsOwner, true)
  assert.equal(specification({ ...x, state: 'accepted' }, context).needsOwner, false)
  assert.equal(specification({ ...x, state: 'accepted', risk: 'high' }, context).needsOwner, false)
  const text = prompt(x, context)
  for (const part of [/OWNER HAS NOT AGREED/, /not found in src\/\*\*: cancel\|refund/, /from line 1:\n~~~\napp\.post/, /src\/cancel\.js \(new\)/, /Not part of it: money back/, /`node --test` passes/, /it runs unit \(`npm test`\)/, /auditor approves/, /smallest version/, /## Report/, /Must not happen[\s\S]*was sent is not cancelled/, /Worth it when\nfewer orders[\s\S]*If it is not done: the shop phones/, /Before you build[\s\S]*could carry it/, /Test also what must not happen/]) assert.match(text, part)
  assert.match(prompt(listOf({ ...IDEA, type: 'bug', ...SHOWN })[0], context), /Make it fail first/)
  assert.doesNotMatch(prompt(listOf({ ...IDEA, type: 'bug', ...SHOWN })[0], context), /NOT AGREED/)
})
test('next: what the owner accepted goes first, within the allowed risk', () => {
  const list = [{ id: 'a', risk: 'high' }, { id: 'b', risk: 'low' }, { id: 'c', risk: 'low', state: 'accepted' }]
  assert.deepEqual(choose(list, { count: 2 }).map((x) => x.id), ['c', 'a'])
  assert.deepEqual(choose(list, { count: 5, maxRisk: 'low' }).map((x) => x.id), ['c', 'b'])
})
test('installed: look, propose, answer, do; the project stays untouched and nothing comes back', () => using({ ...SHOP, '.gitignore': '.env\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const d = (...args) => r.node('.ai-kit/discover.mjs', args)
  const hand = (list, ...more) => r.node('.ai-kit/discover.mjs', ['propose', '-', ...more], JSON.stringify(list))
  assert.match(d('look').out, /Small shops[\s\S]*## experience[\s\S]*Known already[\s\S]*Do not search the web/)
  assert.equal(hand([{ ...IDEA, evidence: [] }]).code, 1)
  const added = hand([IDEA], '--looked', 'product,experience')
  assert.equal(added.code, 0, added.out)
  const id = /added +(\w{8})/.exec(added.out)[1]
  assert.match(d('look').out, /little has changed|Not now:[^\n]*experience/)
  assert.match(d('backlog').out, /Cancel an order/)
  // Dropped by the one who looked: nobody brings it again, and it is no answer of the owner.
  const drop = { title: 'Colour the order list', type: 'user experience', dropped: 'superficial', why: 'nobody works faster with it' }
  assert.match(hand([drop]).out, /dropped  1 remembered/)
  assert.match(hand([{ ...drop, dropped: 'boring' }]).out, /dropped: one of superficial/)
  assert.match(d('look').out, /Rejected:\n- \w+ Colour the order list - superficial: nobody/)
  assert.doesNotMatch(d().out, /answers so far/)
  // What was understood about the product is asked once, and asked again when its lines changed.
  assert.match(d('look').out, /# What the product is\nNobody has written this down yet[\s\S]*What does this product do, for whom/)
  r.node('.ai-kit/context.mjs', ['keep', '-'], JSON.stringify({ question: 'What does this product do, for whom, and what do they come to get done?', answer: 'Small shops keep track of orders.', sources: ['src/orders.js:1-2'] }))
  assert.match(d('look').out, /# What the product is\n- What does[^\n]*\n  Small shops keep track[\s\S]*Still open/)
  assert.match(d('prompt', id).out, /The product, as it was understood\n- Small shops keep track/)
  const [task] = JSON.parse(d('next', '--json').stdout)
  assert.deepEqual([task.id, task.version, task.needsOwner], [id, 1, true])
  assert.match(task.prompt, /# Cancel an order/)
  assert.equal(d('accept', id).code, 0)
  assert.doesNotMatch(d('prompt', id).out, /NOT AGREED/)
  assert.equal(r.run('status', '--porcelain'), '', 'read-only for the project')
  r.write('src/orders.js', `${SHOP['src/orders.js']}function cancel() {}\n`)
  assert.match(d('backlog').out, /NO LONGER TRUE +Cancel an order/)
  assert.match(d('brief', id).out, /is no longer true/)
  r.run('checkout', '-q', '--', '.')
  assert.equal(d('dismiss', id).code, 2)
  d('dismiss', id, '--why', 'shops want to be phoned')
  assert.match(d('look').out, /Rejected:\n- \w{8} Cancel an order - shops want to be phoned/)
  assert.match(hand([{ ...IDEA, title: 'Order can be cancelled' }]).out, /refused[\s\S]*said no: shops want/)
  assert.match(d('next', '--count', '0').out, /--count/)
}))
test('installed: a no stays a no; putting off is no way around it', () => using(SHOP, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const d = (...args) => r.node('.ai-kit/discover.mjs', args)
  const id = /added +(\w{8})/.exec(r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([IDEA])).out)[1]
  d('dismiss', id, '--why', 'not wanted')
  for (const day of [[], ['--until', '2020-01-01'], ['--until', '2999-01-01']]) assert.match(d('defer', id, '--why', 'later', ...day).out, /is dismissed: that is not put off/)
  assert.doesNotMatch(d('next').out, /# Cancel an order/)
}))
test('one damaged record does not hide the others', () => using(SHOP, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const d = (...args) => r.node('.ai-kit/discover.mjs', args)
  const id = /added +(\w{8})/.exec(r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([IDEA])).out)[1]
  const at = '.git/ai-kit-learning/opportunities.json'
  const all = JSON.parse(r.read(at))
  r.write(at, { ...all, came: { [id]: null }, decisions: { aaaaaaaa: null, bbbbbbbb: { state: 'done', kind: 'bug', title: 'x', at: 'yesterday' } }, ideas: { ...all.ideas, cccccccc: null, dddddddd: { title: 'half' } } })
  for (const command of [[], ['look'], ['worth'], ['next']]) assert.equal(d(...command).code, 0, command.join())
  assert.match(d().out, new RegExp(id))
}))
test('installed: put off until a day, first and last; a place at the front needs the owner', () => using(SHOP, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const d = (...args) => r.node('.ai-kit/discover.mjs', args)
  const id = /added +(\w{8})/.exec(r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([IDEA])).out)[1]
  assert.equal(d('defer', id).code, 2, 'a reason')
  assert.equal(d('defer', id, '--why', 'x', '--until', 'soon').code, 2)
  assert.equal(d('dismiss', id, '--why', 'x', '--until', '2999-01-01').code, 2)
  d('defer', id, '--why', 'after the season', '--until', '2999-01-01')
  assert.doesNotMatch(d('next').out, /# Cancel an order/)
  assert.match(r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([{ ...IDEA, title: 'Order can be cancelled' }])).out, /put off/)
  assert.match(d('defer', id, '--why', 'x', '--until', '2020-01-01').out, /a day after today/)
  assert.match(d('defer', id, '--why', 'x', '--until', '2998-01-01').out, /Sooner is the owner's decision/)
  assert.doesNotMatch(d('next').out, /# Cancel an order/, 'putting off again brings nothing forward')
  const kept = JSON.parse(r.read('.git/ai-kit-learning/opportunities.json'))
  kept.decisions[id].until = '2020-01-01'
  r.write('.git/ai-kit-learning/opportunities.json', kept)
  assert.match(d('next').out, /# Cancel an order/, 'its day has come')
  assert.equal(d('prefer', id, 'highest').code, 2)
  const asAgent = spawnSync('node', ['.ai-kit/discover.mjs', 'prefer', id, 'high'], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, CLAUDECODE: '1' } })
  assert.notEqual(asAgent.status, 0)
  assert.equal(d('prefer', id, 'high').code, 0)
  assert.match(d().out, /wanted first/)
}))
test('order: what the owner wants first or last moves the list; what was put off is not taken', () => {
  const x = (id, more = {}) => ({ id, kind: 'new feature', title: id, files: [], items: [], idea: { ...IDEA, basis: 'evidence', ...more } })
  const order = (wanted, decisions = {}) => rank([x('a'), x('b', { value: 1, impact: 1 })], { q: NONE, c: DEFAULTS, wanted, decisions })
  assert.deepEqual(order({}).map((y) => y.id), ['a', 'b'])
  assert.deepEqual(order({ b: 'high' }).map((y) => y.id), ['b', 'a'])
  assert.deepEqual(order({ a: 'low' }).map((y) => y.id), ['b', 'a'])
  const off = { a: { state: 'deferred' } }
  assert.deepEqual(choose(order({}, off), { count: 5 }).map((y) => y.id), ['b'])
  assert.equal(stateOf({ state: 'deferred', until: '2030-01-02' }, '2030-01-01'), 'deferred')
  assert.equal(stateOf({ state: 'deferred', until: '2030-01-02' }, '2030-01-02'), undefined)
  assert.equal(stateOf({ state: 'deferred' }, '2030-01-02'), 'deferred')
  assert.equal(gradeOf({ kind: 'duplicate' }), 'code-supported')
  assert.equal(gradeOf({ idea: { basis: 'speculative', evidence: [{ seen: 'x' }] } }), 'speculative')
})
test('installed: a false statement of the project is found, one of the kit itself is not its owner\'s work', () => using({ 'README.md': 'See `src/gone.js` for details.\n', 'src/a.js': 'export const a = 1\n' }, (r) => {
  // Without hooks there is no .claude/settings.json, which the kit's README names.
  r.kit('install', '--without', 'guard,session,auditor')
  r.merged()
  const { out } = r.node('.ai-kit/discover.mjs', ['--all'])
  assert.match(out, /README\.md:1: src\/gone\.js/)
  assert.doesNotMatch(out, /false statement: \.ai-kit\//)
}))
test('installed: often repaired is no task, and a place where a look starts', () => using({ 'src/a.js': 'export const total = 0\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  for (const n of [1, 2, 3]) { r.write('src/a.js', `export const total = ${n}\n`); r.commit(`fix: repair ${n}`) }
  assert.doesNotMatch(r.node('.ai-kit/discover.mjs', ['--all']).out, /again and again/)
  assert.match(r.node('.ai-kit/discover.mjs', ['look', '--sides', 'reliability']).out, /repaired most: is there one cause behind it\?: src\/a\.js \(3 repairs\)/)
}))
test('was it worth it: asked when it can be known, answered with what was seen, and never by being finished', () => {
  const kept = () => ({ decisions: { a: { state: 'done', kind: 'automation', title: 'A', at: '2030-01-01T10:00:00Z' }, b: { state: 'done', kind: 'bug', title: 'B', at: '2030-01-01T10:00:00Z' }, c: { state: 'accepted', kind: 'automation' } }, ideas: { a: { success: 'fewer calls' }, b: {}, c: { success: 'x' } }, came: {} })
  const k = kept()
  assert.deepEqual(unanswered(k, '2030-01-14').map((x) => [x.id, x.due]), [['a', false]], 'only what promised something, and not at once')
  assert.equal(unanswered(k, '2030-01-15')[0].due, true)
  assert.equal(delivered('automation', k), 1, 'finished is no success')
  const say = (x, id = 'a') => answerWorth(k, id, x, '2030-01-15T00:00:00Z')
  assert.throws(() => say({ is: 'yes' }), /--saw/)
  assert.throws(() => say({ is: 'no', saw: 'nobody opened it' }), /--misjudged/)
  assert.throws(() => say({ is: 'no', saw: 'x', misjudged: 'bad luck' }), /one of wrong problem/)
  assert.throws(() => say({ is: 'great', saw: 'x' }), /yes \| partly/)
  assert.throws(() => say({ is: 'yes', saw: 'x' }, 'c'), /no finished entry/)
  for (const again of [undefined, 'soon', '2030-01-15', '2030-13-01']) assert.throws(() => say({ is: 'later', again }), /--again/)
  say({ is: 'later', again: '2030-03-01' })
  assert.deepEqual(unanswered(k, '2030-02-28').map((x) => x.due), [false])
  assert.equal(delivered('automation', k), 1, 'put off is no answer')
  say({ is: 'no', saw: 'nobody opened it in two weeks', misjudged: 'nobody used it' })
  assert.deepEqual(unanswered(k, '2031-01-01'), [])
  assert.ok(delivered('automation', k) < 1 && delivered('automation', k) >= 0.7)
  assert.equal(delivered('bug', k), 1)
  assert.deepEqual(misjudgements(k).map((x) => [x.what, x.times, x.last]), [['nobody used it', 1, 'A']])
})
test('was it worth it: the answer moves the order and lifts nothing over a limit', () => {
  const x = (id, kind) => ({ id, kind, title: id, files: [], items: ['p'], idea: { ...IDEA, type: kind } })
  const list = (is) => rank([x('a', 'automation')], { q: NONE, c: DEFAULTS, came: { z: { is, kind: 'automation', title: 'Z' }, y: { is, kind: 'automation', title: 'Y' } } })[0]
  assert.ok(list('yes').score > list('partly').score && list('partly').score > list('no').score)
  assert.equal(list('yes').plain, list('no').plain)
})
test('installed: a look asks first what came of the last work', () => using({ 'src/a.js': 'export const a = 1\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const keep = `import('${r.dir}/.ai-kit/state.mjs').then((m) => m.save('opportunities', { ideas: { abcdef01: { id: 'abcdef01', type: 'automation', title: 'Reminders', files: ['src/a.js'], evidence: [], success: 'fewer calls' } }, decisions: { abcdef01: { state: 'done', kind: 'automation', title: 'Reminders', at: '2020-01-01T00:00:00Z' } } }, '${r.dir}'))`
  execFileSync('node', ['-e', keep], { cwd: r.dir })
  const kit = (...args) => r.node('.ai-kit/discover.mjs', args)
  assert.match(kit('worth').out, /abcdef01 {2}ASK NOW .*Reminders - promised: fewer calls/)
  assert.match(kit('look').out, /# Look back first[\s\S]*abcdef01 Reminders/)
  assert.match(kit().out, /1 finished improvement\(s\): nobody has said/)
  assert.match(kit('worth', 'abcdef01', 'no', '--saw', 'nobody opened it', '--misjudged', 'nobody used it').out, /counts 90% of its worth.*Next time ask: Who will meet it/)
  assert.doesNotMatch(kit('look').out, /Look back first/)
  assert.match(kit('look').out, /# What earlier choices got wrong\n- nobody used it, 1 time/)
}))
