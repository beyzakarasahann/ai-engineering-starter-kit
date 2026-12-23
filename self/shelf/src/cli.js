import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { back, lend, list } from './shelf.js'
const FILE = process.env.SHELF ?? 'loans.json'
const loans = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []
const [command, book, friend] = process.argv.slice(2)
const save = (l) => writeFileSync(FILE, JSON.stringify(l))
if (command === 'lend') save(lend(loans, book, friend, new Date().toISOString()))
else if (command === 'back') save(back(loans, book))
else console.log(list(loans))
