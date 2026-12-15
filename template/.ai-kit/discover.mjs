#!/usr/bin/env node
// What is worth doing next, although nobody asked? Puts dead code, hotspots, repeated failures and stale
// lessons into one ranked list, and writes the task for an entry. Changes nothing.
//   node .ai-kit/discover.mjs                        the best entries (--all: every one, --json)
//   node .ai-kit/discover.mjs brief <id>             a complete task description, ready for a session or an agent
//   node .ai-kit/discover.mjs accept|done <id>       and: dismiss <id> --why "..."
// Every answer moves later rankings: kinds that are dismissed sink, kinds that are accepted rise.
import { classify, config, isMain } from './lib.mjs'
import { tree, wrong } from './docs.mjs'
import { hygiene, lineAge } from './hygiene.mjs'
import { gather, proposals } from './learn.mjs'
import { lessons, line, relevant } from './memory.mjs'
import { about, quality } from './quality.mjs'
import { cli, load, log, options, save, shortId } from './state.mjs'

/** value: what it is worth when true; effort in rough units; how the task is done and how one knows. */
const KINDS = {
  'repeated failure': { value: 5, effort: 2, sure: 0.9, why: 'the same failure costs every task again', criteria: ['the cause is named with file:line', 'a check or test fails without the remedy and passes with it'] },
  'unstable check': { value: 5, effort: 2, sure: 0.9, why: 'nobody can trust a check that contradicts itself', criteria: ['what the check depended on is named', 'it passes 20 times in a row, also in another order'] },
  'repeated review finding': { value: 4, effort: 1, sure: 0.8, why: 'reviews find the same thing again', criteria: ['what the findings share is written as a lesson, rule or check'] },
  'repaired again and again': { value: 4, effort: 3, sure: 0.6, why: 'several repairs suggest a cause nobody reached', criteria: ['each past repair is explained by the cause, or shown to be unrelated', 'a test covers the cause'] },
  'untested hotspot': { value: 4, effort: 2, sure: 0.7, why: 'it changes often and nothing would notice a mistake', criteria: ['tests describe the present behaviour, including one edge case that was wrong before', 'breaking the code on purpose makes a test fail', 'no product code changed'] },
  'hidden dependency': { value: 2, effort: 2, sure: 0.5, why: 'changing one and forgetting the other breaks something', criteria: ['the reason they change together is named', 'it is removed, or a test fails when only one changes'] },
  'skipped test': { value: 3, effort: 1, sure: 0.8, why: 'it looks like protection and is none', criteria: ['the test runs and passes, or is deleted with the reason'] },
  duplicate: { value: 2, effort: 2, sure: 0.7, why: 'a repair in one copy misses the other', criteria: ['one place holds the logic, or the reason for two is written next to them', 'behaviour is unchanged: the existing tests pass untouched'] },
  'unused file': { value: 2, effort: 1, sure: 0.6, why: 'it is read, maintained and migrated for nothing', criteria: ['a search for dynamic use (strings, configuration, framework conventions) found none, and is reported', 'the file is gone and all checks pass'] },
  'unused definition': { value: 1.5, effort: 1, sure: 0.7, why: 'dead code misleads whoever reads it', criteria: ['a search for dynamic use found none, and is reported', 'it is gone and all checks pass'] },
  'unused dependency': { value: 2, effort: 1, sure: 0.6, why: 'it has to be updated and can be attacked, for nothing', criteria: ['no plugin or configuration loads it', 'it is removed, the lock file too, and a clean build passes'] },
  'false statement': { value: 2, effort: 1, sure: 0.9, why: 'people and agents act on it', criteria: ['the document says what the code does'] },
  'stale lesson': { value: 1.5, effort: 1, sure: 0.9, why: 'an outdated lesson leads the next session astray', criteria: ['the lesson is confirmed from the code, changed, or dropped'] },
  'old marker': { value: 1, effort: 2, sure: 0.4, why: 'it was important enough to write down', criteria: ['it is done, or removed because it no longer matters'] },
}
const RISK = { none: 0, low: 0, medium: 1, high: 2 }

/** All entries of one kind in one file are one task. */
export function candidates({ findings, q, repeated, stale, falseStatements }) {
  const out = new Map()
  const add = (kind, files, what, evidence) => {
    const key = `${kind}\0${files.join()}${['duplicate', 'false statement', 'stale lesson'].includes(kind) || !files.length ? `\0${what}` : ''}`
    const x = out.get(key) ?? out.set(key, { id: shortId(key), kind, files, items: [] }).get(key)
    x.items.push(evidence ? `${what}  [${evidence}]` : what)
  }
  for (const f of findings) {
    const kind = f.kind === 'marker' && f.confidence === 'medium' ? 'old marker' : f.kind
    if (KINDS[kind]) add(kind, kind === 'duplicate' ? [...new Set([f.path, f.what.replace(/^repeats /, '').replace(/:\d+$/, '')])] : [f.path], `${f.path}:${f.line} ${f.what}`, f.evidence)
  }
  for (const p of repeated) add(p.kind, p.files, p.what, `${p.evidence}; ${p.proposal}`)
  for (const x of q.hot.slice(0, 15).filter((y) => !y.tests.length)) add('untested hotspot', [x.path], `${x.path}: ${x.changes} changes, ${x.repairs} repairs, ${x.complexity} branches, and no test names it`)
  for (const p of q.coupled.slice(0, 5)) add('hidden dependency', [p.a, p.b], `${p.a} and ${p.b} changed together ${p.together} times (${Math.round(p.share * 100)}%)`)
  for (const s of stale) add('stale lesson', [], s)
  for (const s of falseStatements) add('false statement', [], s)
  return [...out.values()]
}
/** The best entries, at most three of a kind: ten of the same say less than three and the next problem. */
export const top = (list, n = 10) => { const seen = {}; return list.filter((x) => (seen[x.kind] = (seen[x.kind] ?? 0) + 1) <= 3).slice(0, n) }
/** How often the owner agreed with this kind. Without answers it is 1; it moves slowly, and never to 0. */
export const trust = (kind, decisions) => { const all = Object.values(decisions).filter((d) => d.kind === kind); const yes = all.filter((d) => d.state !== 'dismissed').length; return all.length ? 0.4 + 1.2 * ((yes + 1) / (all.length + 2)) : 1 }
export function rank(list, { q, decisions = {}, c = config() }) {
  const place = new Map(q.hot.map((x, i) => [x.path, i]))
  return list.filter((x) => !['dismissed', 'done'].includes(decisions[x.id]?.state)).map((x) => {
    const k = KINDS[x.kind]
    // The same mess matters more in a file that is worked on all the time.
    const warm = Math.max(0, ...x.files.map((f) => (place.has(f) ? 1 - place.get(f) / q.hot.length : 0)))
    const size = Math.min(1.5, 1 + (x.items.length - 1) * 0.1)
    const risk = x.files.length ? classify(x.files.map((path) => ({ path, status: 'M' })), 0, c).level : 'low'
    return { ...x, risk, state: decisions[x.id]?.state, score: Math.round((10 * k.value * k.sure * (1 + warm) * size * trust(x.kind, decisions)) / k.effort) }
  }).sort((a, b) => b.score - a.score || RISK[a.risk] - RISK[b.risk])
}
/** Everything somebody needs who has not seen this conversation: goal, proof, place, limits, end. */
export function brief(x, { q, c = config(), known = [] }) {
  const k = KINDS[x.kind]
  const lessonsHere = relevant(known, { files: x.files, text: x.items.join(' '), c })
  return [
    `# ${x.kind[0].toUpperCase()}${x.kind.slice(1)}${x.files.length ? `: ${x.files.join(', ')}` : ''}`,
    `Why: ${k.why}.`,
    `## Evidence (found by a script: check it before you act on it)\n${x.items.slice(0, 12).map((i) => `- ${i}`).join('\n')}${x.items.length > 12 ? `\n- ... ${x.items.length - 12} more` : ''}`,
    x.files.length ? `## What history says\n${x.files.map((f) => about(f, q)).join('\n')}` : '',
    lessonsHere.length ? `## Lessons that apply\n${lessonsHere.map((l) => `- ${line(l, c)}`).join('\n')}` : '',
    `## Done when\n${[...k.criteria, '`node .ai-kit/verify.mjs` passes'].map((t) => `- ${t}`).join('\n')}`,
    `## Limits\n- ${x.files.length ? `Change only ${x.files.join(', ')}, their tests, and what has to follow directly.` : 'Change only what the evidence names.'}\n- Risk: ${x.risk}.${x.risk === 'high' ? ' The owner decides before anything is changed.' : ''}\n- If the evidence turns out wrong, change nothing: \`node .ai-kit/discover.mjs dismiss ${x.id} --why "..."\`. That is a good result.\n- If it needs more than one sitting or touches other areas, stop and report what you found.`,
    `## Report\nWhat was true, what changed and why, what was verified with which command, what was not. Then \`node .ai-kit/discover.mjs done ${x.id}\`.`,
  ].filter(Boolean).join('\n\n')
}
export function survey() {
  const repo = tree()
  const c = config()
  const data = gather()
  const q = quality(repo, data.commits, { c })
  const known = lessons()
  const stale = known.filter((l) => (Date.now() - Date.parse(l.checked)) / 86_400_000 > c.memory.days).map((l) => `${l.id}: ${l.lesson} (last confirmed ${l.checked})`)
  const { decisions } = load('opportunities', { decisions: {} })
  const list = rank(candidates({ findings: hygiene(repo, { c, age: lineAge }), q, repeated: proposals(data), stale, falseStatements: wrong(repo, undefined, c) }), { q, decisions, c })
  return { list, q, known, decisions }
}
export function decide(id, state, why, list) {
  const kept = load('opportunities', { decisions: {} })
  const x = list.find((y) => y.id === id)
  const kind = x?.kind ?? kept.decisions[id]?.kind
  if (!kind) throw new Error(`no entry ${id ?? ''}`)
  kept.decisions[id] = { state, kind, why, at: new Date().toISOString() }
  save('opportunities', kept)
  log('opportunities', { id, kind, state, why })
}
if (isMain(import.meta.url)) cli((argv) => {
  const o = options(argv, { flags: ['all', 'json'] })
  const [command, id] = o._
  const s = survey()
  if (['accept', 'done', 'dismiss'].includes(command)) {
    if (command === 'dismiss' && !o.why) throw new Error('--why: the next survey learns from it')
    decide(id, { accept: 'accepted', done: 'done', dismiss: 'dismissed' }[command], o.why, s.list)
    return `${id}: ${command}`
  }
  if (command === 'brief') { const x = s.list.find((y) => y.id === id); if (!x) throw new Error(`no entry ${id ?? ''}`); return brief(x, s) }
  if (command) throw new Error('commands: (none), brief, accept, done, dismiss')
  if (o.json) return JSON.stringify(s.list, null, 1)
  const shown = o.all ? s.list : top(s.list)
  const answered = Object.values(s.decisions)
  return [
    ...shown.map((x) => `${x.id}  ${String(x.score).padStart(3)}  risk ${x.risk}${x.state ? ` (${x.state})` : ''}  ${x.kind}: ${x.items[0].slice(0, 170)}${x.items.length > 1 ? `  (+${x.items.length - 1} like it)` : ''}`),
    s.list.length > shown.length ? `... ${s.list.length - shown.length} more with --all` : '',
    answered.length ? `answers so far: ${answered.filter((d) => d.state !== 'dismissed').length} of ${answered.length} accepted` : '',
  ].filter(Boolean).join('\n') || 'nothing stands out'
})
