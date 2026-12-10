import { expect, test } from '@playwright/test'

const headings = ['Páginas Aleatórias', 'Top 10 das últimas 24 horas', 'Top 10 dos últimos 7 dias', 'Top 10 dos últimos 30 dias', 'Nos ajude com esses conteúdos', 'Últimas alterações']
const article = (id: string, title: string) => ({ id, slug: id, title, description: 'Resumo do conteúdo da wiki.', image: 'http://127.0.0.1:4173/assets/ico_classe_dbv.svg' })
const home = {
  random: [article('Aleatória_1', 'Primeira página'), article('Aleatória_2', 'Segunda página'), article('Aleatória_3', 'Terceira página')],
  top_24h: [article('Hoje', 'Artigo de hoje')], top_week: [article('Semana', 'Artigo da semana')], top_month: [article('Mês', 'Artigo do mês')],
  missing: [article('Conteúdo_novo', 'Conteúdo a criar')], recent: [article('Recente', 'Artigo atualizado')],
}
const headers = { 'access-control-allow-origin': 'http://127.0.0.1:4173', 'access-control-allow-credentials': 'true' }

test('static home keeps layout but embeds no dynamic items or article catalog', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1535, height: 900 } })
  const page = await context.newPage()
  await page.goto('http://127.0.0.1:4173/')
  for (const heading of headings) await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  const cover = page.locator('.home-cover')
  await expect(cover.locator('img')).toHaveCount(2)
  for (const asset of ['logo_a3d3.svg', 'logo_mdawiki_texto.svg']) {
    const image = cover.locator(`img[src$="/assets/${asset}"]`)
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  await expect(page.locator('.home-random-card')).toHaveCount(0)
  await expect(page.locator('.home-table')).toHaveCount(0)
  const snapshot = JSON.parse((await page.locator('#page-data').textContent())!)
  expect(snapshot.pages).toEqual([])
  expect(snapshot.page).toBeNull()
  expect(snapshot).not.toHaveProperty('home')
  const columns = await page.locator('.home-rankings .home-panel').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)))
  expect(new Set(columns).size).toBe(1)
  await context.close()
})

test('home loads legacy panels from API and keeps internal links in SPA', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (/Hydration.*mismatch/i.test(message.text())) errors.push(message.text()) })
  await page.setViewportSize({ width: 1535, height: 1000 })
  await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ headers, json: { data: route.request().url().endsWith('/home') ? home : { user: null, csrf_token: 'test' } } }))
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(5)
  await expect(page.getByRole('link', { name: 'Conteúdo a criar', exact: true })).toHaveClass(/text-danger/)
  await expect(page.getByRole('link', { name: 'Artigo do mês', exact: true })).toHaveAttribute('href', '/M%C3%AAs/')
  await expect(page.locator('.alert.alert-warning')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/home-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.main-content')).toHaveCSS('margin-left', '0px')
  await expect(page.locator('#site-menu')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const columns = await page.locator('.home-rankings .home-panel').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top))
  expect(columns[1]).toBeGreaterThan(columns[0]!)
  expect(columns[2]).toBeGreaterThan(columns[1]!)
  await page.screenshot({ path: 'test-results/home-mobile.png', fullPage: true })
  expect(errors).toEqual([])
})

test('initial load is empty and F5 shows cached panels while API revalidates', async ({ page }) => {
  let calls = 0
  let release = () => {}
  await page.route('http://127.0.0.1:8080/**', async route => {
    if (!route.request().url().endsWith('/home')) return route.fulfill({ headers, json: { data: { user: null, csrf_token: 'test' } } })
    calls++
    await new Promise<void>(resolve => { release = resolve })
    return route.fulfill({ headers, json: { data: { ...home, random: calls === 1 ? home.random : [article('Novo', 'Novo sorteio da API')] } } })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => calls).toBe(1)
  await expect(page.locator('.home-loading')).toBeVisible()
  await expect(page.locator('.home-random-card')).toHaveCount(0)
  release()
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect.poll(() => calls).toBe(2)
  await expect(page.locator('.home-loading')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Artigo atualizado', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Artigo de hoje', exact: true })).toBeVisible()
  release()
  await expect(page.getByRole('link', { name: 'Novo sorteio da API' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Primeira página' })).toHaveCount(0)
})

test('home failure shows no preloaded items and retry loads every block', async ({ page }) => {
  let fail = true
  await page.route('http://127.0.0.1:8080/**', route => route.fulfill({ headers, status: fail ? 503 : 200, json: fail ? { error: { message: 'Unavailable' } } : { data: home } }))
  await page.goto('/')
  await expect(page.locator('.alert.alert-warning')).toBeVisible()
  await expect(page.locator('.home-random-card')).toHaveCount(0)
  await expect(page.locator('.home-loading')).toHaveCount(0)
  fail = false
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByRole('link', { name: 'Artigo atualizado', exact: true })).toBeVisible()
  await expect(page.locator('.alert.alert-warning')).toHaveCount(0)
})


test('SPA return shows cache during refresh and retains it on invalid response or API failure', async ({ page }) => {
  let mode: 'success' | 'invalid' | 'failure' = 'success'
  let calls = 0
  let release = () => {}
  await page.route('http://127.0.0.1:8080/**', async route => {
    if (!route.request().url().endsWith('/home')) return route.fulfill({ headers, json: { data: { user: null, csrf_token: 'test' } } })
    calls++
    if (calls > 1) await new Promise<void>(resolve => { release = resolve })
    return route.fulfill({ headers, status: mode === 'failure' ? 503 : 200, json: mode === 'failure' ? { error: { message: 'Unavailable' } } : { data: mode === 'invalid' ? { random: [] } : home } })
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  await page.getByRole('link', { name: 'Faça uma Doação', exact: true }).first().click()
  await page.getByRole('link', { name: 'MDAWiki — Página inicial', exact: true }).first().click()
  await expect.poll(() => calls).toBe(2)
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  await expect(page.locator('.home-loading')).toContainText('Atualizando')
  mode = 'invalid'; release()
  await expect(page.locator('.alert.alert-warning')).toContainText('Exibindo os dados salvos')
  await expect(page.getByRole('link', { name: 'Artigo da semana', exact: true })).toBeVisible()
  mode = 'failure'
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect.poll(() => calls).toBe(3)
  release()
  await expect(page.locator('.alert.alert-warning')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Primeira página' })).toBeVisible()
  mode = 'success'
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect.poll(() => calls).toBe(4)
  release()
  await expect(page.locator('.alert.alert-warning')).toHaveCount(0)
})

test('home advertises Plus only to guests and readers without an active plan', async ({ page }) => {
  const user = { ID: 1, NOME: 'Leitor', APELIDO: 'Leitor', NIVEL: 0 }
  let session = { user: null as typeof user | null, csrf_token: 'test', plus: { active: false } }
  let resolveSession: (() => void) | undefined
  await page.route('http://127.0.0.1:8080/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/auth/session') && session.plus.active) {
      await new Promise<void>(resolve => { resolveSession = resolve })
    }
    return route.fulfill({ headers, json: { data: path.endsWith('/home') ? home : session } })
  })
  const banner = page.getByRole('link', { name: /Conheça o MDAWiki Plus/ })
  await page.goto('/')
  await expect(banner).toHaveAttribute('href', '/p/plus')
  await expect(banner.locator('img')).toBeVisible()
  await expect.poll(() => banner.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)

  session = { ...session, user }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Menu de Leitor' })).toBeVisible()
  await expect(banner).toBeVisible()

  session = { ...session, plus: { active: true } }
  await page.reload()
  await expect(banner).toHaveCount(0)
  await expect.poll(() => Boolean(resolveSession)).toBe(true)
  resolveSession!()
  await expect(page.getByRole('button', { name: 'Menu de Leitor' })).toBeVisible()
  await expect(banner).toHaveCount(0)
})
