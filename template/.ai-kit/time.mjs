// The time of a run: what "improve the interface for 3 hours" means, how long a task will probably take here,
// and what is left once the closing has its share. Used by limits.mjs and autopilot.mjs. It permits nothing:
// a wish is turned into options, and those are held against the owner's settings like any others.
import { median } from './compare.mjs'

const NUMBER = { half: 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yarım: 0.5 }
const AMOUNT = `\\d+(?:[.,]\\d+)?|half an?|${Object.keys(NUMBER).join('|')}`
const PIECE = new RegExp(`(?<![\\p{L}\\d])(${AMOUNT})\\s*-?\\s*(hours?|hrs?|h|saat(?:liğine|lik)?|minutes?|mins?|min|m|dakika(?:lığına|lık)?|dk)(?![\\p{L}\\d])`, 'giu')
/** Minutes in a text, or null: "5h", "1 hour 30 minutes", "half an hour", "3 saat". */
export function minutesIn(text) {
  let sum = null
  for (const [, n, unit] of String(text ?? '').matchAll(PIECE)) {
    const amount = /^\d/.test(n) ? Number(n.replace(',', '.')) : NUMBER[n.toLowerCase().split(' ')[0]]
    sum = (sum ?? 0) + amount * (/^(h|s)/i.test(unit) ? 60 : 1)
  }
  return sum === null ? null : Math.round(sum)
}
/** What a wish is mainly about. sides: of perspectives.mjs, where the look begins and what goes first; nothing is left out for it. */
export const FOCUS = {
  self: { words: /\b(your(self| own)|own (engineering|effectiveness|way)|way of working|starter kit|ai-kit)\b|kendi(ni|n|ne)|çalışma biçimi/i, sides: [] },
  experience: { words: /\b(ui|ux|interface|design|screens?|look and feel|layout|usability|accessib\w*|visual\w*)\b|arayüz|tasarım|ekran/i, sides: ['experience'] },
  features: { words: /\b(features?|capabilit\w+|innovat\w+|new functions?)\b|özellik|yenilik/i, sides: ['product', 'innovation'] },
  performance: { words: /\b(performance|faster|speed\w*|slow\w*|latency)\b|\bhız|yavaş/i, sides: ['performance'] },
  reliability: { words: /\b(reliab\w*|stab\w*|bugs?|robust\w*|errors?|tests?)\b|hata|güvenilir/i, sides: ['reliability'] },
  simplification: { words: /\b(simplif\w*|clean\s?up|remove|dead code|refactor\w*)\b|sadeleş|temizle/i, sides: ['simplification', 'architecture'] },
}
export const focusOf = (text) => Object.keys(FOCUS).find((k) => FOCUS[k].words.test(text ?? '')) ?? null
/** "Improve this project for 5 hours." -> {minutes: 300, goal: "Improve this project"} */
export function wish(text) {
  const minutes = minutesIn(text)
  const goal = String(text ?? '').replace(new RegExp(`\\s*\\b(for|within|in|during)?\\s*(the next)?\\s*${PIECE.source}(\\s*(and|ve)?\\s*${PIECE.source})?(\\s*boyunca)?`, 'giu'), ' ').replace(/\s+([.,;])/g, '$1').replace(/\s+/g, ' ').replace(/[\s.,;]+$/, '').trim()
  return { minutes, goal: goal || null, focus: focusOf(goal) }
}

/** A long run may do more than a short one, in the proportion the owner set for the usual time. Never less than the settings. */
export function scaled(a, minutes) {
  const f = Math.max(1, minutes / a.maxMinutes)
  return { maxMinutes: minutes, ...Object.fromEntries(['maxTasks', 'maxLines', 'maxSteps'].map((k) => [k, Math.round(a[k] * f)])) }
}

/** Without records: minutes by effort 1 to 5. A guess to begin with; every finished task corrects it. */
const USUAL = [0, 10, 20, 40, 75, 120]
/**
 * Minutes a task of this effort will take here. Tasks of the same effort first, all of them otherwise, by how they
 * compared with the guess. Those that were given up count as well: their time was spent, too.
 * One or two move the guess part of the way; from three on they are believed.
 */
export function expected(effort, attempts = []) {
  const usual = USUAL[Math.min(5, Math.max(1, Math.round(effort || 2)))]
  const seen = attempts.filter((a) => a.effort && a.minutes >= 1 && a.state !== 'rejected').slice(-60)
  const same = seen.filter((a) => a.effort === effort)
  const from = same.length >= 3 ? same : seen
  if (!from.length) return { minutes: usual, from: 0 }
  const ratio = Math.min(4, Math.max(0.2, median(from.map((a) => a.minutes / USUAL[Math.min(5, Math.max(1, a.effort))]))))
  return { minutes: Math.max(3, Math.round(usual * ratio ** Math.min(1, from.length / 3))), from: from.length }
}
/** Minutes for the last full check, the notes and the report. */
export const reserve = (max) => Math.round(Math.min(30, max * 0.1))
/** Below this nothing new is begun or looked for. */
export const least = (max) => Math.min(10, max * 0.15)
