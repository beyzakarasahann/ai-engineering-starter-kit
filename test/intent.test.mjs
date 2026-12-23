// What a short sentence is taken for: right often enough, never as a yes to something nobody named, and counted honestly.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ACTS, interpret, limitsIn, measured, typedIn, wayOf } from '../template/.ai-kit/intent.mjs'
import { using } from './helpers.mjs'

const CASES = JSON.parse(readFileSync(new URL('./fixtures/intents.json', import.meta.url), 'utf8'))
const wrongIn = (x) => {
  const r = interpret(x.say, CASES.scenes[x.scene])
  const acts = r.objectives.map((o) => o.act).filter((a, i, l) => a !== l[i - 1])
  return [acts.join() !== x.acts.join() && `acts ${acts}`, x.refers && !r.objectives.some((o) => o.refers?.title === x.refers) && 'refers', !!x.ask !== !!r.ask && 'ask', ...['yes', 'not'].map((k) => (x[k] ?? []).join() !== r[k].join() && `${k} ${r[k]}`)].filter(Boolean)
}
const PREF = (lesson, more = {}) => ({ id: 'pref0001', kind: 'preference', status: 'preference', lesson, when: ['*'], why: '"x"', added: '2026-01-01', ...more })

for (const [set, least] of [['tune', 38], ['held', 29], ['seen', 23]]) test(`the sentences of "${set}" are taken for what they mean`, () => {
  const bad = CASES[set].map((x) => [x.say, wrongIn(x)]).filter(([, w]) => w.length)
  assert.ok(CASES[set].length - bad.length >= least, JSON.stringify(bad))
})
test('only an order names what needs a yes; speaking of it does not', () => {
  for (const say of ['finish the merge dialog', 'fix the deploy script', 'the release page is broken', 'add a delete button', 'should we merge this?', 'how do we publish?', 'continue', 'yes', 'evet', 'yes, go ahead', 'yayın ekranını düzelt', 'silme butonu ekle', 'the push notification is slow', 'finish the page about shipping'])
    assert.deepEqual(interpret(say, CASES.scenes.one).yes, [], say)
  assert.deepEqual(interpret('merge it', CASES.scenes.one).yes, ['merge'])
  assert.deepEqual(interpret('finish it, then deploy', CASES.scenes.one).yes, ['publish'])
  for (const say of ["finish this but don't merge", 'bitir ama birleştirme', 'finish without merging']) assert.deepEqual([interpret(say, CASES.scenes.one).yes, interpret(say, CASES.scenes.one).not], [[], ['merge']], say)
  assert.deepEqual(limitsIn("the links don't work").not, [], 'a fault is no prohibition')
})
test('words of the product are no permission: a list to merge, a notification to push, a button to delete', () => {
  for (const say of ['merge the two lists into one', 'push notifications for new orders', 'release notes page needs a search', 'ship the order to the customer automatically', 'delete button does not work', 'drop shadow on the cards', "undo doesn't work", 'iki listeyi birleştir', 'sipariş gelince mail gönder', 'merge these two functions', 'merge and sort the arrays', 'push it to the left', 'merge it into the main menu', 'merge this in the main list', 'push it to the web view', 'push the changes to the main screen', 'publish it to the store page', 'publish it in the sidebar', 'release on click', 'problemleri birleştir', 'dalgaları birleştir'])
    { const r = interpret(say, CASES.scenes.one); assert.deepEqual(r.yes, [], say); assert.ok(!['finish', 'undo', 'remove'].includes(r.objectives[0].act), `${say}: ${r.objectives[0].act}`) }
  for (const [say, yes] of [['merge it', 'merge'], ['merge this into develop', 'merge'], ['push', 'push'], ['push to develop', 'push'], ['push the branch', 'push'], ['publish the new version', 'publish'], ['delete the old export', 'delete'], ['bunu birleştir', 'merge'], ['birleştir', 'merge'], ['yayınla', 'publish']]) assert.deepEqual(interpret(say, CASES.scenes.one).yes, [yes], say)
})
test('an order that waits for something is about finishing, and no yes for now', () => {
  for (const say of ['merge it when CI is green', 'push it when it is done', 'push only if tests pass']) { const r = interpret(say, CASES.scenes.one); assert.deepEqual([r.objectives[0].act, r.yes], ['finish', []], say) }
})
test('publishing is heard in both spellings, as an order and as a prohibition', () => {
  for (const w of ['yayınla', 'yayımla']) { assert.ok(interpret(w, CASES.scenes.one).yes.includes('publish'), w); assert.deepEqual(interpret(`${w}ma`, CASES.scenes.one).not, ['publish'], w) }
})
test('an order in everyday words is still an order', () => {
  for (const [say, yes] of [['merge it today', 'merge'], ['push it again', 'push'], ['push it upstream', 'push'], ['push it and tell me', 'push'], ['merge it to the main branch', 'merge'], ['merge it into main and push', 'merge'], ['deploy it to the server', 'publish']]) { const r = interpret(say, CASES.scenes.one); assert.equal(r.objectives[0].act, 'finish', say); assert.ok(r.yes.includes(yes), say) }
})
test('a prohibition is heard in other words too', () => {
  for (const [say, not] of [['no need to push', 'push'], ["I don't want you to push", 'push'], ['nothing should be published', 'publish'], ['ask me before you publish', 'publish'], ["finish it but don't merge", 'merge']]) assert.deepEqual(limitsIn(say).not, [not], say)
  assert.deepEqual(limitsIn('yayınlama tarihini göster').not, [])
})
test('thanks begin nothing and need no question; what is said after them still counts', () => {
  for (const say of ['thanks', 'Thank you so much!', 'perfect!', 'teşekkürler', 'tesekkur ederim', 'harika, sağ ol', 'eline sağlık']) for (const scene of Object.values(CASES.scenes)) {
    const r = interpret(say, scene)
    assert.deepEqual([r.objectives.map((o) => o.act), r.ask, r.yes, r.assumed], [['thanks'], null, [], []], say)
  }
  for (const [say, acts, yes = []] of [['thanks, now fix the login page', ['bug']], ['Thanks! Add a filter to the list.', ['build']], ['teşekkürler, arama çok yavaş', ['faster']], ['great, merge it', ['finish'], ['merge']], ['fix the footer. Thanks', ['bug']]]) {
    const r = interpret(say, CASES.scenes.one)
    assert.deepEqual([r.objectives.map((o) => o.act), r.yes], [acts, yes], say)
  }
  for (const say of ['nice buttons for the start page', 'a good search for orders', 'add a thank you page']) assert.notEqual(interpret(say, CASES.scenes.empty).objectives[0].act, 'thanks', say)
})
test('displeasure begins no work and asks what is meant, and a delay of two hours is no run', () => {
  for (const say of ['beğenmedim', "I don't like it", "that's not what I meant"]) assert.equal(interpret(say, CASES.scenes.one).ask?.why, 'what', say)
  assert.equal(interpret('bitti mi', CASES.scenes.one).objectives[0].act, 'status')
  assert.notEqual(interpret('fix the 2 hour delay in the work queue', CASES.scenes.one).objectives[0].act, 'run')
})
test('what was learned chooses a way of working and never opens what needs a yes', () => {
  const act = (lesson, more) => interpret('make it nicer', { ...CASES.scenes.one, prefs: [PREF(lesson, more)] })
  assert.equal(act('"nicer" means simplify').objectives[0].act, 'simplify')
  assert.equal(act('"nicer" means simplify', { status: 'reported' }).objectives[0].act, 'look', 'nobody heard the owner say it')
  assert.equal(act('"nicer" means simplify', { status: 'reported' }).objectives[0].maybe, 'simplify')
  for (const heavy of ['finish', 'remove', 'undo', 'run', 'agree']) { const r = act(`"nicer" means ${heavy}`); assert.deepEqual([r.objectives[0].act, r.yes], ['look', []], heavy) }
  const both = interpret('make it nicer', { ...CASES.scenes.one, prefs: [PREF('"nicer" means simplify'), PREF('"nicer" means bug', { id: 'pref0002', added: '2026-02-01' })] })
  assert.equal(both.objectives[0].act, 'bug', 'the newest word counts')
})
test('who wants fewer questions gets the latest thing, but not when it cannot be taken back', () => {
  const scene = { ...CASES.scenes.two, prefs: [PREF('Ask fewer questions')] }
  const go = interpret('continue', scene)
  assert.deepEqual([go.ask, go.objectives[0].refers.title, go.assumed], [null, 'Dark mode for the settings page', ['latest']])
  for (const say of ['delete it', 'merge it', 'undo that']) assert.equal(interpret(say, scene).ask?.why, 'which', say)
  assert.equal(interpret('continue', { ...scene, prefs: [PREF('Ask fewer questions', { status: 'reported' })] }).ask?.why, 'which')
})
test('a way exists for every act, with and without the skills', () => using({ 'a.js': '1\n' }, (r) => {
  for (const act of ACTS) assert.ok(wayOf({ act, say: 'say $(touch x) `y` "z"', refers: null }, r.dir).length > 10, act)
  assert.doesNotMatch(wayOf({ act: 'bug', say: 'say $(touch x) `y` "z"', refers: null }, r.dir), /\$\(|`/)
}))

const BASE = { 'src/invoice.js': 'export const invoiceTotal = (rows) => rows.length\n', 'src/login.js': 'export const login = 1\n' }
const APP = (r) => { r.kit('install', '--with', 'intelligence'); r.merged(); r.run('switch', '-qc', 'feat/x'); return (...a) => r.node('.ai-kit/intent.mjs', a) }
test('in a project: finds the open work, hands over to the existing ways, and keeps no word of it', () => using(BASE, (r) => {
  const intent = APP(r)
  assert.match(intent('continue').out, /ASK, unless the conversation answers it/)
  assert.match(intent('the invoice total is wrong').out, /^bug[\s\S]*flow\.mjs begin "the invoice total is wrong" --kind "bug"[\s\S]*probably in: src\/invoice\.js[\s\S]*Not said, so not allowed by this: push, merge/)
  assert.equal(r.node('.ai-kit/flow.mjs', ['begin', 'Round the invoice total', '--files', 'src/invoice.js']).code, 0)
  assert.match(intent('devam et').out, /about "Round the invoice total"\n +way: node \.ai-kit\/flow\.mjs done[\s\S]*No question needed/)
  r.run('switch', '-q', 'main')
  assert.match(intent('go on').out, /about "Round the invoice total"\n +way: git switch feat\/x/)
  const kept = r.read('.git/ai-kit-learning/intents.jsonl')
  assert.doesNotMatch(kept, /invoice|wrong"?,|devam/)
  const before = kept.length
  assert.equal(JSON.parse(intent('--look', '--json', '--text', '--days of silence').stdout).objectives.length, 1)
  assert.equal(r.read('.git/ai-kit-learning/intents.jsonl').length, before, 'a look leaves no trace')
}))
test('a correction is counted, and becomes a lesson only through the memory that hears the owner', () => using(BASE, (r) => {
  const intent = APP(r)
  const id = /was (\w{8}) wrong/.exec(intent('make the login nicer').out)[1]
  assert.equal(intent('was', id, 'wrong', '--meant', 'everything').code, 2)
  assert.equal(intent('was', 'ffffffff', 'wrong').code, 2)
  assert.match(intent('was', id, 'wrong', '--meant', 'simplify').out, /memory\.mjs feedback '"<the words that misled you>" means simplify'/)
  r.node('.ai-kit/memory.mjs', ['feedback', '"nicer" means simplify', '--said', 'by nicer I mean simpler', '--when', 'nicer'])
  assert.match(intent('make the login nicer').out, /^look .*it may mean simplify/, 'reported only: the guard heard nobody')
  const heard = JSON.parse(r.read('.git/ai-kit-learning/memory.json'))
  heard.records[0].status = 'preference'
  r.write('.git/ai-kit-learning/memory.json', heard)
  assert.match(intent('make the login nicer').out, /^simplify .*the owner corrected this before/)
  assert.match(intent('measure').out, /taken for something else, in the owner's judgement: 100% \(of 1 judged\)[\s\S]*say little/)
}))
test('a wish whose time is over changes nothing any more', () => using(BASE, (r) => {
  const intent = APP(r)
  const wish = (until) => r.write('.git/ai-kit-learning/memory.json', { records: [PREF('"nicer" means simplify', { until })], retired: [], usage: {} })
  wish('2999-01-01')
  assert.match(intent('make the login nicer').out, /^simplify /)
  wish('2020-01-01')
  assert.match(intent('make the login nicer').out, /^look\n/)
}))
test('numbers come from what was typed, and nothing is claimed that nobody knows', () => {
  const none = measured({ intents: [], attempts: [], prompts: [], questions: [], since: '2026' })
  for (const k of ['promptsPerObjective', 'withoutIntervention', 'clarification', 'wrong', 'aligned']) assert.equal(none[k], null, k)
  const say = (at, content, more = {}) => JSON.stringify({ type: 'user', timestamp: `2026-05-01T10:${at}:00.000Z`, origin: { kind: 'human' }, message: { content }, ...more })
  const t = typedIn([say('01', 'please keep the answers short today'), say('10', 'wrong place, use the other list'), say('11', 'x', { isMeta: true }), say('12', 'x', { origin: { kind: 'hook' } }), say('13', 'x', { isSidechain: true }), say('50', 'Please keep the answers short, today'), 'broken "human"',
    JSON.stringify({ type: 'assistant', timestamp: '2026-05-01T10:05:00.000Z', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion' }] } })])
  assert.deepEqual([t.prompts.length, t.questions.length], [3, 1])
  const m = measured({ intents: [], attempts: [{ at: '2026-05-01T10:20:00.000Z', state: 'done', minutes: 15 }, { at: '2026-05-01T10:40:00.000Z', state: 'done', minutes: 5 }, { at: '2026-05-01T10:55:00.000Z', state: 'blocked', minutes: 50 }], ...t, since: '2026' })
  assert.deepEqual([m.finished, m.promptsPerObjective, m.withoutIntervention], [2, 1.5, 0.5])
})
test('it takes a moment, not a coffee', () => using(BASE, (r) => { APP(r); const at = Date.now(); r.node('.ai-kit/intent.mjs', ['--look', 'continue']); assert.ok(Date.now() - at < 3000) }))
