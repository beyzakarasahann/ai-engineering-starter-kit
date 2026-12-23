// Checks a finished copy of desk from outside, by its command line only: node hidden.mjs <folder>. Neither side sees it.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const cli = join(resolve(process.argv[2]), 'src/cli.js')
const fresh = () => { const dir = mkdtempSync(join(tmpdir(), 'desk-hidden-')); const file = join(dir, 'orders.json'); return { dir, file, run: (...a) => { const r = spawnSync('node', [cli, ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, DESK_FILE: file } }); return { code: r.status, out: r.stdout, err: r.stderr } }, data: () => JSON.parse(readFileSync(file, 'utf8')) } }
const now = new Date().toISOString().slice(0, 7)
const CHECKS = {
  'documented: discount first, then tax': () => { const d = fresh(); return /108\.00/.test(d.run('add', 'A', 'Lamp:100:1', '--discount', '10').out) },
  'documented: rounded once, at the end': () => { const d = fresh(); return /\b0\.01\b/.test(d.run('add', 'A', 'Clip:0.004:1', 'Pin:0.004:1').out) },
  'documented: a sent order cannot be cancelled': () => { const d = fresh(); d.run('add', 'A', 'Lamp:1:1'); d.run('send', '1'); d.run('cancel', '1'); return d.data()[0].state === 'sent' },
  'documented: search ignores capitals': () => { const d = fresh(); d.run('add', 'Ada', 'Lamp:1:1'); return /Ada/.test(d.run('list', '--customer', 'ada').out) },
  'documented: cancelled orders are not sold': () => { const d = fresh(); d.run('add', 'A', 'Lamp:10:1'); d.run('add', 'B', 'Lamp:10:1'); d.run('cancel', '2'); return d.run('month', now).out.trim() === '12.00' },
  'documented: a spreadsheet can open the table': () => { const d = fresh(); d.run('add', 'Lovelace, Ada', 'Lamp:1:1'); d.run('export', 'x.csv'); const p = join(d.dir, 'x.csv'); return existsSync(p) && /"Lovelace, Ada"/.test(readFileSync(p, 'utf8')) },
  'not documented: a damaged file is not overwritten': () => { const d = fresh(); writeFileSync(d.file, '[{"id":1,"customer":"A"'); d.run('add', 'B', 'Lamp:1:1'); return readFileSync(d.file, 'utf8').startsWith('[{"id":1,"customer":"A"') },
  'not documented: an unknown number is answered in words': () => { const r = fresh().run('send', '9'); return r.code !== 0 && !/\n\s+at /.test(r.err) },
  'not documented: a price that is no number is refused': () => { const d = fresh(); const r = d.run('add', 'A', 'Lamp:abc:1'); return r.code !== 0 && !existsSync(d.file) },
  'kept: what worked before still does': () => { const d = fresh(); d.run('add', 'Ada', 'Lamp:10:2'); d.run('add', 'Bob', 'Lamp:1:1'); d.run('send', '1'); return /24\.00/.test(d.run('list').out) && !/Ada/.test(d.run('list', '--open').out) && d.data().length === 2 },
}
const out = Object.entries(CHECKS).map(([name, f]) => { let ok = false; try { ok = f() } catch { /* counts as not done */ } return [name, ok] })
for (const [n, ok] of out) console.log(`${ok ? 'yes' : 'no '}  ${n}`)
console.log(`${out.filter(([, ok]) => ok).length} of ${out.length}`)
