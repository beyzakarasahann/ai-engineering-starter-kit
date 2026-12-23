/** All loans, newest last. */
export const lend = (loans, book, friend, at) => [...loans, { book, friend, at }]
export const back = (loans, book) => loans.filter((l) => l.book !== book)
export const list = (loans) => loans.map((l) => `${l.book}: ${l.friend}`).join('\n')
