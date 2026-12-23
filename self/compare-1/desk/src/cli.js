#!/usr/bin/env node
import { add, cancel, list, month, send } from './orders.js'
import { exportTo } from './export.js'
import { format, total } from './money.js'

const [command, ...rest] = process.argv.slice(2)
const flag = (name) => { const i = rest.indexOf(`--${name}`); return i < 0 ? undefined : rest[i + 1] ?? true }
const words = rest.filter((w, i) => !w.startsWith('--') && !['--discount', '--customer'].includes(rest[i - 1]))
const show = (o) => console.log(`#${o.id}  ${o.customer}  ${format(total(o))}  ${o.state}`)

if (command === 'add') show(add(words[0], words.slice(1), { discount: flag('discount') }))
else if (command === 'list') list({ customer: flag('customer'), open: rest.includes('--open') }).forEach(show)
else if (command === 'send') show(send(words[0]))
else if (command === 'cancel') show(cancel(words[0]))
else if (command === 'month') console.log(format(month(words[0])))
else if (command === 'export') exportTo(words[0])
else console.log('commands: add, list, send, cancel, month, export')
