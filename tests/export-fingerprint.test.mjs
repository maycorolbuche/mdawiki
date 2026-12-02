import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exportFingerprint } from '../scripts/export-fingerprint.mjs'

test('the export fingerprint detects additions, edits and deletions', () => {
  const first = { slug: 'A', html: '<p>A</p>', categories: [{ id: 1, title: 'Categoria' }] }
  const second = { slug: 'B', html: '<p>B</p>' }
  const published = exportFingerprint([first, second])

  assert.equal(exportFingerprint([second, {
    related_pages: [{ slug: 'Sugestão aleatória' }],
    categories: [{ title: 'Categoria', id: 1 }], html: '<p>A</p>', slug: 'A',
  }]), published)
  assert.notEqual(exportFingerprint([first, second, { slug: 'C' }]), published)
  assert.notEqual(exportFingerprint([{ ...first, html: '<p>Alterado</p>' }, second]), published)
  assert.notEqual(exportFingerprint([first]), published)
})
