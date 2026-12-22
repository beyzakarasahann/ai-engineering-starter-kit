// The page itself. It asks the local server for one part at a time, draws it, and keeps nothing but the key of this tab.
import { guesses, h, rail, span, split, weekly } from '/charts.js'

const $ = (id) => document.getElementById(id)
const GROUPS = [
  ['Now', [['overview', 'Overview', 'now'], ['session', 'Autonomous session', 'now'], ['tasks', 'Tasks', 'tasks'], ['agents', 'Agents', 'agents']]],
  ['Direction', [['opportunities', 'Opportunities', 'opportunities'], ['project', 'Project', 'project']]],
  ['Learning', [['improvement', 'Self-improvement', 'improvement'], ['skills', 'Skills', 'skills'], ['memory', 'Memory', 'memory'], ['experiments', 'Experiments', 'experiments']]],
  ['System', [['analytics', 'Analytics', 'analytics'], ['capabilities', 'Capabilities', 'capabilities'], ['settings', 'Settings and permissions', 'settings']]],
]
const PAGES = Object.fromEntries(GROUPS.flatMap(([, list]) => list.map(([id, name, part]) => [id, { name, part }])))
const at = { project: null, page: 'overview', stamp: '', data: null, drawn: '' }
let key = null

/* ---------- Asking ---------- */

async function api(path, body) {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', headers: { ...(key ? { 'x-kit-key': key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const answer = await res.json().catch(() => ({ error: `answer ${res.status}` }))
  if (!res.ok) throw Object.assign(new Error(answer.error), { status: res.status })
  return answer
}
const of = (path) => `${path}${path.includes('?') ? '&' : '?'}project=${at.project}`
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true }, 5000) }

/* ---------- Pieces ---------- */

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) : '–')
const clock = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–')
const number = (n) => (n === null || n === undefined ? 'not measured' : n >= 10_000 ? Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n) : Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(n))
const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`
const share = (n, all) => (all ? `${n} of ${all}` : 'not measured')
const TONE = { good: '✓', warn: '!', bad: '✕', busy: '●', none: '○' }
const STATES = {
  done: ['good', 'kept'], open: ['none', 'open'], blocked: ['warn', 'given up'], rejected: ['bad', 'rejected'], skipped: ['none', 'left out'], dismissed: ['none', 'dismissed'], accepted: ['good', 'accepted'], cancelled: ['none', 'cancelled'], failed: ['bad', 'failed'],
  working: ['busy', 'working'], paused: ['warn', 'paused'], stopped: ['bad', 'stopped'], silent: ['warn', 'no sign for a while'], 'too old': ['warn', 'too old to go on'],
  'in use': ['good', 'in use'], ready: ['none', 'ready, not used yet'], limited: ['warn', 'switched off in part'], 'not installed': ['none', 'not installed'],
  active: ['good', 'in use'], experimental: ['busy', 'on trial'], candidate: ['none', 'candidate'], evaluated: ['good', 'tried, waits for a yes'], deprecated: ['none', 'replaced or retired'],
  improved: ['good', 'better'], better: ['good', 'better'], worse: ['bad', 'worse'], equivalent: ['none', 'the same'], same: ['none', 'the same'], unclear: ['none', 'not settled'], inconclusive: ['none', 'not settled'],
  APPROVE: ['good', 'approved'], REJECT: ['bad', 'refused'], PASS: ['good', 'passed'], FAIL: ['bad', 'failed'], passed: ['good', 'passed'], gone: ['none', 'dropped'],
}
function state(s, text) { const [tone, name] = STATES[s] ?? ['none', String(s)]; return h('span', { class: `state ${tone}` }, h('i', { 'aria-hidden': 'true' }, TONE[tone]), h('span', {}, text ?? name)) }
const mark = (tone, text) => h('span', { class: `state ${tone}` }, h('i', { 'aria-hidden': 'true' }, TONE[tone]), h('span', {}, text))
const part = (title, note, ...inside) => h('section', {}, h('h2', {}, title), note && h('p', { class: 'note' }, note), inside)
const head = (title, lead) => [h('h1', {}, title), lead && h('p', { class: 'lead' }, lead)]
const facts = (list) => h('dl', { class: 'facts' }, list.filter(Boolean).map(([name, value, small, big]) => h('div', {}, h('dt', {}, name), h('dd', { class: big ? 'big' : null }, value, small && h('small', {}, small)))))
const pairs = (list) => h('dl', { class: 'pairs' }, list.filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, Array.isArray(v) ? h('ul', {}, v.map((x) => h('li', {}, x))) : v)]))
const said = (list) => h('ul', { class: 'said' }, list.map((x) => h('li', {}, x)))
const fold = (id, title, side, body) => h('details', { 'data-id': id }, h('summary', {}, h('span', { class: 'title' }, title), h('span', { class: 'side' }, side)), h('div', { class: 'body' }, body))
const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { class: x[0] === '#' ? 'num' : null, scope: 'col' }, x.replace('#', ''))))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', { class: heads[i][0] === '#' ? 'num' : i === 0 ? 'wide' : null }, x ?? '–')))))))
function command(text) {
  const b = h('button', { type: 'button', onclick: async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(b.previousSibling); b.textContent = 'Selected' }
    setTimeout(() => { b.textContent = 'Copy' }, 2000)
  } }, 'Copy')
  return h('div', { class: 'command' }, h('code', {}, text), b)
}
const empty = (text, line) => h('div', { class: 'empty' }, h('p', {}, text), line && command(line))
/** A list with a search field and one choice, both of which survive a new drawing. */
const chosen = {}
function filtered(id, list, { by, pick, find, draw, none }) {
  const now = chosen[id] ??= { pick: '', find: '' }
  const holder = h('div', {})
  const fill = () => {
    const hits = list.filter((x) => (!now.pick || by(x) === now.pick) && (!now.find || find(x).toLowerCase().includes(now.find.toLowerCase())))
    holder.replaceChildren(...(hits.length ? hits.map(draw) : [h('p', { class: 'note' }, none ?? 'Nothing fits this choice.')]))
    count.textContent = hits.length === list.length ? `${list.length}` : `${hits.length} of ${list.length}`
  }
  const count = h('span', { class: 'quiet', role: 'status' })
  const kinds = [...new Set(list.map(by).filter(Boolean))].sort()
  if (now.pick && !kinds.includes(now.pick)) now.pick = ''
  const bar = h('div', { class: 'filters' },
    h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search in this list', value: now.find, 'data-id': `${id}-find`, oninput: (e) => { now.find = e.target.value; fill() } }),
    h('select', { 'aria-label': pick, 'data-id': `${id}-pick`, value: now.pick, onchange: (e) => { now.pick = e.target.value; fill() } }, h('option', { value: '' }, pick), kinds.map((k) => h('option', { value: k, selected: k === now.pick }, k))), count)
  fill()
  return [bar, holder]
}
const go = (page, text) => h('a', { href: `#${at.project}/${page}` }, text)

/* ---------- The sections ---------- */

const taskFold = (t) => fold(t.id, t.title, [t.kind, t.minutes !== null ? span(t.minutes) : null, t.state === 'open' ? mark('busy', 'in work') : state(t.state)].filter(Boolean).map((x) => (typeof x === 'string' ? h('span', {}, x) : x)), pairs([
  ['Reference', h('span', { class: 'id' }, t.id)], ['When', clock(t.at)], ['Done by', t.by === 'run' ? 'an autonomous session' : 'an ordinary session'], ['Risk', t.level], ['Took', t.minutes === null ? null : `${span(t.minutes)}${t.expected ? `; expected about ${span(t.expected)}` : ''}`], ['Lines changed', t.lines],
  ['Why it ended', t.why], ['Waits for', t.needs], ['Attempts', t.tries.map((x) => `${x.did ?? 'an approach'}${x.failed ? `. Failed: ${x.failed}` : ''}`)], ['Criteria', t.criteria?.map((c) => `${c.text}: ${c.result ?? 'not checked yet'}`)],
  ['Skills', t.skills?.join(', ')], ['Worth seen afterwards', t.useful ? `${t.useful.seen ? 'yes' : 'no'}${t.useful.text ? `, ${t.useful.text}` : ''}` : null], ['Missing in its text', t.missing && [t.missing].flat().map((m) => (typeof m === 'string' ? m : m.what ?? JSON.stringify(m)))], ['Files', t.files], ['Commits', t.commits.join(', ')],
]))
const RUNS = { discovery: 'Look only', assisted: 'Build what you accepted', autonomous: 'Choose and build' }
const mean = { discovery: 'Finds and writes tasks, changes nothing', assisted: 'Builds only ideas you said yes to', autonomous: 'Chooses its tasks within the limits' }

function overview(d) {
  const { project: p, run, checks: k } = d
  const bad = d.health.filter((x) => x.bad)
  const title = run ? run.goal ?? 'A session is open' : bad.length ? `${plural(bad.length, 'thing')} to repair` : d.standing.length ? 'Work is open here' : 'Nothing is running'
  const verified = k.result === null ? mark('warn', 'not checked') : k.result === 'nothing to check' ? mark('none', 'nothing to check') : state(k.result)
  return [
    head(title, run ? [state(run.state), ` on ${run.branch}. ${span(run.time.active)} worked, ${span(run.time.left)} left.`] : d.last ? `The last session ended ${clock(d.last.ended)}: ${d.last.stop ?? 'finished'}.` : 'No autonomous session has run in this project yet.'),
    run && part('This session', null, rail(run), h('p', {}, go('session', 'Follow or control it'))),
    part('Where the project stands', null, facts([
      ['Branch', p.branch, `${plural(p.ahead, 'commit')} ahead of ${p.base}`], ['Not committed', plural(p.changed, 'file')], ['Checks for this content', verified, k.risk === 'none' ? 'no code changed' : `${k.risk} risk${k.reasons.length ? `: ${k.reasons.slice(0, 2).join(', ')}` : ''}`],
      ['Independent review', k.audit === 'not needed' ? mark('none', 'not needed') : k.audit === 'needed' ? mark('warn', 'needed') : state(k.audit)],
    ])),
    d.standing.length > 0 && part('Open here', 'What a new session would go on with.', h('ul', { class: 'plain' }, d.standing.map((s) => h('li', {}, s.text, s.next.split(', then ').map((x) => command(x.startsWith('node ') ? x : `${s.next.split(/ (?=\w+, then )/)[0]} ${x}`)))))),
    d.health.length > 0 && part('Installation', null, h('ul', { class: 'plain' }, d.health.map((x) => h('li', {}, mark(x.bad ? 'bad' : 'warn', x.what), x.fix && h('div', { class: 'note' }, x.fix))))),
    part('Latest tasks', d.counts.tasks ? `${d.counts.done} of ${d.counts.tasks} recorded tasks were kept${d.counts.waiting ? `; ${d.counts.waiting} wait for you` : ''}.` : null, d.recent.length ? [d.recent.map(taskFold), h('p', { class: 'note' }, go('tasks', 'All tasks'))] : empty('No task was recorded yet. Every task that Claude Code begins with the kit appears here.')),
    part('Installed', null, h('p', {}, p.version ? `Version ${p.version} with ${p.components.join(', ')}.` : 'This folder has the scripts of the kit, and no record of an installation.', ' ', go('capabilities', 'What it can do')), h('p', { class: 'note' }, h('code', {}, p.path))),
  ]
}

const form = { goal: 'Improve this project', hours: '3', focus: '', mode: '', tasks: '', lines: '', scope: '' }
function starter(d) {
  const s = d.start
  const order = Object.keys(RUNS)
  const out = h('div', {})
  form.mode = order.indexOf(form.mode) > order.indexOf(s.mode) || !form.mode ? s.mode : form.mode
  const write = () => {
    const minutes = Math.round(Number(form.hours) * 60)
    const wrong = !form.goal.trim() ? 'Say what should get better.' : !(minutes >= 5) ? 'At least 5 minutes.' : minutes > s.longest ? `The longest session allowed here is ${span(s.longest)} (autonomy.maxSessionMinutes).` : null
    const long = minutes % 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}`
    const extra = [form.mode !== s.mode && `mode ${form.mode}`, form.tasks && `at most ${form.tasks} tasks`, form.lines && `at most ${form.lines} lines`, form.scope.trim() && `only in ${form.scope.trim()}`].filter(Boolean)
    const goal = `${form.goal.trim().replace(/[\s.]+$/, '').replace(/\s+/g, ' ')}${form.focus ? `, above all ${form.focus}` : ''}`
    out.replaceChildren(...(wrong ? [mark('bad', wrong)] : [command(`/autopilot ${goal} for ${long}${extra.length ? `. Limits: ${extra.join(', ')}` : ''}`),
      h('p', { class: 'note' }, 'Paste it into Claude Code in this project. It names the limits and asks for your yes before anything is built. This page cannot start a session by itself: a page could be reached by a program, your yes cannot.')]))
  }
  const field = (name, label, hint, el) => { el.addEventListener('input', () => { form[name] = el.value; write() }); el.dataset.id = `form-${name}`; return h('label', { class: name === 'goal' ? 'all' : null }, label, el, hint && h('span', {}, hint)) }
  const pick = (now, list) => h('select', {}, list.map(([v, t, off]) => h('option', { value: v, selected: v === now, disabled: off }, t)))
  write()
  return [h('div', { class: 'form' },
    field('goal', 'What should get better', null, h('input', { value: form.goal, maxlength: 300 })),
    field('hours', 'Hours', `up to ${span(s.longest)}`, h('input', { type: 'number', min: 0.25, step: 0.25, max: s.longest / 60, value: form.hours })),
    field('focus', 'Emphasis', 'where it looks first', pick(form.focus, [['', 'Whatever is worth most'], ...['new features', 'the user interface', 'performance', 'reliability', 'simplification'].map((x) => [x, x[0].toUpperCase() + x.slice(1)])])),
    field('mode', 'How far it may go', mean[s.mode === 'autonomous' ? form.mode : s.mode] + (s.mode === 'autonomous' ? '' : '. More: autonomy.mode in the settings'), pick(form.mode, order.map((m) => [m, RUNS[m], order.indexOf(m) > order.indexOf(s.mode)]))),
    field('tasks', 'At most this many tasks', 'empty: grows with the time', h('input', { type: 'number', min: 1, value: form.tasks })),
    field('lines', 'At most this many lines', 'empty: grows with the time', h('input', { type: 'number', min: 1, value: form.lines })),
    field('scope', 'Only in these files', s.scope.join(', ') === '**' ? 'such as src/**; empty: the whole project' : `allowed: ${s.scope.join(', ')}`, h('input', { value: form.scope }))), out]
}
function session(d) {
  const { run, last } = d
  const act = (action, text, name) => h('button', { type: 'button', onclick: async (e) => { if (action === 'halt' && !confirm('Stop this session? No further edit or task. What was kept stays in its commits.')) return; e.target.disabled = true; try { toast((await api(of('/api/control'), { action })).said); await load(true) } catch (error) { toast(error.message); e.target.disabled = false } } }, text ?? name)
  const lastPart = last && part('The last session', `${last.goal ?? 'No goal was named'}. ${clock(last.started)} to ${clock(last.ended)}. Ended because: ${last.stop ?? 'finished'}.`, last.tasks.map(taskFold), last.report.length > 0 && fold('report', 'Its report', [], h('ul', { class: 'said' }, last.report.filter((l) => l.trim()).map((l) => h('li', {}, l.replace(/^[\s-]+/, ''))))))
  if (!run) return [head('Autonomous session', 'Say what should get better and for how long. The rest is chosen, built, checked and kept or taken back by itself.'), part('A new session', null, starter(d)), part('What it may do', 'Set by you in .ai-kit/config.json.', h('p', {}, `${s1(d.start.words)}.`)), lastPart]
  const b = run.budget
  const waits = run.tasks.filter((t) => t.needs)
  return [
    head(run.goal ?? 'A session without a named goal', null),
    h('p', { class: 'lead' }, state(run.state), ` since ${clock(run.started)} on ${run.branch}. ${mean[run.mode]}.`),
    part('Time', run.time.last !== null ? `The last sign of work was ${run.time.last < 1 ? 'less than a minute' : span(run.time.last)} ago.` : null, rail(run),
      h('div', { class: 'actions' }, run.state !== 'paused' && run.state !== 'stopped' && act('pause', 'Pause'), run.state !== 'stopped' && act('halt', 'Stop')),
      ['paused', 'stopped', 'too old'].includes(run.state) && [h('p', { class: 'note' }, run.state === 'paused' ? 'It goes on when you say so, in Claude Code:' : 'It can only be closed now, in Claude Code. The report says what was reached:'), command(run.state === 'paused' ? '/autopilot resume' : '/autopilot report')]),
    part('What it used', 'Of what this session may use. A limit that is reached ends it.', facts([['Tasks kept', ...budget(b.tasks)], ['Lines changed', ...budget(b.lines)], ['Commands and edits', ...budget(b.steps)]])),
    waits.length > 0 && part('Waits for you', null, h('ul', { class: 'plain' }, waits.map((t) => h('li', {}, h('h3', {}, t.title), h('p', {}, t.needs))))),
    part('Tasks', run.open ? null : 'None is in work at this moment.', run.tasks.length ? run.tasks.slice().reverse().map(taskFold) : h('p', { class: 'note' }, 'It is still looking for what is worth doing.')),
    part('What it may do', null, h('p', {}, `${s1(run.allowed)}.`)), lastPart,
  ]
}
const s1 = (t) => { const x = String(Array.isArray(t) ? t.join(', ') : t).replace(/\.$/, ''); return x[0]?.toUpperCase() + x.slice(1) }
const budget = ([n, max]) => [`${number(n)} of ${number(max)}`, h('span', { class: 'meter', 'aria-hidden': 'true', at: { display: 'block' } }, h('i', { at: { width: `${Math.min(100, 100 * n / Math.max(1, max))}%` } }))]

function tasks(d) {
  return [head('Tasks', d.total ? `${plural(d.total, 'task')} recorded in this project, from autonomous and ordinary sessions.` : null),
    d.work && part('In work now', null, h('p', {}, h('strong', {}, d.work.title), ` since ${clock(d.work.started)}`)),
    d.plan && part('The plan of this branch', d.plan.goal, h('ol', { class: 'steps' }, d.plan.steps.map((s) => h('li', { class: s.done ? 'done' : s.out ? 'here' : null }, h('h3', {}, s.do), h('div', { class: 'note' }, s.done ? 'done' : s.out ? 'with an agent' : s.after.length ? `after step ${s.after.join(', ')}` : 'open', s.check ? [', shown by ', h('code', {}, String(s.check))] : null))))),
    d.pictures.length > 0 && part('Before and after', 'Pictures that tasks took of the running product.', d.pictures.slice(-4).map((v) => h('div', { class: 'pictures' }, [['before', v.before], ['after', v.after]].map(([w, name]) => h('figure', {}, picture(name, `${v.view}, ${v.width} pixels, ${w}`), h('figcaption', {}, `${v.view}, ${w}`)))))),
    part('All of them', d.list.length < d.total ? `The latest ${d.list.length}.` : null, d.list.length ? filtered('tasks', d.list, { by: (t) => STATES[t.state]?.[1] ?? t.state, pick: 'All results', find: (t) => `${t.title} ${t.id} ${t.kind} ${t.files.join(' ')}`, draw: taskFold }) : empty('Nothing was recorded yet. In Claude Code just say what you want done; the kit begins the task and records its end.'))]
}
function picture(name, alt) { const img = h('img', { alt, loading: 'lazy' }); fetch(of(`/api/picture?name=${encodeURIComponent(name)}`), { headers: { 'x-kit-key': key } }).then(async (r) => { if (r.ok) img.src = URL.createObjectURL(await r.blob()); else img.replaceWith(h('p', { class: 'note' }, 'The picture is gone.')) }).catch(() => {}); return img }

function agents(d) {
  return [head('Agents', `At most ${d.limits.agents} at once, ${plural(d.limits.calls, 'call')} per plan and ${d.limits.minutes} minutes each. Most tasks are done without any.`),
    part('At work', null, d.out.length ? h('ul', { class: 'plain' }, d.out.map((s) => h('li', {}, h('h3', {}, s.do), h('div', { class: 'note' }, `${s.role}, ${s.model}, since ${clock(s.at)}${s.files.length ? `; may change ${s.files.join(', ')}` : ''}`)))) : h('p', { class: 'note' }, 'No agent holds a step of a plan here.')),
    part('How they did', 'Each did other steps, so the rows are no comparison.', d.record.length ? table(['Role and model', '#Pieces', '#Accepted', '#First try', '#Minutes', '#Tokens', 'Failures'], d.record.map((r) => [r.who, r.attempts, r.accepted, r.first, r.minutes, r.tokens === null ? 'not reported' : number(r.tokens), r.failures.join(', ') || 'none'])) : empty('No agent has done a piece of a plan yet.')),
    d.pieces.length > 0 && part('The latest pieces', null, table(['Step', 'Role', 'Result', '#Minutes', 'When'], d.pieces.map((p) => [`${p.plan ?? ''} ${p.step ?? ''}`.trim(), p.role, state(p.result), p.minutes, clock(p.at)]))),
    part('Independent reviews', null, d.reviews.length ? d.reviews.map((r, i) => fold(`review-${r.at ?? i}`, clock(r.at), [state(r.verdict)], r.findings.length ? said(r.findings) : h('p', { class: 'note' }, 'No finding was recorded.'))) : empty('No review was recorded yet. Changes of medium and high risk need one before a merge.')),
    d.installed.length > 0 && part('Installed roles', null, h('ul', { class: 'plain' }, d.installed.map((a) => h('li', {}, h('h3', {}, a.name), h('div', { class: 'note' }, a.description)))))]
}
function opportunities(d) {
  const one = (x) => fold(x.id, x.title, [h('span', {}, x.side), h('span', { title: 'worth against effort' }, `${number(x.score)} points`), x.state === 'open' ? null : state(x.state)], [pairs([
    ['Reference', h('span', { class: 'id' }, x.id)], ['Rests on', x.basis === 'counted' ? 'counted in the code and its history' : x.basis], ['Risk', x.risk], ...(x.idea ? [['For', x.idea.who], ['Problem', x.idea.problem], ['Proposal', x.idea.solution], ['Instead', x.idea.instead], ['If nothing is done', x.idea.nothing], ['Shows its worth', x.idea.success], ['Must not happen', x.idea.mustNot], ['Not known', x.idea.unsure], ['Assumes', x.idea.assumes], ['Can be tested by', x.idea.test], ['Effort', x.idea.effort ? `${x.idea.effort} of 5` : null]] : []),
    ['Evidence', x.found], ['Files', x.files], ['Decided because', x.because]]), h('p', { class: 'note' }, 'Its complete task text; a yes or no is given in Claude Code or in your terminal:'), command(`node .ai-kit/discover.mjs show ${x.id}`)])
  return [head('Opportunities', 'What is worth building, simplifying or removing, by worth against effort. Found by counting and by looking; nothing here is built without a yes or a limit you set.'),
    part('The list', d.more ? `${d.more} more of lower worth are not shown.` : null, d.list.length ? filtered('ideas', d.list, { by: (x) => x.side, pick: 'All sides', find: (x) => `${x.title} ${x.kind} ${x.files.join(' ')}`, draw: one }) : empty('Nothing was found yet. A look at the product, in Claude Code:', '/improve-codebase')),
    part('What the product is', 'Ideas are measured by these answers.', h('ul', { class: 'plain' }, d.product.map((q) => h('li', {}, h('h3', {}, q.question), q.answer ? h('p', {}, q.answer) : h('div', { class: 'note' }, q.outdated ? 'The answer is outdated: its lines have changed.' : 'Not answered yet.'))))),
    d.answered.length > 0 && part('Decided', 'These are not suggested again while their evidence stays the same.', d.answered.map((x) => fold(`a-${x.id}`, x.title ?? x.id, [state(x.state === 'done' ? 'done' : 'dismissed', x.state === 'done' ? 'done' : null)], pairs([['Why', x.why ?? 'no reason was given'], ['By', x.by === 'look' ? 'dropped while looking' : x.by], ['When', day(x.at)]])))),
    d.outdated.length > 0 && part('No longer true', null, h('ul', { class: 'plain' }, d.outdated.map((x) => h('li', {}, x.title, h('div', { class: 'note' }, x.why)))))]
}
function project(d) {
  const o = d.objective
  return [head('Project', o ? o.text : 'No objective over several weeks is set.'),
    o ? part('Milestones', o.started ? `Since ${day(o.started)}.` : null, h('ol', { class: 'steps' }, o.milestones.map((m) => h('li', { class: m.reached ? 'done' : m.current ? 'here' : null }, h('h3', {}, m.title ?? m.id), h('div', { class: 'note' }, m.reached ? 'reached' : m.current ? 'in work' : `after ${m.after.join(', ')}`), m.tasks.length > 0 && said(m.tasks.map((t) => [t.what ?? t.id, t.state && t.state !== 'open' ? ` (${t.state})` : ''].join('')))))))
      : part('Objective', null, empty('An objective has milestones, a budget and conditions to stop. In Claude Code:', '/plan-work <what should be true in a few weeks>')),
    part('Branches', null, table(['Branch', 'Last commit', 'When'], d.branches.map((b) => [h('code', {}, b.name), b.subject, clock(b.at)]))),
    d.checkouts.length > 1 && part('Checkouts', null, table(['Folder', 'Branch'], d.checkouts.map((c) => [h('code', {}, c.path), `${c.branch ?? 'no branch'}${c.here ? ', this one' : ''}`]))),
    part('Latest commits', null, table(['What', 'Commit', 'When'], d.commits.map((c) => [c.subject, h('code', {}, c.id), clock(c.at)])))]
}
function improvement(d) {
  const allowed = Object.entries(d.limits.allow ?? {})
  const items = (list) => list.map((x) => fold(x.id, x.name ?? x.what, [h('span', {}, x.kind), state(x.state)], [pairs([
    ['Reference', h('span', { class: 'id' }, x.id)], ['Weakness', x.what], ['Seen in', x.tasks ? plural(x.tasks, 'separate task') : null], ['Expected', x.why], ['Change', x.change], ['Changes', x.target], ['Versions', x.versions], ['Tried in', x.trials ? plural(x.trials, 'task') : null],
    ['Result', x.result ? x.result.text : 'not measured'], ['Has to show', x.yardstick ? `after at least ${x.yardstick.minTrials} trials, chance at most ${x.yardstick.maxChance}` : null], ['Evidence', x.evidence], ['History', x.history.map((s) => `${day(s.at)}: ${STATES[s.to]?.[1] ?? s.to}${s.why ? `, ${s.why}` : ''}`)]]),
    x.rollback && [h('p', { class: 'note' }, 'Can be taken back at any time:'), command(x.rollback)]]))
  const live = d.items.filter((x) => ['candidate', 'experimental', 'evaluated', 'active'].includes(x.state))
  const past = d.items.filter((x) => !live.includes(x))
  return [head('Self-improvement', 'Weaknesses the kit found in its own way of working, what it tried against them, and what the records say about the result.'),
    part('The engine', allowed.length ? null : 'evolution.allow is empty: it finds and proposes, and tries nothing by itself.', d.engine.length ? said([d.engine].flat()) : null, allowed.length > 0 && pairs(allowed.map(([k, v]) => [k, `may try ${JSON.stringify(v)}`]))),
    part('Candidates, trials and changes in use', null, live.length ? items(live) : empty('No change is waiting, on trial or in use.')),
    part('Weaknesses', 'Things that came back in separate tasks. One time is no pattern.', d.weaknesses.length ? d.weaknesses.map((w) => fold(w.id, w.what, [h('span', {}, w.kind)], pairs([['Concerns', w.target], ['Why this kind of change', w.why], ['Seen in', w.tasks ? plural(w.tasks, 'separate task') : null], ['Evidence', w.evidence]]))) : empty('Nothing came back often enough to count as one.')),
    past.length > 0 && part('Ended', 'Rejected, retired and taken back. They stay on record so that nobody tries them again unknowingly.', items(past)),
    d.judgement?.length > 0 && part('Were the ideas right?', null, said([d.judgement].flat())),
    d.advice.length > 0 && part('Settings the records speak for', 'Yours to change.', table(['Setting', 'Now', 'Advice', 'Because'], d.advice.map((a) => [h('code', {}, a.setting), String(a.now), String(a.to), a.why])))]
}
function skills(d) {
  return [head('Skills', d.said ? `${d.said} of ${d.tasks} recorded tasks name the skills they used.` : 'No recorded task names a skill yet, so their use is not measured.'),
    d.list.length ? filtered('skills', d.list, { by: (s) => (s.kit ? 'of the kit' : 'of this project'), pick: 'All skills', find: (s) => `${s.name} ${s.description}`, draw: (s) => fold(s.name, h('strong', {}, `/${s.name}`), [h('span', {}, s.used ? `${plural(s.used, 'task')}, ${s.done} kept` : 'no use recorded'), s.manual && h('span', {}, 'only when you type it')], [h('p', {}, s.description), pairs([['Comes from', s.kit ? 'the kit' : 'this project'], ['Length', `${number(s.size)} characters`], ['First try', s.used ? share(s.first, s.used) : null], ['History', s.history.map((x) => `${day(x.at)}: ${STATES[x.to]?.[1] ?? x.to} (${x.by})${x.why ? `, ${x.why}` : ''}`)]])]) }) : empty('No skill is installed in this folder.')]
}
function memory(d) {
  return [head('Memory', d.list.length ? `${plural(d.list.length, 'lesson')}. A task gets at most ${d.limit} that fit it.` : 'What was learned here and applies again.'),
    part('Lessons and preferences', null, d.list.length ? filtered('memory', d.list, { by: (l) => l.kind, pick: 'All kinds', find: (l) => `${l.lesson} ${l.why} ${l.when.join(' ')}`, draw: (l) => fold(l.id, l.lesson, [h('span', {}, l.kind), l.outdated && mark('warn', 'outdated')], [pairs([['Reference', h('span', { class: 'id' }, l.id)], ['Because', l.why], ['Applies to', l.when.join(', ')], ['Think again if', l.reconsider], ['No longer true', l.outdated], ['Added', `${day(l.added)}${l.auto ? ', by itself' : ''}`], ['Confidence', `${l.status ?? 'kept'}, ${Math.round(l.confidence * 100)} of 100 by its proof and use`], ['Use', `given ${l.usage.given ?? 0}, helped ${l.usage.helped ?? 0}, misled ${l.usage.misled ?? 0}`]])]) }) : empty('Nothing is kept yet. Say in Claude Code what should be remembered, for example:', '/remember Keep explanations short')),
    d.answers.length > 0 && part('Answers about the code', 'Good as long as the lines they rest on stay the same.', d.answers.map((a) => fold(a.id, a.question, [a.state === 'holds' ? mark('good', 'holds') : mark('warn', a.state)], [h('p', {}, a.answer), h('p', { class: 'note' }, a.sources.join(', '))]))),
    d.decisions.length > 0 && part('Decisions', null, d.decisions.map((x) => fold(x.key, x.question, [h('span', {}, x.level), x.settled ? mark('good', 'decided') : mark('none', 'open')], pairs([['Choice', x.choice], ['Because', x.because], ['Failed since', x.failures || null], ['When', day(x.at)]])))),
    d.changes.length > 0 && part('Changes', null, table(['Lesson', 'What happened', 'When'], d.changes.map((c) => [c.lesson ?? c.id, [c.did, c.status].filter(Boolean).join(', ') || '–', clock(c.at)])))]
}
function experiments(d) {
  return [head('Experiments', 'Two ways of working on the same tasks, with a measure fixed beforehand. "Not settled" is a result: the numbers were too small.'),
    d.open && part('Running', d.open.objective, h('p', {}, `${d.open.done} of ${d.open.jobs} jobs done, round ${d.open.round}, since ${clock(d.open.started)}.`)),
    part('Results', null, d.list.length ? d.list.map((e) => fold(e.id, e.name ?? e.objective, [h('span', {}, e.kind), state(e.verdict)], [h('p', {}, e.objective), pairs([['Supposed', e.hypotheses], ['Because', e.why], ['Decision', e.decision && { keep: 'keep it', reject: 'leave it', open: 'none' }[e.decision]], ['When', clock(e.at)]]),
      e.metrics.length > 0 && table(['Measure', '#With', '#Without', '#Pairs', 'Verdict', '#Chance'], e.metrics.map((m) => [m.name, number(m.with), number(m.without), m.n, state(m.word), m.chance])), e.metrics.length > 0 && h('p', { class: 'note' }, 'Chance: how often a difference this large would appear if both ways were equally good.')])) : empty('No experiment was made here. They cost real work, so they are only made when a question deserves it.', 'node .ai-kit/experiment.mjs form')),
    d.trend.length > 0 && part('How the work has changed', null, said(d.trend)), d.methods.length > 0 && part('Ways that were compared', null, said(d.methods)),
    d.loops.length > 0 && part('Measured improvements', null, table(['Goal', '#From', '#To', '#Rounds', 'When'], d.loops.map((l) => [l.goal, l.from, l.to, l.rounds, clock(l.at)])))]
}
function analytics(d) {
  const t = d.totals
  const u = d.used
  const min = (ms) => span(ms / 60_000)
  return [head('Analytics', 'Only what was recorded or measured. What nobody measured is said to be so.'),
    part('Tasks', null, facts([['Kept', t.tasks ? share(t.done, t.tasks) : 'not measured', 'finished tasks', true], ['At the first try', t.tasks ? share(t.first, t.tasks) : 'not measured', 'finished tasks', true], ['Rejected by you', t.tasks || t.rejected ? t.rejected : 'not measured', null, true], ['Waited for you', t.tasks || t.waited ? t.waited : 'not measured', 'tasks that needed a decision', true]]),
      d.weeks.length > 0 ? [h('h3', { at: { 'margin-top': '24px' } }, 'By week'), weekly(d.weeks), fold('weeks', 'The numbers', [], table(['Week from', '#Kept', '#First try', '#Given up', '#Minutes'], d.weeks.map((w) => [w.from, w.done, w.first, w.blocked, w.minutes])))] : h('p', { class: 'note' }, 'A chart by week appears with the first finished task.')),
    d.sizes.length > 0 && part('Expected and real time', 'Each point is a task. Above the line it took longer than expected.', guesses(d.sizes), fold('sizes', 'The numbers', [], table(['Task', '#Expected', '#Took', 'Result'], d.sizes.map((x) => [x.title, x.expected, x.minutes, state(x.state)])))),
    d.kinds.length > 0 && part('By kind', null, table(['Kind', '#Tasks', '#Kept', '#First try', '#Half within (min)'], d.kinds.map((k) => [k.kind, k.tasks, k.done, k.first, k.minutes]))),
    part('Checks', null, d.checks.runs ? [h('p', {}, `${plural(d.checks.runs, 'run')} took ${span(d.checks.seconds / 60)}${d.checks.saved ? `; ${span(d.checks.saved / 60)} were not spent again on identical content` : ''}.`), table(['Check', '#Seconds, usually', '#Runs', '#Failed'], d.checks.list.map((x) => [x.name, x.seconds, x.runs, x.fails]))] : h('p', { class: 'note' }, 'Not measured: no check has run through the kit here.')),
    part('Tokens and time in sessions', u ? `${plural(u.sessions, 'session')} of the last ${u.days} days, from the app's own records. Their format is not documented, so this is a sign and no bill.` : null, u ? [facts([['Tokens written', number(u.output), null, true], ['Tokens read anew', number(u.input), 'without what was cached', true], ['Written by agents', number(u.agents), null, true], ['Failed calls', share(u.failed, u.calls), null, true]]), split([{ name: 'the model', value: u.model, text: min(u.model) }, { name: 'commands', value: u.tools, text: min(u.tools) }]), h('p', { class: 'note' }, `Waiting for a person took ${min(u.person)} and is not in the bar.`), u.habits.length > 0 && said(u.habits.map((x) => `${x.text} (${x.sessions} of ${x.of} sessions)`))] : h('p', { class: 'note' }, 'Not measured: there are no session records for this folder.')),
    part('Autonomous sessions', null, d.autopilot.length ? table(['Ended', 'Mode', '#Minutes', '#Kept', '#Given up', '#Rejected', '#Lines', 'Because'], d.autopilot.map((r) => [clock(r.at), RUNS[r.mode] ?? r.mode, r.minutes, r.done, r.blocked, r.rejected, r.lines, r.stop])) : h('p', { class: 'note' }, 'None has ended yet.'))]
}
function capabilities(d) {
  const count = (s) => d.list.filter((x) => x.state === s).length
  return [head('Capabilities', `${count('in use')} in use, ${count('ready')} ready, ${count('limited')} switched off in part, ${count('not installed')} not installed.`),
    h('p', { class: 'note' }, '"In use" means there are records of its use in this project. "Experimental" means its benefit is not shown yet. An effect is only named where records show one.'),
    d.list.map((c) => fold(c.id, [h('strong', {}, c.name), h('div', { class: 'note' }, c.purpose)], [c.experimental && h('span', {}, 'experimental'), state(c.state)], [pairs([
      ['Phase', c.phase], ['Component', c.component ?? 'always installed'], ['Limited because', c.off], ['Needs', c.needs.map((n) => d.list.find((x) => x.id === n)?.name ?? n).join(', ')], ['Used', c.used === null ? 'not counted' : c.used ? `${plural(c.used, 'record')}${c.last ? `, the latest ${day(c.last)}` : ''}` : 'never in this project'],
      ['Effect shown here', c.effect ?? 'none measured'], ['Not proven', c.uncertain]]), c.commands.map(command)]))]
}
function settings(d) {
  const show = (v) => (v === null ? 'none' : Array.isArray(v) ? (v.length ? v.map((x) => (typeof x === 'string' ? x : x?.name ?? JSON.stringify(x))).join(', ') : 'empty') : typeof v === 'object' ? (Object.keys(v).length ? JSON.stringify(v) : 'empty') : String(v))
  return [head('Settings and permissions', 'To read, not to change: a page must not be able to widen what the kit may do.'),
    d.wrong.length > 0 && part('To repair', 'Until then the usual values are shown below.', said(d.wrong)),
    part('Never done by itself', null, said(d.closed)),
    part('Settings', null, h('p', { class: 'note' }, 'Yours are in ', h('code', {}, d.file), ', their meaning is in ', h('code', {}, '.ai-kit/README.md'), '.'),
      filtered('settings', d.rows, { by: (r) => (r.own ? 'in your file' : 'usual value'), pick: 'All settings', find: (r) => `${r.name} ${show(r.value)}`, draw: (r) => fold(r.name, h('code', {}, r.name), [h('span', {}, show(r.value).length > 60 ? `${show(r.value).slice(0, 60)}…` : show(r.value)), r.own && h('span', {}, 'in your file')], pairs([['Now', show(r.value)], ['Usual', show(r.usual)]])) })),
    part('Hooks', 'Scripts that Claude Code runs by itself; they hold the limits.', d.hooks.length ? table(['Event', 'For', '#Scripts'], d.hooks.map((x) => [x.event, x.matcher, x.count])) : empty('No hook is active here, so nothing is guarded.'))]
}
const DRAW = { overview, session, tasks, agents, opportunities, project, improvement, skills, memory, experiments, analytics, capabilities, settings }

/* ---------- Moving around ---------- */

function navigation() {
  $('nav').replaceChildren(...GROUPS.flatMap(([group, list]) => [h('h2', {}, group), ...list.map(([id, name]) => h('a', { href: `#${at.project}/${id}`, 'aria-current': id === at.page ? 'page' : null }, name))]))
}
/** A new drawing keeps what is unfolded, where the reader is, and the field they are in. */
function draw(fresh) {
  const open = new Set([...document.querySelectorAll('details[open]')].map((x) => x.dataset.id))
  const [active, from, y] = [document.activeElement?.dataset?.id, document.activeElement?.selectionStart, scrollY]
  $('content').replaceChildren(...[DRAW[at.page](at.data)].flat(9).filter(Boolean))
  if (fresh) { scrollTo(0, 0); return }
  for (const x of document.querySelectorAll('details')) if (open.has(x.dataset.id)) x.open = true
  scrollTo(0, y)
  const el = active && document.querySelector(`[data-id="${CSS.escape(active)}"]`)
  if (el) { el.focus({ preventScroll: true }); try { if (from !== null && from !== undefined) el.setSelectionRange(from, from) } catch { /* a number field */ } }
}
let turn = 0
const kept = new Map()
async function load(quiet = false) {
  const mine = ++turn
  const { name, part: what } = PAGES[at.page]
  document.title = `${name} · ${$('project').selectedOptions[0]?.textContent ?? ''}`
  const before = kept.get(`${at.project}/${what}`)
  // What was read a moment ago stands there at once, and is replaced when the new answer differs.
  if (!quiet && before) { at.data = before.data; at.drawn = before.text; draw(true); quiet = true }
  if (!quiet) $('content').replaceChildren(h('p', { class: 'loading', role: 'status' }, `Reading ${name.toLowerCase()}…`))
  try {
    const answer = await api(of(`/api/data?part=${what}`))
    if (mine !== turn) return
    $('live').textContent = `Read at ${new Date(answer.at).toLocaleTimeString('en-GB')}`
    const text = JSON.stringify(answer.data)
    kept.set(`${at.project}/${what}`, { data: answer.data, text })
    if (quiet && text === at.drawn) return
    at.data = answer.data
    at.drawn = text
    draw(!quiet)
  } catch (error) {
    if (mine !== turn) return
    if (error.status === 401) return closed(error.message)
    if (quiet) { $('live').textContent = 'No answer from the local server'; return }
    $('content').replaceChildren(...head('This part could not be read', error.message), empty('What is wrong with the installation, in your terminal:', 'node .ai-kit/kit.mjs'))
  }
}
function closed(why) {
  sessionStorage.removeItem('kit-key')
  key = null
  $('live').textContent = ''
  $('nav').replaceChildren()
  $('content').replaceChildren(...head('Open this page from your project', `${why ? `${s1(why)}. ` : ''}Each start of the server has its own key, so an old tab or a copied address does not work.`), command('/dashboard'), h('p', { class: 'note' }, 'in Claude Code, or in a terminal in the project:'), command('node .ai-kit/dashboard.mjs open'))
}
function follow() {
  const [project, page] = location.hash.slice(1).split('/')
  const list = [...$('project').options].map((x) => x.value)
  at.project = list.includes(project) ? project : list.at(-1)
  at.page = Object.hasOwn(PAGES, page ?? '') ? page : 'overview'
  at.stamp = ''
  $('project').value = at.project
  $('nav').classList.remove('open')
  $('menu').setAttribute('aria-expanded', 'false')
  navigation()
  load()
}
async function begin() {
  const [first, ticket] = location.hash.slice(1).split('.')
  key = sessionStorage.getItem('kit-key')
  if (ticket) {
    history.replaceState(null, '', `#${first}/overview`)
    try { key = (await api('/api/enter', { ticket })).key; sessionStorage.setItem('kit-key', key) } catch (error) { if (!key) return closed(error.message) }
  }
  if (!key) return closed()
  let list
  try { list = await api('/api/projects') } catch (error) { return closed(error.status === 401 ? 'the server was started again' : error.message) }
  if (!list.length) return closed('no project is open here')
  $('project').replaceChildren(...list.map((p) => h('option', { value: p.id }, p.name)))
  addEventListener('hashchange', follow)
  $('project').addEventListener('change', (e) => { location.hash = `${e.target.value}/${at.page}` })
  $('menu').addEventListener('click', () => { const open = $('nav').classList.toggle('open'); $('menu').setAttribute('aria-expanded', String(open)) })
  follow()
  // The records are looked at every few seconds, and read again only when one of them changed. A clock runs on in a session.
  let beat = 0
  setInterval(async () => {
    if (document.hidden || !key) return
    try {
      const { stamp } = await api(of('/api/stamp'))
      const changed = at.stamp && stamp !== at.stamp
      at.stamp = stamp
      if (changed || (++beat % 6 === 0 && at.data?.run)) await load(true)
    } catch (error) { if (error.status === 401) closed(error.message); else $('live').textContent = 'The local server has ended. Type /dashboard to start it' }
  }, 5000)
}
begin()
