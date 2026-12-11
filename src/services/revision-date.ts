export function formatRevisionDate(value?: string | null): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?)?$/.exec(value)
  if (!match) return value
  const [, year, month, day, time] = match
  return time ? `${day}/${month}/${year} ${time}` : `${day}/${month}/${year}`
}

const brasiliaDateTime = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export function formatBrasiliaDateTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return value
  return brasiliaDateTime.format(date).replace(', ', ' ')
}
