import { expect, test } from '@playwright/test'

const headers = {
  'access-control-allow-origin': 'http://127.0.0.1:4173',
  'access-control-allow-credentials': 'true',
}

test('materiais são visíveis sem login e o download depende da autorização da API', async ({ page }) => {
  let access: 401 | 403 | 200 = 401
  await page.route('http://127.0.0.1:8080/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/v1/developer-materials/especialidades-aventureiros') {
      return route.fulfill({ headers, contentType: 'application/xml', body: '<materiais />' })
    }
    if (url.pathname === '/v1/developer-materials/especialidades') {
      if (access === 200) return route.fulfill({ headers, json: { category: 'Especialidades', pages: [] } })
      return route.fulfill({ status: access, headers, json: { error: { code: access === 401 ? 'plus_login_required' : 'plus_required' } } })
    }
    return route.fulfill({ headers, json: { data: { user: null, csrf_token: 'test' } } })
  })
  await page.goto('/p/materiais-para-desenvolvedores/')
  await expect(page.locator('#site-menu').getByRole('link', { name: 'Materiais para Desenvolvedores, Plus' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Materiais para Desenvolvedores' })).toBeVisible()
  await expect(page.getByText('Os downloads desta página são exclusivos para assinantes Plus.')).toBeVisible()

  const pathfinders = page.getByRole('region', { name: 'Especialidades de Desbravadores' })
  const json = pathfinders.getByRole('button', { name: 'Baixar JSON' })
  await json.click()
  await expect(page.getByRole('alert').getByRole('link', { name: 'Fazer login' })).toBeVisible()
  access = 403
  await json.click()
  await expect(page.getByRole('alert')).toContainText('Você precisa de uma assinatura Plus ativa')
  access = 200
  const download = page.waitForEvent('download')
  await json.click()
  expect((await download).suggestedFilename()).toBe('mdawiki-especialidades.json')
  const adventurers = page.getByRole('region', { name: 'Especialidades de Aventureiros' })
  const xmlDownload = page.waitForEvent('download')
  await adventurers.getByRole('button', { name: 'Baixar XML' }).click()
  expect((await xmlDownload).suggestedFilename()).toBe('mdawiki-especialidades-aventureiros.xml')
})
