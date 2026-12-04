import { expect, test } from '@playwright/test'

test('public catalog opens without login and links to the image route', async ({ page, request }) => {
  expect((await request.get('/l/imagens/')).status()).toBe(200)
  await page.route('http://127.0.0.1:8080/**', async route => {
    const url = new URL(route.request().url())
    const data = url.pathname.endsWith('/catalog')
      ? { items: [{ id: 1, slug: 'Imagem-Teste', title: 'Imagem de teste', width: 640, height: 480, extension: 'jpg' }], next_offset: null }
      : { user: null, csrf_token: 'test' }
    if (url.pathname.endsWith('/catalog')) expect(url.searchParams.get('type')).toBe('imagens')
    await route.fulfill({
      headers: {
        'access-control-allow-origin': 'http://127.0.0.1:4173',
        'access-control-allow-credentials': 'true',
      },
      json: { data },
    })
  })
  await page.goto('/l/')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Listas', exact: true })).toBeVisible()
  await main.getByRole('link', { name: 'Imagens', exact: true }).click()
  await expect(page).toHaveURL(/\/l\/imagens\/?$/)
  await expect(main.getByRole('link', { name: 'Imagem de teste' })).toHaveAttribute('href', '/i/Imagem-Teste')
})

test('public lists show video thumbnails and mark missing destinations', async ({ page }) => {
  const fixtures = {
    videos: { id: 1, slug: 'Artigo', title: 'Artigo com vídeo', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    imagens_inexistentes: { id: 2, slug: 'Imagem-Ausente', title: 'Imagem ausente' },
    links_inexistentes: { id: 3, slug: 'Associação-da-Califórnia', title: 'Associação da Califórnia' },
  }
  await page.route('https://i.ytimg.com/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" />',
  }))
  await page.route('http://127.0.0.1:8080/**', async route => {
    const type = new URL(route.request().url()).searchParams.get('type') as keyof typeof fixtures
    await route.fulfill({
      headers: {
        'access-control-allow-origin': 'http://127.0.0.1:4173',
        'access-control-allow-credentials': 'true',
      },
      json: { data: type in fixtures ? { items: [fixtures[type]], next_offset: null } : { user: null, csrf_token: 'test' } },
    })
  })
  await page.goto('/l/videos/')
  const video = page.getByRole('link', { name: 'Abrir vídeo de Artigo com vídeo em nova aba' })
  await expect(video).toHaveAttribute('href', fixtures.videos.url)
  await expect(video.locator('img')).toHaveAttribute('src', 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')

  for (const [path, name, href] of [
    ['imagens-inexistentes', 'Imagem ausente', '/i/Imagem-Ausente'],
    ['links-inexistentes', 'Associação da Califórnia', '/Associa%C3%A7%C3%A3o-da-Calif%C3%B3rnia/'],
  ]) {
    await page.goto('/l/' + path + '/')
    if (path === 'links-inexistentes') await expect(page.getByRole('heading', { name: 'Páginas inexistentes' })).toBeVisible()
    const link = page.getByRole('link', { name, exact: true })
    await expect(link).toHaveAttribute('href', href)
    await expect(link).toHaveClass(/text-danger/)
  }
})

test('redirect list links to the origin without redirecting, and to the destination', async ({ page }) => {
  await page.route('http://127.0.0.1:8080/**', route => route.fulfill({
    headers: {
      'access-control-allow-origin': 'http://127.0.0.1:4173',
      'access-control-allow-credentials': 'true',
    },
    json: { data: new URL(route.request().url()).searchParams.get('type') === 'redirecionamentos'
      ? { items: [{ id: 1, slug: 'A1', title: 'A1', destination: 'Emblema-A1', destination_title: 'Emblema A1' }], next_offset: null }
      : { user: null, csrf_token: 'test' } },
  }))
  await page.goto('/l/')
  const main = page.getByRole('main')
  await main.getByRole('link', { name: 'Redirecionamentos', exact: true }).click()
  await expect(main.getByRole('link', { name: 'A1', exact: true })).toHaveAttribute('href', '/A1/?redirect=no')
  await expect(main.getByRole('link', { name: 'Emblema A1', exact: true })).toHaveAttribute('href', '/Emblema-A1/')
})

test('search shows the redirect destination and links to the original page', async ({ page }) => {
  await page.route('http://127.0.0.1:8080/**', route => route.fulfill({
    headers: {
      'access-control-allow-origin': 'http://127.0.0.1:4173',
      'access-control-allow-credentials': 'true',
    },
    json: { data: new URL(route.request().url()).pathname.endsWith('/search')
      ? { items: [{ id: '1', slug: 'A1', title: 'A1', redirect_slug: 'Emblema-A1', redirect_title: 'Emblema A1',
        description: 'Descrição do emblema.', image: '/assets/ico_classe_dbv.svg' }], next_offset: null }
      : { user: null, csrf_token: 'test' } },
  }))
  await page.goto('/p/busca?q=A1')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: 'Emblema A1', exact: true })).toHaveAttribute('href', '/Emblema-A1/')
  await expect(main.getByRole('link', { name: 'A1', exact: true })).toHaveAttribute('href', '/A1/?redirect=no')
  await expect(main.getByText('Descrição do emblema.')).toBeVisible()
  await expect(main.locator('.search-result-image')).toHaveAttribute('src', '/assets/ico_classe_dbv.svg')
})
