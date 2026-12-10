import { appendFile, readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, loadEnv } from 'vite'
import { exportPages, head, safeSlug, serialize, escapeHtml } from './static.mjs'
import { exportFingerprint, publishedExportMatches, exportMarker } from './export-fingerprint.mjs'
import { resolveBuildConfig } from './config.mjs'

const env = { ...loadEnv('production', process.cwd(), ''), ...process.env }
const { apiBaseUrl, siteUrl, basePath } = resolveBuildConfig(env)
// Apply the same resolved values to Vite's client compilation and the static snapshot.
Object.assign(process.env, { VITE_API_BASE_URL: apiBaseUrl, VITE_SITE_URL: siteUrl, VITE_BASE_PATH: basePath })
// Fixtures are explicit and for CI/local checks only; deployment never enables this.
if (env.GITHUB_EVENT_NAME && env.BUILD_FIXTURE && env.DEPLOY_PRODUCTION === 'true') throw new Error('Cannot deploy fixtures')
const publicLists = JSON.parse(await readFile('config/public-lists.json', 'utf8'))
const listRedirects = new Map([['@Listas', 'l'], ...publicLists.map(list => ['@' + list.legacy, 'l/' + list.slug])])
const exportedPages = env.BUILD_FIXTURE
  ? JSON.parse(await readFile(resolve(env.BUILD_FIXTURE), 'utf8'))
  : await exportPages(apiBaseUrl, { onProgress: message => console.log(`[export] ${message}`) })
const pages = exportedPages.filter(page => !listRedirects.has(page.slug) && page.slug.toLowerCase() !== 'l')
const slugs = new Set()
for (const page of pages) {
  safeSlug(page.slug)
  if (slugs.has(page.slug)) throw new Error('Duplicate static route')
  slugs.add(page.slug)
}
const fingerprint = env.DEPLOY_PRODUCTION === 'true' ? exportFingerprint(pages) : null
if (fingerprint && env.SKIP_UNCHANGED_EXPORT === 'true'
    && await publishedExportMatches(siteUrl, basePath, fingerprint)) {
  console.log('O conteúdo exportado coincide com o site publicado. Build ignorado.')
  if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, 'unchanged=true\n')
  process.exit(0)
}
await build()
await build({ build: { ssr: 'src/entry-server.ts', outDir: '.ssr', emptyOutDir: true } })
const { render } = await import(pathToFileURL(resolve('.ssr/entry-server.js')).href)
const template = await readFile('dist/index.html', 'utf8')
const common = { pages: [], apiBaseUrl, siteUrl, basePath }
async function document(path, page, noIndex = false, clientOnly = false) {
  const snapshot = { ...common, page }
  const html = path ? await render(path, snapshot) : ''
  const shell = clientOnly ? template.replace('<div id="app">', '<div id="app" data-client-only>') : template
  return shell.replace('<!--page-head-->', () => head(page, siteUrl, noIndex))
    .replace('<!--app-html-->', () => html).replace('<!--page-data-->', () => serialize(snapshot))
}
await writeFile('dist/index.html', await document('/', null))
await writeFile('dist/404.html', await document('/__fallback__', null, true, true))
const workspaceShell = await document(null, null, true, true)
const systemPages = JSON.parse(await readFile('config/system-pages.json', 'utf8'))
for (const slug of new Set(Object.values(systemPages))) {
  const directory = join('dist', 'p', slug)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), await document('/p/' + slug + '/', null, true))
}
for (const path of ['a', 'a/estatisticas', 'a/files', 'a/users', 'a/pages', 'a/comments', 'a/subscribers', 'a/uncategorized-pages', 'a/images', 'a/non-existent-images', 'a/non-existent-pages', 'l', ...publicLists.map(list => 'l/' + list.slug)]) {
  const directory = join('dist', path)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), await document('/' + path + '/', null, true))
}
// Keep previously sent links working on static hosts, including their query parameters.
for (const [legacy, slug] of Object.entries(systemPages)) {
  const directory = join('dist', 'page@' + legacy)
  await mkdir(directory, { recursive: true })
  const target = basePath + 'p/' + slug + '/'
  await writeFile(join(directory, 'index.html'), '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="robots" content="noindex"><title>MDAWiki</title>'
    + '<script>location.replace(' + JSON.stringify(target) + ' + location.search + location.hash)</script>'
    + '<a href="' + escapeHtml(target) + '">Abrir página</a></html>')
}
for (const [legacy, path] of listRedirects) {
  const directory = join('dist', legacy)
  await mkdir(directory, { recursive: true })
  const target = basePath + path + '/'
  await writeFile(join(directory, 'index.html'), '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="robots" content="noindex"><title>MDAWiki</title>'
    + '<script>location.replace(' + JSON.stringify(target) + ' + location.search + location.hash)</script>'
    + '<a href="' + escapeHtml(target) + '">Abrir lista</a></html>')
}
for (const page of pages) {
  const directory = join('dist', safeSlug(page.slug))
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), await document(`/${encodeURIComponent(page.slug)}/`, page))
  for (const route of ['editar', 'historico']) {
    const workspace = join(directory, route)
    await mkdir(workspace, { recursive: true })
    await writeFile(join(workspace, 'index.html'), workspaceShell)
  }
}
if (fingerprint) await writeFile(join('dist', exportMarker), fingerprint + '\n')
await writeFile('dist/.nojekyll', '')
const urls = [siteUrl + '/', ...pages.map(p => `${siteUrl}/${encodeURIComponent(p.slug)}/`)]
await writeFile('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<url><loc>${escapeHtml(url)}</loc></url>`).join('')}</urlset>`)
console.log(`Generated ${pages.length} articles, homepage and API-backed 404 fallback.`)



