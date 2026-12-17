export type DashboardDepartment = {
  id: number | null
  nombre: string | null
  cantidad: number
  mxn: number
  usd: number
}

export type DashboardData = {
  total: number
  autorizadas: number
  mxn: number
  usd: number
  monedas_desconocidas: number
  importes_invalidos: number
  autorizadas_sin_detalles: number
  departamentos: DashboardDepartment[]
  meses: { mes: string; cantidad: number }[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function isDashboardData(value: unknown): value is DashboardData {
  if (!isRecord(value)) return false
  return isCount(value.total) && isCount(value.autorizadas) &&
    isAmount(value.mxn) && isAmount(value.usd) &&
    isCount(value.monedas_desconocidas) && isCount(value.importes_invalidos) &&
    isCount(value.autorizadas_sin_detalles) &&
    Array.isArray(value.departamentos) && value.departamentos.every((department: unknown) =>
      isRecord(department) &&
      (department.id === null || isCount(department.id)) &&
      (department.nombre === null || typeof department.nombre === 'string') &&
      isCount(department.cantidad) && isAmount(department.mxn) && isAmount(department.usd),
    ) &&
    Array.isArray(value.meses) && value.meses.every((month: unknown) =>
      isRecord(month) && typeof month.mes === 'string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(month.mes) && isCount(month.cantidad),
    )
}

export function formatDashboardMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('es-MX', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

export function formatDashboardMoney(amount: number, currency: 'MXN' | 'USD') {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount)
}

const chartColors = ['#6558df', '#3c9fbe', '#f0a94f', '#df718e', '#53b982', '#8e70c8', '#e27c51', '#6888c9']

export function dashboardPieSegments(departments: DashboardDepartment[]) {
  const total = departments.reduce((sum, department) => sum + department.cantidad, 0)
  if (total === 0) return []

  let start = 0
  return departments.map((department, index) => {
    const fraction = department.cantidad / total
    const end = start + fraction
    const color = chartColors[index] ?? `hsl(${Math.round(index * 137.508 % 360)} 55% 48%)`
    const segment = { department, fraction, start, end, color }
    start = end
    return segment
  })
}

export function dashboardCostBar(amount: number, max: number, hasNegative: boolean) {
  const width = max ? Math.abs(amount) / max * (hasNegative ? 50 : 100) : 0
  const left = hasNegative ? (amount < 0 ? 50 - width : 50) : 0
  return { left, width }
}
