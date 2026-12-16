import { useEffect, useState } from 'react'
import { formatCreatedAt } from './lib/requestDates'
import { supabase } from './lib/supabase'
import './RequestPages.css'

type RequestSummary = { id: string | number; created_at: string }
type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; requests: RequestSummary[]; count: number }

const pageSize = 20

function isRequestSummary(value: unknown): value is RequestSummary {
  if (typeof value !== 'object' || value === null) return false
  if (!('id' in value) || !('created_at' in value)) return false
  return (
    (typeof value.id === 'number' || typeof value.id === 'string') &&
    typeof value.created_at === 'string'
  )
}

function RequestListPage({
  onOpen,
  onCreate,
}: {
  onOpen: (id: string | number) => void
  onCreate: () => void
}) {
  const [page, setPage] = useState(0)
  const [offsets, setOffsets] = useState([0])
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const offset = offsets[page]

  useEffect(() => {
    let active = true

    async function loadRequests() {
      try {
        const { data, error, count } = await supabase
          .from('solicitud_pago')
          .select('id, created_at', { count: 'exact' })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1)

        if (error) throw new Error(error.message)
        if (count === null || !data || !data.every(isRequestSummary)) {
          throw new Error('La respuesta de solicitudes no tiene el formato esperado.')
        }
        if (data.length === 0 && offset < count) {
          throw new Error('No se pudieron cargar las solicitudes de esta página.')
        }
        if (active) setState({ status: 'ready', requests: data, count })
      } catch (error) {
        if (active) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Error desconocido.',
          })
        }
      }
    }

    void loadRequests()
    return () => { active = false }
  }, [offset, attempt])

  function changePage(nextPage: number) {
    if (nextPage > page && state.status === 'ready') {
      setOffsets((current) => [...current.slice(0, page + 1), offset + state.requests.length])
    }
    setState({ status: 'loading' })
    setPage(nextPage)
  }

  return (
    <section className="requests-page" aria-labelledby="requests-title">
      <div className="requests-heading">
        <div>
          <p className="eyebrow">Gestión de pagos</p>
          <h1 id="requests-title">Solicitudes</h1>
          <p>Consulta y da seguimiento a tus solicitudes de pago.</p>
        </div>
        <button className="primary-button requests-create" type="button" onClick={onCreate}>
          <span aria-hidden="true">+</span> Nueva solicitud
        </button>
      </div>

      <div className="requests-card">
        <div className="requests-card-heading">
          <div>
            <h2>Solicitudes registradas</h2>
            <p>Selecciona una solicitud para ver sus detalles.</p>
          </div>
          {state.status === 'ready' && (
            <span className="requests-count">{state.count} visibles</span>
          )}
        </div>
        {state.status === 'loading' && (
          <p className="requests-feedback" role="status">Cargando solicitudes...</p>
        )}
        {state.status === 'error' && (
          <div className="requests-feedback">
            <p className="form-error" role="alert">No se pudieron cargar las solicitudes: {state.message}</p>
            <button className="secondary-button retry-button" type="button" onClick={() => {
              setState({ status: 'loading' })
              setAttempt((current) => current + 1)
            }}>Reintentar</button>
          </div>
        )}
        {state.status === 'ready' && state.count === 0 && (
          <div className="requests-empty">
            <span className="requests-empty-icon" aria-hidden="true">✦</span>
            <h3>Aún no hay solicitudes visibles</h3>
            <p>Las solicitudes que tengas permiso para consultar aparecerán aquí.</p>
            <button className="secondary-button" type="button" onClick={onCreate}>Crear solicitud</button>
          </div>
        )}
        {state.status === 'ready' && state.count > 0 && (
          <>
            <div className="request-list">
              {state.requests.length === 0 && (
                <p className="requests-feedback">No hay solicitudes en esta página.</p>
              )}
              {state.requests.map((request) => (
                <button className="request-row" key={request.id} type="button" onClick={() => onOpen(request.id)}>
                  <span className="request-row-icon" aria-hidden="true">#</span>
                  <span className="request-row-content">
                    <strong>Solicitud #{request.id}</strong>
                    <span>Creada el {formatCreatedAt(request.created_at)}</span>
                  </span>
                  <span className="request-row-action">Ver detalle <span aria-hidden="true">→</span></span>
                </button>
              ))}
            </div>
            <div className="requests-pagination">
              <span>Página {page + 1}</span>
              <div>
                <button className="secondary-button" type="button" disabled={page === 0} onClick={() => changePage(page - 1)}>Anterior</button>
                <button className="secondary-button" type="button" disabled={offset + state.requests.length >= state.count} onClick={() => changePage(page + 1)}>Siguiente</button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export default RequestListPage
