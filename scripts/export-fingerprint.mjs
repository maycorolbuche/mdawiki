import { createHash } from 'node:crypto'

export const exportMarker = 'assets/mdawiki-export.sha256'

export function exportFingerprint(pages) {
  const hash = createHash('sha256')
  const ordered = [...pages].sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
  // The API randomly samples related pages on each export.
  for (const { related_pages: _sample, ...page } of ordered) {
    hash.update(JSON.stringify(page, (_key, value) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      }
      return value
    }))
    hash.update('\n')
  }
  return hash.digest('hex')
}

export async function publishedExportMatches(siteUrl, basePath, fingerprint) {
  const url = new URL(basePath + exportMarker, siteUrl)
  url.searchParams.set('check', String(Date.now()))
  const response = await fetch(url, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 404) return false
  if (!response.ok) throw new Error(`Falha ao consultar a assinatura da publicação: HTTP ${response.status}`)
  return (await response.text()).trim() === fingerprint
}
