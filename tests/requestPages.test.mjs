import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let server
let isRequestDetail
let formatCreatedAt
let formatInvoiceDate

before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  ;({ isRequestDetail } = await server.ssrLoadModule(resolve('src', 'lib', 'requestDetails.ts')))
  ;({ formatCreatedAt, formatInvoiceDate } = await server.ssrLoadModule(resolve('src', 'lib', 'requestDates.ts')))
})

after(async () => {
  await server?.close()
})

function detail() {
  return {
    id: 8,
    no_factura: 'F-123',
    fecha_factura: '2026-12-16',
    proveedor: 1,
    concepto: 2,
    referencia_bancaria: 3,
    total: 250.5,
    observaciones: null,
    cambio_moneda: 4,
    proveedor_info: { nombre: 'Proveedor' },
    concepto_info: { nombre: 'Concepto' },
    cuenta_info: { banco_info: { nombre: 'Banco' } },
    moneda_info: { nombre: 'Moneda' },
  }
}

test('accepts a detail and marks inaccessible related records as unavailable', () => {
  assert.equal(isRequestDetail(detail()), true)
  assert.equal(isRequestDetail({ ...detail(), proveedor_info: null, cuenta_info: null }), true)
  assert.equal(isRequestDetail({ ...detail(), cuenta_info: { banco_info: null } }), true)
})

test('rejects malformed or incomplete detail data', () => {
  assert.equal(isRequestDetail({ ...detail(), total: null }), false)
  assert.equal(isRequestDetail({ ...detail(), moneda_info: [] }), false)
  assert.equal(isRequestDetail({ ...detail(), cuenta_info: {} }), false)
})

test('formats stored dates and explicitly reports invalid values', () => {
  assert.match(formatCreatedAt('2026-12-16T17:00:00'), /2026/)
  assert.match(formatInvoiceDate('2026-12-16'), /16.*2026/)
  assert.match(formatCreatedAt('invalid'), /Fecha no válida/)
  assert.match(formatInvoiceDate('invalid'), /Fecha no válida/)
})
