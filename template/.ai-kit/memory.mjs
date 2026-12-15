#!/usr/bin/env node
// Lessons this project paid for: each with its reason, where it applies, and a date. Committed, so every
// session and person has them; shown only when they fit the work at hand; they expire unless confirmed.
//   node .ai-kit/memory.mjs find <path or words>
//   node .ai-kit/memory.mjs add "<what to do or avoid>" --when "src/orders/**, time zone" --why "<what happened, with source>"
//   node .ai-kit/memory.mjs confirm <id>       it was right again      drop <id>      it is wrong or no longer needed
//   node .ai-kit/memory.mjs check              expired lessons, and lessons about files that are gone
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, config, git, globPattern, isMain } from './lib.mjs'
import { inspect } from './integrity.mjs'
import { cli, daysSince, log, options, shortId, today } from './state.mjs'

const HEAD = '# Lessons\n\nKept by `node .ai-kit/memory.mjs`. One lesson per section: what to do, when it applies, why.\n'
const COMMON = new Set('the a an and or of to in on for with from is are be was were not no it this that when if then always never use do does before after by as at must should ve bir bu ile icin için'.split(' '))
export const wordsOf = (text) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length > 2 && !COMMON.has(w)))
const overlap = (a, b) => { const x = wordsOf(a); const y = wordsOf(b); const both = [...x].filter((w) => y.has(w)).length; return both / Math.max(1, Math.min(x.size, y.size)) }
const isGlob = (w) => /[/*]/.test(w) || /\.\w{1,5}$/.test(w)

export function parse(text) {
  return text.split(/^## /m).slice(1).map((part) => {
    const [head, ...lines] = part.split('\n')
    const field = (name) => lines.find((l) => l.startsWith(`- ${name}: `))?.slice(name.length + 4).trim() ?? ''
    const [, id, lesson] = /^(\w{8}): (.*)$/.exec(head) ?? [null, shortId(head), head]
    return { id, lesson, when: field('when').split(',').map((w) => w.trim()).filter(Boolean), why: field('why'), added: field('added'), checked: field('checked') || field('added'), seen: Number(field('seen')) || 1, stops: field('stops') }
  })
}
export const format = (list) => `${HEAD}${list.map((l) => `\n## ${l.id}: ${l.lesson}\n- when: ${l.when.join(', ')}\n- why: ${l.why}\n- added: ${l.added}\n- checked: ${l.checked}\n- seen: ${l.seen}\n${l.stops ? `- stops: ${l.stops}\n` : ''}`).join('')}`
export function lessons(cwd = ROOT, c = config()) {
  const path = join(cwd, c.memory.file)
  return existsSync(path) ? parse(readFileSync(path, 'utf8')) : []
}
const expired = (l, c) => daysSince(l.checked) > c.memory.days

/** Lessons that fit these files or this text, best first. An expired one is still shown, and says so. */
export function relevant(list, { files = [], text = '', limit = 5, c = config() } = {}) {
  const wanted = wordsOf(text)
  const scored = list.map((l) => {
    const globs = l.when.filter(isGlob)
    const hits = globs.filter((g) => files.some((f) => f === g || globPattern(g).test(f) || f.startsWith(`${g.replace(/\/?\**$/, '')}/`))).length
    const words = [...wordsOf([l.lesson, ...l.when.filter((w) => !isGlob(w))].join(' '))].filter((w) => wanted.has(w)).length
    const topic = l.when.filter((w) => !isGlob(w)).some((w) => [...wordsOf(w)].length && [...wordsOf(w)].every((x) => wanted.has(x)))
    return { l, score: (hits ? 3 : 0) + (topic ? 2 : 0) + Math.min(words, 4) * 0.5 + (expired(l, c) ? -0.5 : 0) + Math.min(l.seen, 5) * 0.05 }
  })
  return scored.filter((s) => s.score >= 1).sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.l)
}
export const line = (l, c = config()) => `${l.id}: ${l.lesson} (${l.why}${expired(l, c) ? `; NOT CONFIRMED since ${l.checked}, check before relying on it` : ''})`

export function main(argv, cwd = ROOT, c = config()) {
  const [command, ...rest] = argv
  const o = options(rest)
  const list = lessons(cwd, c)
  const words = o._.join(' ')
  const keep = (next) => writeFileSync(join(cwd, c.memory.file), format(next))
  const one = () => { const l = list.find((x) => x.id === o._[0]); if (!l) throw new Error(`no lesson ${o._[0] ?? ''}`); return l }
  if (command === 'find') return relevant(list, { files: o._, text: words, limit: 8, c }).map((l) => line(l, c)).join('\n') || 'no lesson fits'
  if (command === 'list') return list.map((l) => line(l, c)).join('\n') || 'no lessons yet'
  if (command === 'add') {
    if (!words || !o.when || !o.why) throw new Error('a lesson needs --when (paths or topics) and --why (what happened, and where that can be seen)')
    if (words.length > 300 || o.why.length > 300) throw new Error('keep lesson and reason under 300 characters each; details belong in the place --why names')
    if (/\n/.test(words + o.when + o.why)) throw new Error('one line each')
    // The file is committed, so it gets the same look for keys as every other change.
    const secret = inspect([{ path: c.memory.file, status: 'M' }], { [c.memory.file]: { added: [words, o.why, o.when], removed: [] } }).blockers
    if (secret.length) throw new Error(secret.join('; '))
    const same = list.find((l) => overlap(l.lesson, words) >= 0.75)
    if (same) {
      same.seen++; same.checked = today(); same.when = [...new Set([...same.when, ...o.when.split(',').map((w) => w.trim())])]
      keep(list); log('lessons', { did: 'again', id: same.id }, cwd)
      return `known already, now seen ${same.seen} times: ${line(same, c)}\n${same.seen >= 3 ? 'A lesson that has to be learned this often should be a check or a test.' : ''}`.trim()
    }
    const l = { id: shortId(words), lesson: words, when: o.when.split(',').map((w) => w.trim()).filter(Boolean), why: o.why, added: today(), checked: today(), seen: 1, stops: o.stops ?? '' }
    keep([...list, l]); log('lessons', { did: 'added', id: l.id }, cwd)
    return `added ${line(l, c)}`
  }
  if (command === 'confirm') { const l = one(); l.checked = today(); l.seen++; keep(list); log('lessons', { did: 'confirmed', id: l.id }, cwd); return line(l, c) }
  if (command === 'drop') { const l = one(); keep(list.filter((x) => x !== l)); log('lessons', { did: 'dropped', id: l.id }, cwd); return `dropped: ${l.lesson}` }
  if (command === 'check') {
    const paths = git(['ls-files', '-co', '--exclude-standard'], { cwd }).split('\n')
    const out = list.flatMap((l) => {
      const gone = l.when.filter(isGlob).filter((g) => !paths.some((p) => p === g || globPattern(g).test(p) || p.startsWith(`${g.replace(/\/?\**$/, '')}/`)))
      return [...(expired(l, c) ? [`${l.id}: not confirmed since ${l.checked}`] : []), ...(gone.length ? [`${l.id}: nothing matches ${gone.join(', ')}`] : [])]
    })
    return { text: out.length ? `${out.join('\n')}\nConfirm, change or drop them.` : `${list.length} lesson(s), all current`, code: out.length ? 1 : 0 }
  }
  throw new Error('commands: find, list, add, confirm, drop, check')
}
if (isMain(import.meta.url)) cli((argv) => main(argv))
