import { useEffect, useState } from 'react'
import { dashboardCostBar, dashboardPieSegments, formatDashboardMoney, formatDashboardMonth, isDashboardData, type DashboardData, type DashboardDepartment } from './lib/dashboard'
import { supabase } from './lib/supabase'
import './DashboardPage.css'

type DashboardState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: DashboardData }

function DashboardPage({ onOpenRequests }: { onOpenRequests: () => void }) {
  const [state, setState] = useState<DashboardState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      try {
        const { data, error } = await supabase.rpc('dashboard_solicitudes')
        if (error) throw new Error(error.message)
        if (!isDashboardData(data)) throw new Error('Los datos del dashboard no tienen el formato esperado.')
        if (active) setState({ status: 'ready', data })
      } catch (error) {
        if (active) setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Error desconocido.',
        })
      }
    }
    void loadDashboard()
    return () => { active = false }
  }, [attempt])

  return (
    <section className="dashboard" aria-labelledby="dashboard-title">
      <header className="dashboard-heading">
        <div>
          <p className="eyebrow">Resumen general</p>
          <h1 id="dashboard-title">Dashboard de solicitudes</h1>
          <p>Un vistazo al movimiento de solicitudes de toda la empresa.</p>
        </div>
        <button className="secondary-button" type="button" onClick={onOpenRequests}>Ver solicitudes <span aria-hidden="true">→</span></button>
      </header>

      {state.status === 'loading' && <p className="dashboard-feedback" role="status">Cargando indicadores...</p>}
      {state.status === 'error' && (
        <div className="dashboard-card dashboard-feedback">
          <p className="form-error" role="alert">No se pudo cargar el dashboard: {state.message}</p>
          <button className="secondary-button" type="button" onClick={() => {
            setState({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && <DashboardContent data={state.data} />}
    </section>
  )
}

function DashboardContent({ data }: { data: DashboardData }) {
  const hasWarnings = data.monedas_desconocidas > 0 || data.importes_invalidos > 0 || data.autorizadas_sin_detalles > 0

  return (
    <>
      <p className="dashboard-scope">Histórico completo · Indicadores globales · Estatus 2: autorizadas</p>
      <div className="dashboard-stats">
        <Stat label="Solicitudes totales" value={data.total.toLocaleString('es-MX')} icon="#" color="purple" />
        <Stat label="Solicitudes autorizadas" value={data.autorizadas.toLocaleString('es-MX')} icon="✓" color="green" />
        <Stat label="Monto autorizado MXN" value={formatDashboardMoney(data.mxn, 'MXN')} icon="$" color="blue" />
        <Stat label="Monto autorizado USD" value={formatDashboardMoney(data.usd, 'USD')} icon="$" color="amber" />
      </div>

      {hasWarnings && (
        <div className="dashboard-warning" role="status">
          <strong>Hay información que requiere revisión.</strong>
          {data.monedas_desconocidas > 0 && <p>{data.monedas_desconocidas} detalles autorizados tienen una moneda distinta de MXN (1) o USD (2); no se incluyen en los montos.</p>}
          {data.importes_invalidos > 0 && <p>{data.importes_invalidos} detalles autorizados no tienen un importe válido; no se incluyen en los montos.</p>}
          {data.autorizadas_sin_detalles > 0 && <p>{data.autorizadas_sin_detalles} solicitudes autorizadas no tienen detalles registrados.</p>}
        </div>
      )}

      <div className="dashboard-grid">
        <section className="dashboard-card" aria-labelledby="dashboard-month-title">
          <CardHeading eyebrow="Actividad" title="Solicitudes por mes" description="Todas las solicitudes, según su fecha de creación (UTC)." id="dashboard-month-title" />
          {data.meses.length === 0 ? <Empty /> : <MonthlyChart months={data.meses} />}
        </section>
        <section className="dashboard-card" aria-labelledby="dashboard-department-title">
          <CardHeading eyebrow="Distribución" title="Solicitudes por departamento" description="Todas las solicitudes por departamento actual del solicitante." id="dashboard-department-title" />
          {data.departamentos.length === 0 ? <Empty /> : <DepartmentPie departments={data.departamentos} />}
        </section>
      </div>

      <section className="dashboard-card dashboard-costs" aria-labelledby="dashboard-cost-title">
        <CardHeading eyebrow="Importes autorizados" title="Costo por departamento" description="Suma de los detalles de solicitudes autorizadas, sin convertir monedas." id="dashboard-cost-title" />
        {data.departamentos.length === 0 ? <Empty /> : (
          <div className="dashboard-currency-grid">
            {(['MXN', 'USD'] as const).map((currency) => (
              <CostChart key={currency} currency={currency} departments={data.departamentos} />
            ))}
          </div>
        )}
        <p className="dashboard-note">Los importes negativos se muestran a la izquierda del cero. Cada moneda usa su propia escala. El departamento corresponde a la asignación más reciente, no a una asignación histórica.</p>
      </section>
    </>
  )
}

function Stat({ label, value, icon, color }: { label: string; value: string; icon: string; color: string }) {
  return <div className="dashboard-stat dashboard-card"><span className={`dashboard-stat-icon ${color}`} aria-hidden="true">{icon}</span><span>{label}</span><strong>{value}</strong></div>
}

function CardHeading({ eyebrow, title, description, id }: { eyebrow: string; title: string; description: string; id: string }) {
  return <div className="dashboard-card-heading"><span>{eyebrow}</span><h2 id={id}>{title}</h2><p>{description}</p></div>
}

function MonthlyChart({ months }: { months: DashboardData['meses'] }) {
  const max = months.reduce((highest, month) => Math.max(highest, month.cantidad), 0)
  return (
    <div className="dashboard-month-scroll" role="region" aria-label="Solicitudes mensuales, desplazar para ver todos los meses" tabIndex={0}>
      <div className="dashboard-month-columns" style={{ minWidth: `${months.length * 64}px` }}>
        {months.map((month) => (
          <div className="dashboard-month-column" key={month.mes}>
            <div className="dashboard-month-plot">
              <strong>{month.cantidad.toLocaleString('es-MX')}</strong>
              <div className="dashboard-month-bar" aria-hidden="true" style={{ height: `${max ? month.cantidad / max * 170 : 0}px` }} />
            </div>
            <span>{formatDashboardMonth(month.mes)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function DepartmentPie({ departments }: { departments: DashboardDepartment[] }) {
  const segments = dashboardPieSegments(departments)
  if (segments.length === 0) return <p className="dashboard-empty">No hay solicitudes para distribuir.</p>
  const gradient = segments.map((segment) => `${segment.color} ${segment.start * 100}% ${segment.end * 100}%`).join(', ')
  const background = segments.length === 1 ? segments[0].color : `conic-gradient(${gradient})`
  return (
    <div className="dashboard-pie-layout">
      <div className="dashboard-pie" aria-hidden="true" style={{ background }} />
      <ul className="dashboard-pie-legend" aria-label="Distribución de solicitudes por departamento">
        {segments.map(({ department, color, fraction }) => (
          <li key={department.id ?? 'none'}>
            <span className="dashboard-legend-dot" style={{ backgroundColor: color }} aria-hidden="true" />
            <span className="dashboard-legend-name">{department.nombre ?? 'Sin departamento'}</span>
            <strong>{department.cantidad.toLocaleString('es-MX')} <span>({new Intl.NumberFormat('es-MX', { style: 'percent', maximumFractionDigits: 1 }).format(fraction)})</span></strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function CostChart({ currency, departments }: { currency: 'MXN' | 'USD'; departments: DashboardDepartment[] }) {
  const amounts = departments.map((department) => currency === 'MXN' ? department.mxn : department.usd)
  const max = amounts.reduce((highest, amount) => Math.max(highest, Math.abs(amount)), 0)
  const hasNegative = amounts.some((amount) => amount < 0)
  return (
    <div>
      <h3>{currency}</h3>
      <div className="dashboard-cost-chart">
        {departments.map((department, index) => {
          const amount = amounts[index]
          const { left, width } = dashboardCostBar(amount, max, hasNegative)
          return (
            <div className="dashboard-cost-row" key={department.id ?? 'none'}>
              <div className="dashboard-cost-label">
                <span>{department.nombre ?? 'Sin departamento'}</span>
                <strong>{formatDashboardMoney(amount, currency)}</strong>
              </div>
              <div className={`dashboard-cost-plot${hasNegative ? ' has-negative' : ''}`} aria-hidden="true">
                <div className={`dashboard-cost-bar ${amount < 0 ? 'negative' : currency.toLowerCase()}`} style={{ left: `${left}%`, width: `${width}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Empty() {
  return <p className="dashboard-empty">Aún no hay solicitudes registradas.</p>
}

export default DashboardPage
