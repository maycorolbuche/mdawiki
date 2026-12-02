export function formatRevisionDate(value?: string | null): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?)?$/.exec(value)
  if (!match) return value
  const [, year, month, day, time] = match
  return time ? `${day}/${month}/${year} ${time}` : `${day}/${month}/${year}`
}
