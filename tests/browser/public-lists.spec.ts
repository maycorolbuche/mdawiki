import { expect, test } from '@playwright/test'

test('public catalog opens without login and links to the image route', async ({ page, request }) => {
  expect((await request.get('/l/imagens/')).status()).toBe(200)
  await page.route('http://127.0.0.1:8080/**', async route => {
    const url = new URL(route.request().url())
    const data = url.pathname.endsWith('/catalog')
      ? { items: [{ id: 1, slug: 'Imagem-Teste', title: 'Imagem de teste' }], next_offset: null }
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
