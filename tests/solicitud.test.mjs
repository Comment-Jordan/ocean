import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let server
let buildRequestDetails

before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const module = await server.ssrLoadModule(resolve('src', 'lib', 'solicitud.ts'))
  buildRequestDetails = module.buildRequestDetails
})

after(async () => {
  await server?.close()
})

function makeForm(ids) {
  const form = new FormData()
  const fields = {
    invoiceNumber: ' F-001 ',
    invoiceDate: '2026-12-16',
    supplier: '12',
    concept: '13',
    bankReference: '14',
    currencyExchange: '8d3ad1fb-5bc6-402d-b75d-1c36e6eb0640',
    total: '0',
    observations: ' ',
  }
  for (const id of ids) {
    for (const [name, value] of Object.entries(fields)) {
      form.set(`details[${id}][${name}]`, value)
    }
  }
  return form
}

test('maps each remaining detail and permits optional observations and zero total', () => {
  const result = buildRequestDetails(makeForm([0, 3]), [0, 3])
  assert.equal(result.length, 2)
  assert.deepEqual(result[0], {
    no_factura: 'F-001',
    fecha_factura: '2026-12-16',
    proveedor: '12',
    concepto: '13',
    banco: '14',
    cambio_moneda: '8d3ad1fb-5bc6-402d-b75d-1c36e6eb0640',
    total: '0',
    observaciones: '',
  })
})

test('rejects blank and missing required fields', () => {
  const form = makeForm([0, 3])
  form.set('details[3][invoiceNumber]', '  ')
  assert.throws(() => buildRequestDetails(form, [0, 3]), /detalle 2/)
  form.delete('details[0][supplier]')
  assert.throws(() => buildRequestDetails(form, [0]), /proveedor/)
})
