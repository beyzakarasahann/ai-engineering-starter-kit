// Names each failed test on the page of the run, where one sees it without opening the log.
const line = (t) => String(t).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
export default async function * (source) {
  for await (const { type, data } of source) {
    if (type !== 'test:fail' || data.details?.error?.failureType === 'subtestsFailed') continue
    const cause = data.details?.error?.cause ?? data.details?.error
    yield `::error title=${line(data.name).replaceAll(':', '%3A').replaceAll(',', '%2C')}::${line(String(cause?.stack ?? cause?.message ?? cause).slice(0, 3000))}\n`
  }
}
