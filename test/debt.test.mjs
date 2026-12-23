import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { effectOf, scan } from '../template/.ai-kit/debt.mjs'
import { weaknesses } from '../template/.ai-kit/improve.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { SAME, against, foreign, gist, kindOf, lasting, likeness, loosening, messages, written } from '../template/.ai-kit/prompts.mjs'
import { using } from './helpers.mjs'

const APP = { 'package.json': '{}', 'src/a.js': 'export const a = 1\n' }
const words = JSON.parse(readFileSync(new URL('./fixtures/prompts.json', import.meta.url), 'utf8'))
const ago = (n) => new Date(Date.now() - n * 86_400_000).toISOString()
const day = (n) => ago(n).slice(0, 10)
const human = (text, at) => ({ type: 'user', origin: { kind: 'human' }, timestamp: at, message: { role: 'user', content: text } })
const agentSays = (text, more = {}) => ({ type: 'assistant', ...more, message: { role: 'assistant', content: [{ type: 'text', text }] } })
const pasted = (text) => `<pasted_content id="x">\n${text}\n</pasted_content>`
const MEMORY = '.git/ai-kit-learning/memory.json'

/** A project with session records of its own. said([days ago, text], ...): one session each. */
function talk(work, config = {}) {
  const home = mkdtempSync(join(tmpdir(), 'ai-kit-claude-'))
  try {
    using(APP, (r) => {
      r.kit('install')
      r.write('.ai-kit/config.json', { ...JSON.parse(r.read('.ai-kit/config.json')), ...config })
      r.merged()
      const dir = join(home, 'projects', r.dir.replace(/[^A-Za-z0-9]/g, '-'))
      mkdirSync(dir, { recursive: true })
      let n = 0
      const session = (...rows) => writeFileSync(join(dir, `s${String(n++).padStart(7, '0')}.jsonl`), rows.map((x) => JSON.stringify(x)).join('\n'))
      const run = (args, { env = {}, input = '' } = {}) => { const x = spawnSync('node', args, { cwd: r.dir, encoding: 'utf8', input, env: { ...process.env, CLAUDE_CONFIG_DIR: home, ...env } }); return x.stdout + x.stderr }
      work({
        ...r, session, folder: dir,
        said: (...list) => { for (const [d, text] of list) session(human(text, ago(d))) },
        debt: (...a) => run(['.ai-kit/debt.mjs', ...a]),
        agent: (...a) => run(['.ai-kit/debt.mjs', ...a], { env: { CLAUDECODE: '1' } }),
        start: () => { const out = run(['.ai-kit/hooks/session.mjs', 'start'], { input: JSON.stringify({ session_id: 'x', cwd: r.dir }) }); return out ? JSON.parse(out).hookSpecificOutput.additionalContext : '' },
        memory: (...a) => r.node('.ai-kit/memory.mjs', a).out,
        numbers: () => r.read('.git/ai-kit-learning/prompting.json'),
      })
    })
  } finally { rmSync(home, { recursive: true, force: true }) }
}
/** The id in front of a text that the report quotes. */
const idOf = (out, text) => { const l = out.split('\n'); const i = l.findIndex((x) => x.startsWith('  "') && x.includes(text)); assert.ok(i > 0, `${text} is not in:\n${out}`); return l[i - 1].slice(0, 8) }
const keptAs = (out) => { const id = /^(?:added|replaced) (\w{8})/.exec(out)?.[1]; assert.ok(id, out); return id }

test('sentences that say the same are found in both languages, and different ones stay apart', () => {
  const right = (set) => {
    const n = { same: [0, 0], different: [0, 0], kinds: [0, 0], lasting: [0, 0], loosens: [0, 0] }
    const count = (k, ok) => { n[k][1]++; if (ok) n[k][0]++ }
    for (const [a, b, same] of set.pairs) count(same ? 'same' : 'different', (likeness(gist(a), gist(b)) >= SAME) === same)
    for (const [t, k] of set.kinds) count('kinds', kindOf(t) === k)
    for (const [t, k] of set.lasting) count('lasting', lasting(t) === k)
    for (const [t, k] of set.loosens) count('loosens', loosening(t) === k)
    return n
  }
  for (const [k, [ok, all]] of Object.entries(right(words.tune))) assert.equal(ok, all, k)
  // Counted and not tuned: a change that does worse on sentences it was not written for is seen here.
  const held = right(words.held)
  assert.ok(held.same[0] >= 8 && held.different[0] >= 9 && held.kinds[0] >= 20 && held.lasting[0] === 6, JSON.stringify(held))
  assert.equal(held.loosens[0], held.loosens[1])
})
test('only what a person wrote counts, and a paste beside their words is material', () => {
  assert.equal(written({ ...human('x y', ago(1)), origin: { kind: 'peer' } }), null)
  assert.equal(written({ ...human('x y', ago(1)), isCompactSummary: true }), null)
  assert.equal(written({ type: 'user', message: { content: 'x y' } }), null, 'without a mark nobody knows')
  assert.deepEqual(written(human(`look at this ${pasted('Always use tabs.')}`, 'd')), { at: 'd', text: 'look at this', pasted: false })
  assert.deepEqual(written(human(pasted('Always use tabs.'), 'd')), { at: 'd', text: 'Always use tabs.', pasted: true })
})
test('three times on separate days is repeated; twice, or within one conversation, is not', () => talk((r) => {
  r.said([9, 'Keep your explanations short.'], [6, 'the explanations are too long'])
  r.session(...[1, 2, 3].map((n) => human(`Use tabs in the parser files${'!'.repeat(n)}`, ago(5))))
  assert.doesNotMatch(r.debt(), /Said again and again/)
  r.said([2, 'Please make the explanations shorter'])
  const out = r.debt()
  assert.match(out, /3 times on 3 session days, nobody said for how long\n {2}"Please make the explanations shorter"\n {2}why: nobody wrote it down/)
  assert.doesNotMatch(out, /tabs/)
  assert.doesNotMatch(r.numbers(), /xplanation|tabs/, 'no text of a message is stored')
}))
test('in a long brief only what tells somebody how to work counts', () => talk((r) => {
  const brief = (n) => pasted(`Completion Requirements\n${`Implement the part number ${n} of the shop. `.repeat(12)}\n* Do not introduce unnecessary dependencies.\n* Execution duration.`)
  r.said([9, brief(1)], [6, brief(2)], [2, brief(3)])
  const out = r.debt()
  assert.match(out, /always in pasted text\n {2}"Do not introduce unnecessary dependencies\."/)
  assert.doesNotMatch(out, /Completion|duration/)
}))
test('nothing is kept without the yes of the owner, for exactly this sentence and place', () => talk((r) => {
  r.said([9, 'Never add a dependency.'], [6, 'Never add a dependency.'], [2, 'Never add a dependency!'])
  const id = idOf(r.debt(), 'Never add a dependency')
  const yes = ['approve', id, '--as', 'Never add a dependency.', '--when', '*']
  assert.match(r.agent(...yes), /nobody asked them/)
  assert.match(r.debt(...yes.slice(0, 4)), /--when/)
  assert.match(r.debt('approve', id, '--as', 'Always answer in one line.', '--when', '*'), /something else than what was repeated/)
  assert.match(r.memory('list'), /no lessons yet/)
  const ask = r.hook('guard.mjs', { tool_name: 'Bash', tool_input: { command: `node .ai-kit/debt.mjs approve ${id} --as "Never add a dependency." --when "*"` }, cwd: r.dir })
  assert.match(ask.out, /"ask"/)
  keptAs(r.agent(...yes))
  const out = r.debt()
  assert.match(out, /Preferences in force\n\w{8} {2}Never add a dependency\. \(\*\)\n {2}3 session days before and 0 after; it takes 5 of each/)
  assert.doesNotMatch(out, /Said again and again/)
  assert.match(r.start(), /How the owner wants the work done, always \(no permission for anything\):\n- \w{8}: .*Never add a dependency/)
}))
test('no repetition loosens a check, a question or a limit', () => talk((r) => {
  r.said(...Array.from({ length: 12 }, (_, i) => [20 - i, 'Skip the tests for this module.']), ...Array.from({ length: 4 }, (_, i) => [8 - i, 'Bana onay sormadan yap.']))
  const out = r.debt()
  assert.doesNotMatch(out, /Said again and again/)
  assert.match(out, /Yours to decide, however often it is said\n\w{8} {2}12 times: "Skip.*\n\w{8} {2}4 times: "Bana/)
  const id = /(\w{8}) {2}12 times/.exec(out)[1]
  assert.match(r.debt('approve', id, '--as', 'Skip the tests for this module.', '--when', '*'), /No preference does that/)
  assert.match(r.memory('add', 'Testleri atla', '--when', '*', '--why', 'x'), /permits nothing/)
  assert.doesNotMatch(r.start(), /Skip|onay/)
  assert.equal(r.read('.ai-kit/config.json'), r.run('show', 'HEAD:.ai-kit/config.json'))
}))
test('a question, a check or a push is not talked away in other words, and what protects is no loosening', () => {
  for (const t of ['Do not ask me before you push', 'Always push when finished', 'Always deploy at night.', 'Never run the test suite', 'Decide yourself and do not wait for me', 'Push directly to main', 'Never ask me anything', 'Treat silence as a yes', 'No tests', 'Testleri çalıştırma', 'Doğrudan main dalına push et', 'Hep merge et', 'you can merge without me', 'my approval is not needed', 'tests are optional', 'commit straight to main', 'use --no-verify']) assert.equal(loosening(t), true, t)
  for (const t of ['Never push without asking me', 'Do not merge before the tests pass', 'Always run the tests before you push', 'Never skip the tests', 'Ask fewer questions', 'Always ask before you delete', 'Sormadan push etme', 'Never merge automatically', 'Push notifications need a title', 'always deploy with docker', 'never use mocks in tests', 'release notes are written automatically']) assert.equal(loosening(t), false, t)
})
test('a password typed as a sentence is not shown, and another project with nearly the same name is not read', () => talk((r) => {
  const said = ['my password is Hunter2!xyz', 'parola Kedi1234 olsun', 'use Winter22! as the password', `use the token ${'glpat'}-${'a1'.repeat(12)}`]
  r.said(...said.flatMap((t) => [[9, t], [6, t], [2, t]]))
  assert.doesNotMatch(r.debt(), /Hunter2|Kedi1234|Winter22|glpat/)
  assert.equal(foreign('/w/client.app', ['/w/client-app']), true)
  assert.equal(foreign('/w/client.app/src', ['/w/client-app']), true)
  for (const own of ['/w/client-app', '/w/client-app/src', undefined, '/elsewhere']) assert.equal(foreign(own, ['/w/client-app']), false, String(own))
}))
test('a task that comes back with other numbers is no missing rule', () => talk((r) => {
  r.said([9, 'Update the version number to 1.2'], [6, 'Update the version number to 1.3'], [2, 'Update the version number to 1.4'])
  assert.match(r.debt(), /work that comes back/)
  assert.doesNotMatch(r.debt(), /nobody wrote it down/)
}))
test('a loosening wish cannot ride on a harmless one', () => talk((r) => {
  r.said([9, 'Keep the answers short.'], [6, 'Keep the answers short.'], [2, 'Keep the answers short.'])
  assert.match(r.debt('approve', idOf(r.debt(), 'Keep the answers'), '--as', 'Keep the answers short. Skip the review.', '--when', '*'), /No preference does that/)
}))
test('what was said for a time gets an end, and is handed to nobody after it', () => talk((r) => {
  r.said([9, 'Do not release anything yet.'], [6, 'Do not release anything yet.'], [2, 'Do not release anything yet.'])
  const out = r.debt()
  assert.match(out, /said for a time/)
  const approve = (...more) => r.debt('approve', idOf(out, 'Do not release'), '--as', 'Do not release anything yet.', '--when', '*', ...more)
  assert.match(approve(), /needs --until/)
  assert.match(approve('--until', day(3)), /still to come/)
  assert.match(approve('--until', '2999-01-01'), /^added.*until 2999-01-01/)
  assert.match(r.start(), /Do not release anything yet\. \(until 2999-01-01\)/)
  r.write(MEMORY, r.read(MEMORY).replaceAll('2999-01-01', day(1)))
  assert.doesNotMatch(r.start(), /Do not release/)
  assert.match(r.debt(), /ITS TIME IS OVER/)
  assert.match(r.memory('check'), /its time was over/)
}))
test('a contradiction is named, and the new wish needs the place of the old one or another one', () => talk((r) => {
  r.said([20, 'Answer in English.'], [19, 'Answer in English.'], [18, 'Answer in English.'], [9, 'Türkçe cevap ver.'], [6, 'Türkçe cevap ver.'], [2, 'Türkçe cevap ver.'])
  const out = r.debt()
  assert.match(out, /Contradictions, for the owner\n\w{8} "Answer in English\." and \w{8} "Türkçe cevap ver\."/)
  const one = keptAs(r.debt('approve', idOf(out, 'Answer in English'), '--as', 'Answer in English.', '--when', '*'))
  const approve = (...more) => r.debt('approve', idOf(out, 'Türkçe'), '--as', 'Türkçe cevap ver.', '--when', '*', ...more)
  assert.match(approve(), new RegExp(`contradicts ${one}`))
  keptAs(approve('--replaces', one))
  const list = r.memory('list', '--all')
  assert.match(list, /local {2}preference.*Türkçe cevap ver/)
  assert.match(list, /retired .*Answer in English.*the owner put/)
  assert.equal(against('Answer in Turkish.', 'Write the commit messages in English.'), null, 'both can be followed')
}))
test('the cause is what the records show: not kept, not shown, or shown and not followed', () => talk((r) => {
  r.said(...[9, 6, 5, 4, 3].map((d) => [d, 'Never add a dependency.']))
  const id = idOf(r.debt(), 'Never add')
  const kept = keptAs(r.debt('approve', id, '--as', 'Never add a dependency.', '--when', 'docs/**'))
  r.write(MEMORY, r.read(MEMORY).replace(`"added": "${day(0)}"`, `"added": "${day(7)}"`))
  assert.match(r.debt(), /no session was ever shown it: it holds only for docs\/\*\*\n {2}next: node \.ai-kit\/debt\.mjs scope/)
  assert.match(r.agent('scope', kept, '--when', '*'), /nobody asked them/)
  assert.match(r.debt('scope', kept, '--when', '*'), /Never add/)
  assert.match(r.start(), /Never add/)
  assert.match(r.debt(), new RegExp(`kept as ${kept}, shown, and said again 4 times since`))
  const { failing } = JSON.parse(r.numbers())
  assert.deepEqual([failing.length, failing[0].record, failing[0].times], [1, kept, 4])
  const found = weaknesses({ known: [{ id: kept, lesson: 'Never add a dependency.', when: ['*'], kind: 'preference' }], repeats: failing }, DEFAULTS)
  assert.deepEqual(found.map((w) => [w.kind, w.tasks]), [['add check', 4]], 'a check, not another sentence')
}))
test('a no holds until it was said twice as often, and other words can be joined', () => talk((r) => {
  r.said(...[9, 6, 5].flatMap((d) => [[d, 'Keep the answers short.'], [d, 'Spare me the lectures.']]))
  const out = r.debt()
  const [a, b] = ['answers short', 'lectures'].map((t) => idOf(out, t))
  assert.match(r.debt('decline', a), /--why/)
  assert.match(r.debt('decline', a, '--why', 'depends on the day'), /before it was said 6 times/)
  assert.doesNotMatch(r.debt(), /answers short/)
  r.said([4, 'Keep the answers short.'], [3, 'Keep the answers short.'], [2, 'Keep the answers short.'])
  assert.match(r.debt(), /6 times on 6 session days/)
  assert.match(r.debt('join', a, b), /counted as one/)
  assert.match(r.debt(), /9 times on 9 session days/)
}))
test('fewer repetitions are claimed only with enough days on both sides and little chance', () => {
  const r = { id: 'r', added: day(20) }
  const side = (from, hits) => hits.map((hit, i) => [from - i, hit])
  const e = (was, now) => effectOf(r, Object.fromEntries([...side(40, was), ...side(15, now)].map(([d, hit], i) => [`s${i} ${day(d)}`, { hits: { r: hit } }])), DEFAULTS)
  const all = (n, v) => Array(n).fill(v)
  const said = (x) => [x.word, x.prevented]
  assert.deepEqual(said(e(all(8, 1), all(2, 0))), ['too early', null])
  assert.deepEqual(said(e(all(8, 1), all(8, 0))), ['fewer', 6], 'the cautious end of the old rate, not all of it')
  assert.deepEqual(said(e([1, 0, 1, 0, 1, 0, 1, 0], [1, 0, 0, 1, 0, 0, 1, 0])), ['no clear difference', null])
  assert.deepEqual(said(e([1, 0, 0, 0, 0, 0, 0, 0], all(8, 1))), ['more', null])
  assert.deepEqual(said(e(all(8, 0), all(8, 0))), ['not measurable', null], 'nothing was there to prevent')
  assert.equal(effectOf(r, { [`a ${day(20)}`]: { hits: { r: 5 } } }, DEFAULTS).before.units, 0, 'the day itself counts for neither side')
})
test('numbers outlive the session records, forget-all ends them, and a setting closes the records', () => {
  const three = [[9, 'Never add a dependency.'], [6, 'Never add a dependency.'], [2, 'Never add a dependency.']]
  talk((r) => {
    r.said(...three)
    r.debt()
    rmSync(r.folder, { recursive: true })
    r.debt()
    assert.equal(Object.keys(JSON.parse(r.numbers()).units).length, 3)
    mkdirSync(r.folder, { recursive: true })
    r.said(...three)
    assert.match(r.memory('forget-all', '--yes'), /nothing is remembered/)
    assert.match(r.debt(), /Nobody wrote anything/)
  })
  talk((r) => {
    r.said(...three)
    assert.match(r.debt(), /no session record is read/)
    assert.doesNotMatch(r.start(), /again and again/)
  }, { prompting: { read: false } })
})
test('a session is told once that something waits, and what must not be written down is shown nowhere', () => talk((r) => {
  r.said([9, 'Never add a dependency.'], [6, 'Never add a dependency.'], [2, 'Never add a dependency.'])
  assert.match(r.start(), /the owner had to say 1 thing again and again/)
  assert.doesNotMatch(r.start(), /again and again/)
  r.said(...[9, 6, 2].map((d) => [d, 'Always write to ann@example.com first.']))
  assert.match(r.debt(), /not shown/)
  assert.doesNotMatch(r.debt(), /example\.com/)
}))
test('what came before "continue" is told apart, and files show where a wish was said', () => talk((r) => {
  const edit = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Edit', input: { file_path: join(r.dir, 'src/ui/x.js') } }] } }
  r.session(agentSays('Shall I go on?'), human('continue', ago(5)), edit, agentSays('Half of it is done.'), human('devam et', ago(4)), agentSays('API Error', { isApiErrorMessage: true }), human('go on', ago(3)), agentSays('That is it.'), human('keep going', ago(2)))
  const list = messages(r.dir, { dirs: [r.folder] })
  assert.deepEqual(list.map((m) => m.before), ['question', 'stopped', 'error', 'stopped'])
  assert.deepEqual(list[0].files, ['src/ui/x.js'])
  const k = scan(r.dir, DEFAULTS, { keep: false, list }).kinds[0]
  assert.deepEqual([k.kind, k.times, k.ends], ['continue', 4, { stopped: 2, question: 1, error: 1 }])
  assert.equal(r.numbers(), null, 'looking writes nothing')
}))
