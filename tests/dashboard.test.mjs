import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let server
let isDashboardData
let formatDashboardMoney
let dashboardPieSegments
let dashboardCostBar

before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  ;({ isDashboardData, formatDashboardMoney, dashboardPieSegments, dashboardCostBar } = await server.ssrLoadModule(resolve('src', 'lib', 'dashboard.ts')))
})

test('builds proportional pie segments, including a single department and empty totals', () => {
  const department = { id: 1, nombre: 'Ventas', cantidad: 3, mxn: 0, usd: 0 }
  assert.deepEqual(dashboardPieSegments([]), [])
  assert.deepEqual(dashboardPieSegments([{ ...department, cantidad: 0 }]), [])
  const single = dashboardPieSegments([department])
  assert.equal(single[0].start, 0)
  assert.equal(single[0].end, 1)
  const segments = dashboardPieSegments([department, { ...department, id: 2, cantidad: 1 }])
  assert.equal(segments[0].fraction, 0.75)
  assert.equal(segments[1].start, 0.75)
  assert.equal(segments[1].end, 1)
  assert.notEqual(segments[0].color, segments[1].color)
})

test('places negative and positive cost bars on the correct side of zero', () => {
  assert.deepEqual(dashboardCostBar(-10, 20, true), { left: 25, width: 25 })
  assert.deepEqual(dashboardCostBar(20, 20, true), { left: 50, width: 50 })
  assert.deepEqual(dashboardCostBar(10, 20, false), { left: 0, width: 50 })
  assert.deepEqual(dashboardCostBar(0, 0, false), { left: 0, width: 0 })
})

after(async () => {
  await server?.close()
})

test('accepts empty and populated dashboard data, rejecting invalid values', () => {
  const data = {
    total: 1, autorizadas: 1, mxn: 10, usd: -3,
    monedas_desconocidas: 0, importes_invalidos: 0, autorizadas_sin_detalles: 0,
    departamentos: [{ id: null, nombre: null, cantidad: 1, mxn: 10, usd: -3 }],
    meses: [{ mes: '2026-12', cantidad: 1 }],
  }
  assert.equal(isDashboardData(data), true)
  assert.equal(isDashboardData({ ...data, total: NaN }), false)
  assert.equal(isDashboardData({ ...data, meses: [{ mes: '2026-13', cantidad: 1 }] }), false)
  assert.equal(isDashboardData({ ...data, departamentos: [{ ...data.departamentos[0], usd: null }] }), false)
  assert.match(formatDashboardMoney(-3, 'USD'), /-.*USD/)
})
