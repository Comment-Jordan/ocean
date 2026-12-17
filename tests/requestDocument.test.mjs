import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let server
let validateDocument
let uploadRequestDocument
let maxDocumentSize

before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  ;({ validateDocument, uploadRequestDocument, maxDocumentSize } = await server.ssrLoadModule(resolve('src', 'lib', 'requestDocument.ts')))
})

after(async () => {
  await server?.close()
})

function fakeClient({ allowed = true, uploads = [], registrations = [] } = {}) {
  const calls = []
  return {
    calls,
    auth: {
      async getUser() {
        calls.push('user')
        return { data: { user: { id: '00000000-0000-4000-8000-000000000001' } }, error: null }
      },
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, 'solicitudes')
        return {
          async upload(path, file, options) {
            calls.push(['upload', path, file.name, options])
            return uploads.shift() ?? { error: null }
          },
        }
      },
    },
    async rpc(name, args) {
      calls.push([name, args])
      if (name === 'documento_solicitud_puede_subir') return { data: allowed, error: null }
      assert.equal(name, 'registrar_documento_solicitud')
      return registrations.shift() ?? {
        data: {
          ruta: args.p_ruta,
          nombre: args.p_nombre,
          tipo_mime: 'application/pdf',
          tamano_bytes: args.p_tamano,
        },
        error: null,
      }
    },
  }
}

test('validates document types, MIME and size limits', () => {
  assert.equal(validateDocument({ name: 'factura.PDF', type: 'application/pdf', size: maxDocumentSize }).mime, 'application/pdf')
  assert.equal(validateDocument({ name: 'foto.jpeg', type: '', size: 1 }).mime, 'image/jpeg')
  assert.throws(() => validateDocument({ name: 'archivo.pdf', type: 'image/png', size: 1 }), /tipo/)
  assert.throws(() => validateDocument({ name: 'factura.pdf', type: 'application/pdf', size: maxDocumentSize + 1 }), /20 MB/)
  assert.throws(() => validateDocument({ name: 'factura.pdf', type: 'application/pdf', size: 0 }), /contenido/)
  assert.throws(() => validateDocument({ name: 'archivo.exe', type: '', size: 1 }), /PDF/)
  assert.throws(() => validateDocument({ name: 'pdf', type: '', size: 1 }), /PDF/)
})

test('uploads once before registering and returns the registered document', async () => {
  const client = fakeClient()
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  let pending = null
  const result = await uploadRequestDocument(client, 42, file, pending, (value) => { pending = value })

  assert.equal(result.nombre, 'factura.pdf')
  assert.equal(pending.uploaded, true)
  assert.deepEqual(client.calls.map((call) => Array.isArray(call) ? call[0] : call), [
    'user', 'documento_solicitud_puede_subir', 'upload', 'registrar_documento_solicitud',
  ])
  assert.equal(client.calls[2][3].upsert, false)
  assert.equal(client.calls[3][1].p_ruta, pending.path)
})

test('does not upload or register when authorization or bucket configuration fails', async () => {
  const client = fakeClient({ allowed: false })
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  await assert.rejects(uploadRequestDocument(client, 42, file, null, () => {}), /No se puede subir/)
  assert.deepEqual(client.calls.map((call) => Array.isArray(call) ? call[0] : call), [
    'user', 'documento_solicitud_puede_subir',
  ])
})

test('retries an uncertain upload with the same path and registers it only after confirmation', async () => {
  const client = fakeClient({
    uploads: [
      { error: { message: 'Conexión interrumpida', status: 0 } },
      { error: { message: 'Ya existe', status: 400, statusCode: '409' } },
    ],
  })
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  let pending = null
  await assert.rejects(uploadRequestDocument(client, 42, file, null, (value) => { pending = value }), /podría haber llegado/)
  assert.equal(pending.attempted, true)
  assert.equal(pending.uploaded, false)
  assert.equal(client.calls.some((call) => Array.isArray(call) && call[0] === 'registrar_documento_solicitud'), false)

  const originalPath = pending.path
  const result = await uploadRequestDocument(client, 42, file, pending, (value) => { pending = value })
  assert.equal(result.ruta, originalPath)
  assert.equal(client.calls.filter((call) => Array.isArray(call) && call[0] === 'upload').length, 2)
})

test('retries a failed registration without uploading the file again', async () => {
  const client = fakeClient({ registrations: [{ error: { message: 'Conexión interrumpida' } }] })
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  let pending = null
  await assert.rejects(uploadRequestDocument(client, 42, file, null, (value) => { pending = value }), /Reintenta/)
  assert.equal(pending.uploaded, true)
  const result = await uploadRequestDocument(client, 42, file, pending, (value) => { pending = value })
  assert.equal(result.ruta, pending.path)
  assert.equal(client.calls.filter((call) => Array.isArray(call) && call[0] === 'upload').length, 1)
})

test('does not register an unexpected duplicate on the first upload', async () => {
  const client = fakeClient({ uploads: [{ error: { message: 'Ya existe', statusCode: '409' } }] })
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  await assert.rejects(uploadRequestDocument(client, 42, file, null, () => {}), /No se pudo confirmar/)
  assert.equal(client.calls.some((call) => Array.isArray(call) && call[0] === 'registrar_documento_solicitud'), false)
})

test('does not report success when the registered file metadata differs', async () => {
  const client = fakeClient({
    registrations: [{
      data: { ruta: 'distinta', nombre: 'factura.pdf', tipo_mime: 'application/pdf', tamano_bytes: 9 },
      error: null,
    }],
  })
  const file = new File(['contenido'], 'factura.pdf', { type: 'application/pdf' })
  await assert.rejects(uploadRequestDocument(client, 42, file, null, () => {}), /No se pudo confirmar el registro/)
})
