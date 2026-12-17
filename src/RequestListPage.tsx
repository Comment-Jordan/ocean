import { useEffect, useState } from 'react'
import { formatCreatedAt } from './lib/requestDates'
import { supabase } from './lib/supabase'
import './RequestPages.css'

type RequestSummary = {
  id: string | number
  created_at: string
  estatus_solicitud: string | null
  correo: string | null
  departamento: string | null
  estatus: string | null
}
type RequestRecord = Pick<RequestSummary, 'id' | 'created_at' | 'estatus_solicitud'>
type RequestMetadata = Pick<RequestSummary, 'id' | 'correo' | 'departamento' | 'estatus'>
type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; requests: RequestSummary[]; count: number }

const pageSize = 20

function isRequestRecord(value: unknown): value is RequestRecord {
  if (typeof value !== 'object' || value === null) return false
  if (!('id' in value) || !('created_at' in value) || !('estatus_solicitud' in value)) return false
  return (
    (typeof value.id === 'number' || typeof value.id === 'string') &&
    typeof value.created_at === 'string' &&
    (value.estatus_solicitud === null || typeof value.estatus_solicitud === 'string')
  )
}

function isRequestMetadata(value: unknown): value is RequestMetadata {
  if (typeof value !== 'object' || value === null) return false
  if (!('id' in value) || !('correo' in value) || !('departamento' in value) || !('estatus' in value)) return false
  return (typeof value.id === 'string' || typeof value.id === 'number') &&
    (value.correo === null || typeof value.correo === 'string') &&
    (value.departamento === null || typeof value.departamento === 'string') &&
    (value.estatus === null || typeof value.estatus === 'string')
}

function RequestListPage({
  onOpen,
  onCreate,
  refreshVersion,
}: {
  onOpen: (id: string | number) => void
  onCreate: () => void
  refreshVersion: number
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
          .select('id, created_at, estatus_solicitud', { count: 'exact' })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1)

        if (error) throw new Error(error.message)
        if (count === null || !data || !data.every(isRequestRecord)) {
          throw new Error('La respuesta de solicitudes no tiene el formato esperado.')
        }
        if (data.length === 0 && offset < count) {
          throw new Error('No se pudieron cargar las solicitudes de esta página.')
        }
        let requests: RequestSummary[] = []
        if (data.length > 0) {
          const result = await supabase.rpc('datos_lista_solicitudes', { p_ids: data.map((request) => request.id) })
          if (result.error) throw new Error(result.error.message)
          if (!result.data || !Array.isArray(result.data) || !result.data.every(isRequestMetadata)) {
            throw new Error('Los datos adicionales de las solicitudes no tienen el formato esperado.')
          }
          const metadata = new Map(result.data.map((item) => [String(item.id), item]))
          requests = data.map((request) => {
            const item = metadata.get(String(request.id))
            if (!item) throw new Error('Una solicitud dejó de estar disponible. Vuelve a cargar la lista.')
            return { ...request, correo: item.correo, departamento: item.departamento, estatus: item.estatus }
          })
        }
        if (active) setState({ status: 'ready', requests, count })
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
  }, [offset, attempt, refreshVersion])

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
                    <span className="request-row-metadata">
                      <span><b>Solicitante:</b> {request.correo ?? 'No disponible'}</span>
                      <span><b>Departamento:</b> {request.departamento ?? 'No disponible'}</span>
                      <span><b>Estatus:</b> {request.estatus ?? (request.estatus_solicitud === null ? 'Sin asignar' : `No disponible (ID ${request.estatus_solicitud})`)}</span>
                    </span>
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
