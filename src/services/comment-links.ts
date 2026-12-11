type CommentPart = { text: string; href?: string; external?: boolean }

const domain = String.raw`(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:[\p{L}]{2,63}|xn--[a-z0-9-]+)`
const email = String.raw`[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@${domain}`
const site = String.raw`https?://[^\s<>"']+|${domain}(?::\d{1,5})?(?:[/?#][^\s<>"']*)?`
const candidates = new RegExp(String.raw`(?<![\p{L}\p{N}@./:_%-])(?:(?<email>${email})|(?<site>${site}))(?![\p{L}\p{N}@_-])`, 'giu')

function trimSite(value: string): string {
  let text = value.replace(/[.,;:!?]+$/, '')
  for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']] as const) {
    while (text.endsWith(close) && text.split(close).length > text.split(open).length) {
      text = text.slice(0, -1).replace(/[.,;:!?]+$/, '')
    }
  }
  return text
}

export function commentLinks(body: string, hostname: string): CommentPart[] {
  const parts: CommentPart[] = []
  let cursor = 0
  for (const match of body.matchAll(candidates)) {
    const address = match.groups?.email
    const text = address ?? trimSite(match[0])
    let part: CommentPart
    if (address) {
      part = { text, href: 'mailto:' + address.replaceAll('%', '%25') }
    } else {
      let url: URL
      try {
        url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text)
      } catch {
        continue
      }
      if (url.username || url.password) continue
      part = { text, href: url.href, external: url.hostname !== hostname }
    }
    if (match.index > cursor) parts.push({ text: body.slice(cursor, match.index) })
    parts.push(part)
    cursor = match.index + text.length
  }
  if (cursor < body.length) parts.push({ text: body.slice(cursor) })
  return parts
}
