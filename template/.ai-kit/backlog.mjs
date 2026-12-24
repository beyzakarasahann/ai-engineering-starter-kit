// The opportunities somebody thought of, as far as a script can judge them: are the quotes true, is the
// missing thing really missing, is it new, what is it worth. Used by discover.mjs.
// They lie in .git/ai-kit-learning with every answer the owner gave, so nothing is suggested twice.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { redact } from './integrity.mjs'
import { ROOT, config, git, snapshot, isCode, isPrivate, isTest, globPattern, matches } from './lib.mjs'
import { isLivingDoc } from './docs.mjs'
import { commandsIn } from './hooks/guard.mjs'
import { REASONS, large, objections } from './judgement.mjs'
import { wordsOf } from './memory.mjs'
import { currentBranch, hollow, learningDir, load, runCheck, shortId, views } from './state.mjs'

/** side: perspective. adds: more code to keep forever, so it has to prove that it is missing and that less would not do. */
export const TYPES = {
  'new feature': { side: 'product', adds: true },
  'missing functionality': { side: 'product', adds: true },
  'incomplete workflow': { side: 'product' },
  'user experience': { side: 'experience' },
  accessibility: { side: 'experience' },
  innovation: { side: 'innovation', adds: true },
  automation: { side: 'innovation', adds: true },
  architecture: { side: 'architecture' },
  maintainability: { side: 'architecture' },
  performance: { side: 'performance' },
  reliability: { side: 'reliability' },
  bug: { side: 'reliability' },
  simplification: { side: 'simplification' },
}
export const FACTORS = ['value', 'impact', 'innovation', 'technical', 'effort']
export const RISK = { none: 0, low: 0, medium: 1, high: 2 }
const KIT = ['.ai-kit/**', '.claude/**']
const flat = (text) => text.replace(/\s+/g, ' ').trim()

/** Where a quote stands in a file: its line, or 0. */
export function locate(repo, path, quote) {
  const wanted = flat(quote)
  return repo.text(path).split('\n').findIndex((l) => flat(l).includes(wanted)) + 1
}
const alternatives = (text) => text.split('|').map((w) => w.trim().toLowerCase()).filter(Boolean)
/** The first place that has what is said to be missing, or null. Documents may wish for it; code counts. */
function present(repo, { absent, in: glob = '**' }, c) {
  const words = alternatives(absent)
  const files = repo.paths.filter((p) => isCode(p, c) && !isTest(p, c) && !isPrivate(p, c) && !matches(p, KIT) && globPattern(glob).test(p))
  for (const path of files) {
    const lines = repo.text(path).toLowerCase().split('\n')
    const i = lines.findIndex((l) => words.some((w) => l.includes(w)))
    if (i >= 0) return { files, at: `${path}:${i + 1}` }
  }
  return { files, at: null }
}
/** What is no longer, or never was, as the entry says. */
export function untrue(x, repo, c = config()) {
  const out = []
  for (const e of x.evidence ?? []) {
    if (e.absent) {
      if (alternatives(e.absent).some((w) => w.length < 3)) { out.push(`"${e.absent}" is too short to search for`); continue }
      const { files, at } = present(repo, e, c)
      if (!files.length) out.push(`"${e.in}" matches no code, so nothing was searched for "${e.absent}"`)
      else if (at) out.push(`"${e.absent}" is said to be missing and stands in ${at}`)
      if (e.at === undefined && e.has === undefined) continue
    }
    // Whether it still happens is asked when work begins and when it ends: commands do not run at every survey.
    if (e.run) continue
    if (e.seen) {
      const v = views()[e.seen]
      if (!v) out.push(`nobody has looked at "${e.seen}"; there are ${Object.keys(views()).join(', ') || 'none'}: interface.mjs enter`)
      else if (!v.shot && !v.problems.some((q) => `${q.at} ${q.what}`.includes(e.has))) out.push(`"${e.has}" was not measured in ${e.seen}, and there is no picture of it`)
      continue
    }
    const path = e.at?.replace(/:\d+$/, '')
    if (!path || !repo.paths.includes(path) || isPrivate(path, c)) out.push(`${e.at ?? 'evidence without "at"'}: no such file, or a private one`)
    else if (!locate(repo, path, e.has ?? '')) out.push(`${path} does not contain "${e.has}"`)
  }
  if (x.goal && !c.discovery.goals.some((g) => flat(g).includes(flat(x.goal))) && !repo.paths.some((p) => isLivingDoc(p, c) && !matches(p, KIT) && locate(repo, p, x.goal))) out.push(`goal: no document and no "discovery.goals" says "${x.goal}"`)
  return out
}

/**
 * What an idea rests on. supported: the project itself shows the need. original: a new combination of what
 * is there, so nobody asked for it. speculative: a bet, which names what has to be true and the cheapest test.
 */
export const BASES = ['supported', 'original', 'speculative']
const placesOf = (x) => new Set((x.evidence ?? []).filter((e) => e?.at).map((e) => e.at.replace(/:\d+$/, '')))
export const basisOf = (x) => x.basis ?? (TYPES[x.type]?.adds && (x.evidence ?? []).length < 2 ? 'speculative' : 'supported')
// Nobody in this repository has counted users. Whoever says what they want has to show where they said it.
const DEMAND = /\b(users|customers|people|clients|everyone|the market|competitors)\b[^.]{0,40}\b(want|ask for|asked for|demand|expect|request|love|complain|prefer|need)\b|\b(market (research|demand)|studies show|high demand|\d+ ?% of)\b/i
const SAID = { title: 100, who: 250, problem: 700, solution: 900, instead: 400, nothing: 300, success: 300, unsure: 300, inspiredBy: 250, goal: 200 }
const text = (v) => typeof v === 'string' && v.trim().length > 0
/** Everything that keeps an entry off the list. The sentences are for whoever has to correct it. */
export function refusals(x, repo, c = config()) {
  const out = []
  if (!x || typeof x !== 'object' || Array.isArray(x)) return ['not an object']
  const type = Object.hasOwn(TYPES, x.type) ? TYPES[x.type] : null
  if (!type) out.push(`type must be one of: ${Object.keys(TYPES).join(', ')}`)
  for (const [name, max] of Object.entries(SAID)) {
    const needed = ['title', 'who', 'problem', 'solution'].includes(name) || (name === 'instead' && type?.adds)
    if (needed && !text(x[name])) out.push(name === 'instead' ? 'instead: which smaller change, or removing what, would nearly do, and why it does not' : name === 'who' ? 'who: who notices this, and when' : `${name} is missing`)
    else if (x[name] !== undefined && (!text(x[name]) || x[name].length > max)) out.push(`${name}: a text of at most ${max} characters`)
  }
  for (const f of FACTORS) if (!Number.isInteger(x[f]) || x[f] < 1 || x[f] > 5) out.push(`${f}: a whole number from 1 to 5`)
  if (x.basis !== undefined && !BASES.includes(x.basis)) out.push(`basis: ${BASES.join(', ')}`)
  if (basisOf(x) === 'speculative' && !(Array.isArray(x.assumes) && x.assumes.length && x.assumes.every(text) && text(x.test))) out.push('a speculative entry needs "assumes": [what has to be true], and "test": the cheapest way to find out')
  if (x.basis === 'original' && placesOf(x).size < 2) out.push('an original entry combines what exists: quote the parts it connects, from two files')
  const claim = DEMAND.exec([x.title, x.who, x.problem, x.solution].filter(text).join('. '))
  if (claim && basisOf(x) !== 'speculative' && !x.goal && !(x.evidence ?? []).some((e) => e?.at && /\.(md|txt|csv|json|ya?ml)(:\d+)?$/.test(e.at))) out.push(`"${claim[0]}": who said so? Quote the document, issue or feedback, name the "goal", or call the entry speculative`)
  if (!['low', 'medium', 'high'].includes(x.risk)) out.push('risk: low, medium or high')
  for (const name of ['evidence', 'files', 'requirements', 'criteria']) if (!Array.isArray(x[name]) || !x[name].length) out.push(`${name}: a list with at least one entry`)
  out.push(...objections(x, { adds: type?.adds, places: placesOf(x).size }))
  for (const name of ['requirements', 'files', 'notDoing']) if (Array.isArray(x[name]) && !x[name].every(text)) out.push(`${name}: a list of texts`)
  if (Array.isArray(x.criteria)) for (const k of x.criteria) if (!text(k?.text) || !(text(k.check) || text(k.manual))) out.push(`criterion "${k?.text ?? '?'}": needs "check" with a command, or "manual" with what a person looks at`); else if (text(k.check) && hollow(k.check) === 'it always passes') out.push(`criterion "${k.text}": its command always passes, so it proves nothing`)
  if (Array.isArray(x.files)) for (const f of x.files.filter(text)) if (!f.startsWith('new:') && !repo.paths.some((p) => p === f || p.startsWith(`${f.replace(/\/$/, '')}/`))) out.push(`files: ${f} does not exist; write new:${f} if the task creates it`)
  if (Array.isArray(x.evidence)) {
    for (const e of x.evidence) if (e?.run !== undefined) out.push(...badRun(e)); else if (!text(e?.absent) && !(text(e?.seen) && text(e?.has)) && !(text(e?.at) && text(e?.has) && flat(e.has).length >= 8)) out.push('evidence: {"at": "file", "has": "exact text from one line, 8 characters or more", "says"} or {"absent": "word|other word", "in": "src/**", "says"} or {"seen": "view@width of interface.mjs", "has": "what is seen there", "says"} or {"run": "command", "shows": "what it prints because of the fault", "says"}')
    if (x.type === 'bug' && basisOf(x) !== 'speculative' && !x.evidence.some((e) => text(e?.run) || text(e?.seen))) out.push('a bug has to be seen happening, a line of code is a suspicion: {"run": "command", "shows": "what it prints because of the fault"}, or {"seen": "view@width", "has": "..."} with its picture. If it cannot be shown, call it speculative and name the cheapest test')
    if (!x.evidence.some((e) => text(e?.has))) out.push('evidence: quote at least one place of this project; without it the suggestion would fit any project')
    if (type?.adds && !x.evidence.some((e) => text(e?.absent))) out.push(`a ${x.type} needs evidence that it does not exist yet: {"absent": "words it would be called in the code"}`)
  }
  return out.length ? out : untrue(x, repo, c)
}

/* ---------- Seen to happen, seen to be gone ---------- */

// What prints a file shows the words that stand in it, not what the program does.
// A help against mistakes: whoever wants to can still write a command that proves nothing.
const PRINTS = new Set('cd pwd cat tac nl head tail less more bat sed awk gawk cut sort uniq tr column fold paste diff cmp xxd od strings jq grep egrep fgrep rg ls find stat file wc echo printf git test [ true false exit : sleep export set tee'.split(' '))
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh'])
function onlyPrints(command) {
  return commandsIn(command).every((words) => {
    const name = words[0].split('/').pop()
    // What such a shell runs is in the list by itself.
    if (name === 'eval' || (SHELLS.has(name) && words.some((w) => /^-\w*c$/.test(w)))) return true
    const runs = name === 'find' ? words.findIndex((w) => /^-(exec|execdir|ok|okdir)$/.test(w)) : -1
    return PRINTS.has(name) && (runs < 0 || PRINTS.has((words[runs + 1] ?? 'cat').split('/').pop()))
  })
}
function badRun(e) {
  if (!text(e.run) || !text(e.shows) || flat(e.shows).length < 3) return ['evidence: {"run": "command", "shows": "what it prints because of the fault, 3 characters or more", "then": "what it prints once repaired, if you know", "says"}']
  if (onlyPrints(e.run)) return [`"${e.run}" shows what stands in a file, not what happens: run the code itself`]
  if (flat(e.run).includes(flat(e.shows))) return [`"${e.shows}" stands in the command itself, so seeing it proves nothing`]
  if (e.then !== undefined && (!text(e.then) || flat(e.then) === flat(e.shows))) return ['"then": what it prints once repaired, other than "shows"']
  return []
}
const MINUTES = 3
const attempt = (e, cwd) => { const r = runCheck(e.run, { cwd, minutes: MINUTES, alone: true }); return { ...r, output: flat(r.output) } }
const brief = (t) => redact(t).slice(0, 300) || '(nothing)'
/** Runs what a new entry says it saw, twice: what happens once in a while is no proof yet. @returns why it is not shown. */
export function unshown(x, cwd = ROOT) {
  const runs = (x.evidence ?? []).filter((e) => e.run)
  if (!runs.length) return []
  const before = snapshot({ cwd }).id
  const out = runs.flatMap((e) => {
    for (const time of ['first', 'second']) {
      const r = attempt(e, cwd)
      if (r.refused) return [`${e.run}: ${r.output}`]
      if (!r.output.includes(flat(e.shows))) return [`${e.run} did not print "${e.shows}" the ${time} time. It printed: ${brief(r.output)}`]
      if (e.then && r.output.includes(flat(e.then))) return [`${e.run} prints "${e.then}" already, so that would not show a repair`]
    }
    return []
  })
  return snapshot({ cwd }).id === before ? out : [...out, 'the command changes files of the project: show the fault with one that only looks']
}
/** What came with an import was written elsewhere and nobody here has read it: no script runs it. */
const UNREAD = 'it came in from another clone, so no script runs it. Read it, then run it yourself'
const shows = (look, e) => !!look?.problems?.some((q) => `${q.at} ${q.what}`.includes(e.has))
const onScreen = (e) => `seen in ${e.seen}`
const headTree = (cwd) => git(['rev-parse', 'HEAD^{tree}'], { cwd, allowFail: true }).trim()
/**
 * What of the evidence does not show the fault when work begins: whatever is seen at the end is then not the merit of
 * this work. gone: names as in the proof. quiet: no command shows it any more. look: screens nobody saw with this content.
 */
export function atBegin(idea, cwd = ROOT) {
  const out = { gone: [], quiet: false, look: [] }
  if (!idea) return out
  const runs = idea.foreign ? [] : idea.evidence.filter((e) => e.run).map((e) => ({ e, r: attempt(e, cwd) })).filter((x) => !x.r.refused)
  const silent = runs.filter(({ e, r }) => !r.output.includes(flat(e.shows)))
  out.gone.push(...silent.map(({ e }) => e.run))
  out.quiet = runs.length > 0 && silent.length === runs.length
  const screens = idea.evidence.filter((e) => e.seen)
  if (screens.length) {
    const now = snapshot({ cwd }).id ?? 'none'
    const tree = headTree(cwd)
    for (const e of screens) { const v = views(cwd)[e.seen]; if (!(v?.content === now && v.tree === tree && shows(v, e))) { out.gone.push(onScreen(e)); out.look.push(e.seen) } }
  }
  return out
}
/** Without the screens on which the fault was seen after all, before the change and since the work began. */
export const stillGone = (gone, idea, started, cwd = ROOT) => (gone ?? []).filter((how) => !idea?.evidence.some((e) => {
  if (!e.seen || onScreen(e) !== how) return false
  const before = load('views', {}, cwd).work?.[currentBranch(cwd)]?.[e.seen]?.before
  return Date.parse(before?.at) >= Date.parse(started) && shows(before, e)
}))

/** A picture lies under a name that the next look writes over. The one that proves something is kept apart. */
function keepPicture(shot, name, cwd) {
  if (!shot?.path || !existsSync(shot.path)) return null
  const dir = join(learningDir(cwd), 'pictures')
  mkdirSync(dir, { recursive: true })
  const file = `${name}${extname(shot.path).toLowerCase()}`
  copyFileSync(shot.path, join(dir, file))
  return file
}
/** What was seen on a screen, with the picture of that moment. */
export const pictured = (evidence, id, cwd = ROOT) => evidence.map((e, i) => {
  const v = e.seen && views(cwd)[e.seen]
  if (!v) return e
  const picture = keepPicture(v.shot, `found-${id}-${i + 1}`, cwd)
  return { ...e, ...(picture ? { picture } : {}), ...(shows(v, e) ? { measured: true } : {}) }
})
/**
 * The same ways that showed the fault are gone again at the end. still: it is not repaired. seen: which ways still show it.
 * look: nobody looked at the screen since. barred: could not be repeated here. doubt: [{why, proof}], it no longer shows,
 * and no script can tell a repair from another fault: that takes somebody's word, and stays one. proof: [{how, was, now, before, after}], kept with the answer.
 * criteria: run the checks of the entry too; a run of /improve does that itself.
 */
export function ended(idea, { cwd = ROOT, criteria = true } = {}) {
  const out = { still: [], seen: [], look: [], barred: [], doubt: [], proof: [] }
  const doubt = (e, r, why) => out.doubt.push({ why: `${e.run} no longer prints "${e.shows}", but ${why}, and what breaks earlier hides a fault too. It printed: ${brief(r.output)}`, proof: { how: e.run, was: redact(e.shows), unsure: true, now: brief(r.output) } })
  idea.evidence.forEach((e, i) => {
    if (e.run && idea.foreign) out.barred.push(`${e.run}: ${UNREAD}`)
    else if (e.run) {
      const r = attempt(e, cwd)
      if (r.refused) out.barred.push(`${e.run}: ${r.output}`)
      else if (r.output.includes(flat(e.shows))) { out.still.push(`it still happens: ${e.run} prints "${e.shows}"`); out.seen.push(e.run) }
      else if (e.then && !r.output.includes(flat(e.then))) doubt(e, r, `not "${e.then}" either`) // "then" was written before the repair: a guess
      // A program may end with an error on purpose, for example when it is used wrongly.
      else if (!e.then && !r.ok) doubt(e, r, 'it fails')
      else out.proof.push({ how: e.run, was: redact(e.shows), now: brief(r.output) })
    } else if (e.seen) {
      const after = load('views', {}, cwd).work?.[currentBranch(cwd)]?.[e.seen]?.after
      const [view, width] = e.seen.split(/[@:]/)
      const now = snapshot({ cwd }).id ?? 'none'
      const unseen = load('unseen', {}, cwd)[now]
      if (unseen) out.barred.push(`${e.seen} was not looked at: ${unseen}`)
      else if (!after?.shot || after.content !== now || (now === 'none' && after.tree !== undefined && after.tree !== headTree(cwd))) out.look.push(`nobody saw ${e.seen} with this content: node .ai-kit/interface.mjs look <address> --view ${view} --widths ${width}${e.seen.includes(':') ? ` --state "${e.seen.slice(e.seen.indexOf(':') + 1)}"` : ''} --when after`)
      else if (e.measured && shows(after, e)) { out.still.push(`it is still seen in ${e.seen}: "${e.has}"`); out.seen.push(onScreen(e)) }
      else out.proof.push({ how: onScreen(e), was: e.has, ...(e.measured ? {} : { unsure: true }), now: e.measured ? 'measured again: gone' : 'a new picture; whether it is gone, the eye decides', before: e.picture ?? null, after: keepPicture(after.shot, `fixed-${idea.id}-${i + 1}`, cwd) })
    }
  })
  if (criteria && !out.still.length) for (const k of idea.criteria.filter((x) => x.check)) {
    if (idea.foreign) { out.barred.push(`${k.check}: ${UNREAD}`); continue }
    const r = runCheck(k.check, { cwd })
    if (r.refused) out.barred.push(`${k.check}: ${flat(r.output)}`)
    else if (!r.ok) out.still.push(`"${k.text}" is not met: ${k.check} fails. ${brief(flat(r.output))}`)
    else out.proof.push({ how: k.check, was: null, now: `passes: ${k.text}` })
  }
  return out
}

// "Add a", "support for" say nothing about what an entry is. Word starts are enough: export, exports, exporting.
const VERBS = new Set('add make new show allow let support improve better provide create introduce implement enable into them their they can users user'.split(' '))
const stems = (t) => new Set([...wordsOf(t)].filter((w) => !VERBS.has(w)).map((w) => w.slice(0, 5)))
const common = (a, b) => [...a].filter((w) => b.has(w)).length
/** The entry that already says this, open or answered, or null. Compares words, not meaning. */
export function twin(x, list) {
  const title = stems(x.title)
  const body = stems(`${x.title} ${x.problem} ${x.solution}`)
  const places = new Set((x.files ?? []).filter((f) => !f.startsWith('new:')))
  let best = null
  for (const y of list) {
    const other = stems(y.title)
    const otherBody = stems(`${y.title} ${y.problem ?? ''} ${y.solution ?? ''}`)
    const shared = common(title, other)
    const t = shared / Math.max(1, Math.min(title.size, other.size))
    const b = (2 * common(body, otherBody)) / Math.max(1, body.size + otherBody.size)
    const sameTitle = title.size === other.size && shared === title.size
    // In a small product every title names the same things and files: the texts have to agree a little too.
    const samePlace = (y.files ?? []).some((f) => places.has(f))
    if (sameTitle || (shared >= 2 && t > 0.7) || b >= 0.6 || (samePlace && ((shared >= 2 && t >= 0.5 && b >= 0.35) || b >= 0.45))) { const score = t + b; if (!best || score > best.score) best = { y, score } }
  }
  return best?.y ?? null
}

/**
 * Worth: what it gives, squared, so that five trifles do not outrank one thing that matters, divided gently
 * by the effort. Proof, aims and risk lower it. Adding costs upkeep for as long as the code exists and
 * removing ends it, which is why an equal gain counts more when it comes from less code.
 */
export function worth(x, { weights = config().discovery.weights, trust = 1, warm = 0, size = 1 } = {}) {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1
  const gain = Object.entries(weights).reduce((n, [k, w]) => n + w * (x[k] ?? 1), 0) / sum
  const upkeep = x.upkeep === 'more' ? 0.9 : x.upkeep === 'less' ? 1.2 : 1
  return Math.round((4 * gain * gain * x.sure * (x.aligned ? 1 : 0.85) * [1, 0.92, 0.8][RISK[x.risk] ?? 0] * upkeep * trust * (1 + warm) * size) / x.effort ** 0.4)
}
/** Proof is counted here and not taken from whoever had the idea: true quotes from different places. */
export const proof = (x) => [0.5, 0.65, 0.8, 0.9, 1][Math.min(4, new Set(x.evidence.map((e) => (e.absent ? `-${e.absent}` : e.seen ? `seen ${e.seen}` : e.run ? `run ${e.run}` : e.at.replace(/:\d+$/, '')))).size)]

/** How an entry is known: reproduced, observed, code-supported, inferred or speculative. Read from its evidence, not from what somebody calls it. */
export function gradeOf(x) {
  if (!x.idea) return 'code-supported'
  const basis = basisOf(x.idea)
  if (basis === 'speculative') return 'speculative'
  // The parts are there; that they belong together is a conclusion.
  if (basis === 'original') return 'inferred'
  const e = x.idea.evidence
  return e.some((k) => k.run) ? 'reproduced' : e.some((k) => k.seen) ? 'observed' : 'code-supported'
}
/** An addition, or a day of work: it has to answer more, and afterwards somebody says whether it was worth it. */
export const isLarge = (x) => !!x.idea && large(x.idea, TYPES[x.kind]?.adds)
/** What somebody thought of and dropped again: {title, type, dropped, why}. @returns why it cannot be kept like this, or null. */
export const badDrop = (x) => (!text(x.title) || !Object.hasOwn(TYPES, x.type) ? 'title and type are needed' : !REASONS.includes(x.dropped) ? `dropped: one of ${REASONS.join(', ')}` : !text(x.why) ? 'why: in one sentence, with what you saw' : null)

const record = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const dated = (at) => at === undefined || !Number.isNaN(Date.parse(at))
const sound = (all, fits) => Object.fromEntries(Object.entries(record(all) ? all : {}).filter(([, x]) => record(x) && fits(x)))
/** The note an import leaves at an entry that was answered here. Older imports left no other mark. */
export const FROM_ELSEWHERE = 'it came in from another clone'
/** One damaged record must not hide all the others: it is left out. */
export const backlog = (cwd) => {
  const kept = load('opportunities', {}, cwd)
  const ideas = sound(kept.ideas, (x) => text(x.title) && Array.isArray(x.evidence) && x.evidence.every(record) && Array.isArray(x.files))
  for (const [id, x] of Object.entries(ideas)) if (!x.foreign && x.despite?.because === FROM_ELSEWHERE) ideas[id] = { ...x, foreign: true }
  return { ...kept, decisions: sound(kept.decisions, (d) => dated(d.at)), ideas, looked: kept.looked ?? {}, wanted: kept.wanted ?? {}, first: kept.first ?? {}, came: sound(kept.came, (x) => dated(x.at)) }
}
/* ---------- What came of it ---------- */
// Finished and tested says that something was built. Whether it was worth building is seen later, by using it.

const CAME = { yes: 1, partly: 0.5, no: 0 }
/** What the choice got wrong, and the question that would have shown it before. */
export const MISJUDGED = {
  'wrong problem': 'What did the people concerned do about it so far? A problem nobody works around is rarely one.',
  'nobody used it': 'Who will meet it on the way they go anyway, without being told?',
  'cost too much': 'Which half of it would have given most of the gain?',
  'better way existed': 'What was there already that could have carried it, and was it looked at?',
  'only technical': 'What does anybody outside the code notice of it?',
  'made it harder': 'What has to be known, kept up or explained from now on because of it?',
}
const later = (day, days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
/** Finished improvements that promised something and of which nobody has said what came of it. due: long enough ago to know. */
export function unanswered(kept, today = new Date().toISOString().slice(0, 10), wait = 14) {
  return Object.entries(kept.decisions).filter(([id, d]) => d.state === 'done' && d.at && text(kept.ideas[id]?.success) && !Object.hasOwn(CAME, kept.came[id]?.is)).map(([id, d]) => {
    const on = kept.came[id]?.again ?? later(d.at.slice(0, 10), wait)
    return { id, title: d.title, success: kept.ideas[id].success, done: d.at.slice(0, 10), on, due: on <= today }
  }).sort((a, b) => (a.on < b.on ? -1 : 1))
}
/** Keeps an answer. It needs what was seen, and a "no" what was misjudged: that is what the next choice can use. */
export function answerWorth(kept, id, { is, saw, misjudged, again }, now = new Date().toISOString()) {
  const d = kept.decisions[id]
  if (d?.state !== 'done') throw new Error(`${id ?? ''} is no finished entry: worth`)
  if (is === 'later') {
    if (Object.hasOwn(CAME, kept.came[id]?.is)) throw new Error(`${id} was answered: ${kept.came[id].is}. A new answer takes its place`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(again ?? '') || Number.isNaN(Date.parse(again)) || again <= now.slice(0, 10)) throw new Error('--again: the day to ask again, such as 2030-01-31')
    kept.came[id] = { ...kept.came[id], again }
    return kept.came[id]
  }
  if (!Object.hasOwn(CAME, is)) throw new Error('worth <id> yes | partly | no | later')
  // On the day it was built nobody can have used it for long; the tests say that it works, not that it is worth it.
  if (is !== 'no' && d.at && d.at.slice(0, 10) >= now.slice(0, 10)) throw new Error(`${id} was finished today: what it is worth shows in use. worth ${id} later --again <day>`)
  if (!text(saw)) throw new Error('--saw: what was seen in use that shows it. That it was built and passes its tests is not that')
  if (misjudged !== undefined && !Object.hasOwn(MISJUDGED, misjudged)) throw new Error(`--misjudged: one of ${Object.keys(MISJUDGED).join(', ')}`)
  if (is === 'no' && !misjudged) throw new Error(`--misjudged: what the choice got wrong, one of ${Object.keys(MISJUDGED).join(', ')}`)
  kept.came[id] = { is, saw: saw.trim().slice(0, 300), ...(misjudged ? { misjudged } : {}), kind: d.kind, title: d.title, at: now }
  return kept.came[id]
}
const answered = (kept) => Object.values(kept.came).filter((x) => Object.hasOwn(CAME, x.is))
/** How often work of this kind was worth it: 0.7 to 1.3, 1 without answers. One answer moves it a little. */
export function delivered(kind, kept) {
  const all = answered(kept).filter((x) => x.kind === kind)
  return 0.7 + 0.6 * ((all.reduce((n, x) => n + CAME[x.is], 0) + 1) / (all.length + 2))
}
/** What earlier choices got wrong, the most frequent first, with the question to ask this time. */
export function misjudgements(kept) {
  const by = new Map()
  for (const x of answered(kept)) if (x.misjudged) by.set(x.misjudged, [...(by.get(x.misjudged) ?? []), x.title])
  return [...by].sort((a, b) => b[1].length - a[1].length).map(([what, titles]) => ({ what, times: titles.length, last: titles.at(-1), ask: MISJUDGED[what] }))
}

/** What an answer means today: what was put off comes back when its day has come, without the yes it may have had. */
export const stateOf = (d, today = new Date().toISOString().slice(0, 10)) => (d?.state === 'deferred' && d.until && d.until <= today ? undefined : d?.state)
/**
 * Why an answer must not take the place of the one that is there, or null. One rule for every way in: a no and a "done"
 * are opened by the owner's accept alone, and nothing that was put off comes sooner than they said.
 */
export function unfitAnswer(before, d, today = new Date().toISOString().slice(0, 10)) {
  if (d.state === 'accepted') return null
  if (['dismissed', 'done'].includes(before?.state) && !['dismissed', 'done'].includes(d.state)) return `is ${before.state}: that is not put off. Only the owner opens it again: accept`
  if (d.state === 'deferred' && d.until && d.until <= today) return 'needs a day after today (--until)'
  if (stateOf(before, today) === 'deferred' && !['dismissed', 'done'].includes(d.state) && !(d.state === 'deferred' && (!d.until || (before.until && d.until >= before.until)))) return `is put off ${before.until ? `until ${before.until}` : 'without a day'}. Sooner is the owner's decision: accept`
  return null
}
/** Checks new entries one by one against everything known. Good ones are added; the others come back with the reason. */
export function admit(entries, { repo, known, ideas, now = new Date().toISOString(), c = config(), from = null, prove = unshown }) {
  const added = []
  const refused = []
  for (const x of entries) {
    const because = refusals(x, repo, c)
    if (because.length) { refused.push({ title: x?.title ?? '(no title)', because }); continue }
    const same = twin(x, [...added, ...known])
    if (same && !(text(x.despite?.because) && x.despite.id === same.id)) {
      const answered = { dismissed: `${same.by === 'look' ? 'a look dropped it' : 'the owner or a check said no'}${same.why ? `: ${same.why}` : ''}`, done: 'it is done', accepted: 'it is accepted and waits', blocked: `a run could not finish it${same.why ? `: ${same.why}` : ''}`, deferred: `it was put off${same.why ? `: ${same.why}` : ''}` }[same.state] ?? 'it is on the list'
      refused.push({ title: x.title, because: [`says the same as ${same.id} "${same.title}", and ${answered}. If it is something else, or something changed: "despite": {"id": "${same.id}", "because": "..."}`] })
      continue
    }
    const id = shortId(`idea\0${x.title}\0${x.despite?.because ?? ''}`)
    if (ideas[id]) { refused.push({ title: x.title, because: [`is on the list as ${id}`] }); continue }
    const unseen = prove(x)
    if (unseen.length) { refused.push({ title: x.title, because: unseen }); continue }
    const entry = { ...Object.fromEntries([...Object.keys(SAID), 'type', 'basis', 'assumes', 'test', ...FACTORS, 'risk', 'evidence', 'files', 'requirements', 'criteria', 'notDoing', 'mustNot', 'outside', 'despite'].filter((k) => x[k] !== undefined && x[k] !== null).map((k) => [k, k === 'assumes' && !Array.isArray(x[k]) ? [String(x[k])] : x[k]])), id, at: now, ...(from ? { from } : {}) }
    entry.evidence = pictured(entry.evidence, id)
    ideas[id] = entry
    added.push(entry)
  }
  return { added, refused }
}
