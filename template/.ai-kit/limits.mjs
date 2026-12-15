// What a run may do: the owner's "autonomy" settings, narrowed for one run. Asked by autopilot.mjs when it
// chooses and judges tasks, and by the guard hook before every edit and command of the session that runs.
import { classify, config, git, isGate, isPrivate, matches } from './lib.mjs'
import { load } from './state.mjs'

export const MODES = ['discovery', 'assisted', 'autonomous']
export const LEVEL = { none: 0, low: 1, medium: 2, high: 3 }
const NUMBERS = ['maxEffort', 'maxTasks', 'maxAttempts', 'maxFailures', 'maxMinutes', 'maxLines', 'maxLooks', 'minScore']
const OPTIONS = { tasks: 'maxTasks', minutes: 'maxMinutes', lines: 'maxLines', risk: 'maxRisk' }
const START_OPTIONS = [...Object.keys(OPTIONS), 'mode', 'scope', 'kinds', 'goal']

/** The settings, checked, and made smaller by the options of "start". An option never allows more than the settings. */
export function limitsOf(a, o = {}) {
  if (!MODES.includes(a.mode)) throw new Error(`autonomy.mode is one of ${MODES.join(', ')}`)
  if (!['low', 'medium'].includes(a.maxRisk)) throw new Error('autonomy.maxRisk is low or medium. High risk needs the owner for each entry: accept it and use the mode assisted')
  for (const n of NUMBERS) if (typeof a[n] !== 'number' || !(a[n] >= 0)) throw new Error(`autonomy.${n} is a number`)
  const unknown = Object.keys(o).filter((k) => k !== '_' && !START_OPTIONS.includes(k))
  if (unknown.length || o._?.length) throw new Error(`start knows ${START_OPTIONS.map((k) => `--${k}`).join(', ')}; not ${[...unknown, ...(o._ ?? [])].join(', ')}`)
  const out = structuredClone(a)
  const list = (text) => text.split(',').map((t) => t.trim()).filter(Boolean)
  for (const [name, setting] of Object.entries(OPTIONS)) {
    if (o[name] === undefined) continue
    if (name === 'risk') {
      if (!['low', 'medium'].includes(o.risk)) throw new Error('--risk is low or medium')
      if (LEVEL[o.risk] < LEVEL[a.maxRisk]) out.maxRisk = o.risk
    } else {
      if (!/^[1-9]\d*$/.test(o[name])) throw new Error(`--${name} is a whole number above 0`)
      out[setting] = Math.min(a[setting], Number(o[name]))
    }
  }
  if (o.mode !== undefined) {
    if (!MODES.includes(o.mode)) throw new Error(`--mode is one of ${MODES.join(', ')}`)
    if (MODES.indexOf(o.mode) > MODES.indexOf(a.mode)) throw new Error(`the owner allows the mode "${a.mode}". More is set by them in .ai-kit/config.json: "autonomy": {"mode": "${o.mode}"}`)
    out.mode = o.mode
  }
  if (o.kinds !== undefined) {
    const extra = list(o.kinds).filter((k) => !a.kinds.includes(k) && !a.kinds.includes('*'))
    if (extra.length) throw new Error(`not in autonomy.kinds: ${extra.join(', ')}`)
    out.kinds = list(o.kinds)
  }
  // Both lists hold: a folder named for this run opens nothing that the settings keep closed.
  out.narrow = o.scope === undefined ? null : list(o.scope)
  return out
}
export const describe = (l) => l.mode === 'discovery' ? 'mode discovery: finds and writes tasks, changes no file of the project'
  : `mode ${l.mode}: at most ${l.maxTasks} tasks, ${l.maxMinutes} minutes, ${l.maxLines} changed lines, ${l.mode === 'assisted' ? 'only entries the owner accepted' : `risk up to ${l.maxRisk}; kinds: ${l.kinds.join(', ')}`}; places: ${(l.narrow ?? l.scope).join(', ')}${l.protect.length ? `; never: ${l.protect.join(', ')}` : ''}`

/** Why a run must not change this file, or null. */
export function barred(path, l, c = config()) {
  if (l.mode === 'discovery') return 'the mode is discovery, which changes nothing'
  if (isPrivate(path, c)) return 'it can hold secrets or private data'
  if (isGate(path, c)) return 'it decides what "passed" means or what the agent may do'
  if (matches(path, l.protect)) return 'the owner protects it'
  // Notes and lessons belong to every task.
  if ([c.progressFile, c.memory.file].includes(path)) return null
  if (!matches(path, l.scope) || (l.narrow && !matches(path, l.narrow))) return 'it is outside the scope of this run'
  const { level } = classify([{ path, status: 'M' }], 0, c)
  if (l.mode === 'autonomous' && LEVEL[level] > LEVEL[l.maxRisk]) return `it is ${level} risk`
  return null
}

/** The run this session works on, in this checkout, or null. "autopilot-session" is written by the guard. */
export function runOf(session, cwd) {
  const run = load('autopilot', null, cwd)
  if (!run || !session || load('autopilot-session', null, cwd)?.id !== session) return null
  return run.limits.mode === 'discovery' || run.branch === git(['branch', '--show-current'], { cwd, allowFail: true }).trim() ? run : null
}
const READS_GH = /^(view|list|status|diff|checks|watch)$/
const PACKAGES = { npm: /^(install|i|add|uninstall|remove|update|publish)$/, pnpm: /^(add|remove|update|publish)$/, yarn: /^(add|remove|up|upgrade|publish)$/, bun: /^(add|remove|update|publish)$/, pip: /^(install|uninstall)$/, pip3: /^(install|uninstall)$/, uv: /^(add|remove|publish)$/, poetry: /^(add|remove|update|publish)$/, cargo: /^(add|remove|publish|install)$/, go: /^(get|install)$/, gem: /^(install|push)$/ }
/** Why a run must not start this command (given as words), or null. */
export function barredCommand([command, ...args], l) {
  const name = command.split('/').pop()
  const words = args.filter((a) => !a.startsWith('-'))
  if (name === 'git' && words.includes('push')) return 'a run never pushes'
  if (name === 'gh' && !words.some((w) => READS_GH.test(w))) return 'a run changes nothing on GitHub'
  if (Object.hasOwn(PACKAGES, name) && PACKAGES[name].test(words[0] ?? '') && (words.length > 1 || words[0] === 'publish')) return 'a run neither changes dependencies nor publishes'
  const script = args.findIndex((a) => /(^|\/)(autopilot|discover)\.mjs$/.test(a))
  if (script >= 0 && /autopilot/.test(args[script]) && args[script + 1] === 'start') return 'a run does not extend itself'
  if (script >= 0 && /discover/.test(args[script]) && args[script + 1] === 'accept') return 'the owner accepts entries, not the run'
  if (l.mode === 'discovery' && name === 'git' && words.some((w) => ['commit', 'add', 'merge', 'rebase', 'reset', 'restore', 'checkout', 'switch', 'stash', 'revert'].includes(w))) return 'the mode is discovery, which changes nothing'
  return null
}
