import { useEffect, useId, useState } from 'react'
import { formatCreatedAt, formatInvoiceDate } from './lib/requestDates'
import { isRequestDetail, type Relation, type RequestDetail } from './lib/requestDetails'
import { supabase } from './lib/supabase'
import './RequestPages.css'

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; createdAt: string; details: RequestDetail[] }

function relationName(relation: Relation, id: string | number) {
  return relation?.nombre ?? `No disponible (ID ${id})`
}

function RequestDetailPage({
  requestId,
  onBack,
}: {
  requestId: string | number
  onBack: () => void
}) {
  const fileInputId = useId()
  const [fileName, setFileName] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<DetailState>({ status: 'loading' })

  useEffect(() => {
    let active = true

    async function loadAllDetails() {
      const details: RequestDetail[] = []
      const pageSize = 500
      while (active) {
        const { data, error, count } = await supabase.from('detalle_solicitud').select(`
          id, no_factura, fecha_factura, proveedor, concepto, referencia_bancaria,
          total, observaciones, cambio_moneda,
          proveedor_info:proveedor!detalle_solicitud_proveedor_fkey(nombre),
          concepto_info:concepto_solicitud!detalle_solicitud_concepto_fkey(nombre),
          cuenta_info:cuenta_bancaria!detalle_solicitud_referencia_bancaria_fkey(
            banco_info:banco!cuenta_bancaria_banco_fkey(nombre)
          ),
          moneda_info:cambio_moneda(nombre)
        `, { count: 'exact' })
          .eq('solicitud_pago', requestId)
          .order('id')
          .range(details.length, details.length + pageSize - 1)

        if (error) throw new Error(error.message)
        if (count === null || !data) throw new Error('No se pudo determinar el número de detalles.')
        if (!active) return []
        const parsed = data.map((item: unknown) => {
          if (!isRequestDetail(item)) {
            throw new Error('Los detalles recibidos no tienen el formato esperado.')
          }
          return item
        })
        if (parsed.length === 0 && details.length < count) {
          throw new Error('No se pudieron cargar todos los detalles.')
        }
        details.push(...parsed)
        if (details.length >= count) break
      }
      return details
    }

    async function loadDetail() {
      try {
        const [requestResult, details] = await Promise.all([
          supabase.from('solicitud_pago').select('id, created_at').eq('id', requestId).maybeSingle(),
          loadAllDetails(),
        ])

        if (requestResult.error) throw new Error(requestResult.error.message)
        if (!requestResult.data) {
          throw new Error('La solicitud no existe o no tienes permiso para verla.')
        }
        if (typeof requestResult.data.created_at !== 'string') {
          throw new Error('La fecha de la solicitud no tiene el formato esperado.')
        }
        if (active) {
          setState({
            status: 'ready',
            createdAt: requestResult.data.created_at,
            details,
          })
        }
      } catch (error) {
        if (active) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Error desconocido.',
          })
        }
      }
    }

    void loadDetail()
    return () => { active = false }
  }, [requestId, attempt])

  return (
    <section className="requests-page" aria-labelledby="request-detail-title">
      <button className="request-back" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> Volver a solicitudes
      </button>
      <div className="requests-heading detail-heading">
        <div>
          <p className="eyebrow">Solicitud de pago</p>
          <h1 id="request-detail-title">Solicitud #{requestId}</h1>
          {state.status === 'ready' && <p>Creada el {formatCreatedAt(state.createdAt)}</p>}
        </div>
        <span className="read-only-badge">Solo lectura</span>
      </div>

      {state.status === 'loading' && <p className="requests-feedback" role="status">Cargando detalle...</p>}
      {state.status === 'error' && (
        <div className="requests-card requests-feedback">
          <p className="form-error" role="alert">No se pudo cargar la solicitud: {state.message}</p>
          <button className="secondary-button retry-button" type="button" onClick={() => {
            setState({ status: 'loading' })
            setAttempt((current) => current + 1)
          }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <>
          <div className="details-heading">
            <h2>Detalles de la solicitud</h2>
            <span>{state.details.length} {state.details.length === 1 ? 'detalle' : 'detalles'}</span>
          </div>
          {state.details.length === 0 && (
            <p className="requests-card requests-feedback">No hay detalles visibles. Revisa los permisos si esperabas encontrarlos.</p>
          )}
          <div className="read-details-list">
            {state.details.map((detail, index) => (
              <article className="read-detail-card" key={detail.id}>
                <div className="read-detail-heading">
                  <div>
                    <span className="detail-number">Detalle {index + 1}</span>
                    <h3>Factura {detail.no_factura}</h3>
                  </div>
                </div>
                <dl className="read-detail-grid">
                  <div><dt>Fecha de factura</dt><dd>{formatInvoiceDate(detail.fecha_factura)}</dd></div>
                  <div><dt>Proveedor</dt><dd>{relationName(detail.proveedor_info, detail.proveedor)}</dd></div>
                  <div><dt>Concepto</dt><dd>{relationName(detail.concepto_info, detail.concepto)}</dd></div>
                  <div><dt>Referencia bancaria</dt><dd>{detail.cuenta_info?.banco_info?.nombre ?? `Cuenta no disponible (ID ${detail.referencia_bancaria})`}</dd></div>
                  <div><dt>Cambio de moneda</dt><dd>{relationName(detail.moneda_info, detail.cambio_moneda)}</dd></div>
                  <div><dt>Total</dt><dd>{new Intl.NumberFormat('es-MX', { maximumSignificantDigits: 21 }).format(detail.total)}</dd></div>
                  <div className="read-detail-wide"><dt>Observaciones</dt><dd>{detail.observaciones || 'Sin observaciones'}</dd></div>
                </dl>
              </article>
            ))}
          </div>

          <section className="document-section" aria-labelledby="document-title">
            <div className="document-heading">
              <div>
                <h2 id="document-title">Documento de soporte</h2>
                <p>Selecciona el documento que acompañará esta solicitud.</p>
              </div>
            </div>
            <label className="document-dropzone" htmlFor={fileInputId}>
              <input id={fileInputId} type="file" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? '')} />
              <span className="document-icon" aria-hidden="true">↑</span>
              <strong>{fileName || 'Selecciona un documento'}</strong>
              <span>{fileName ? 'Haz clic para seleccionar otro archivo' : 'Haz clic aquí para elegir un archivo'}</span>
            </label>
            <p className="document-note">La carga y el almacenamiento del documento aún no están disponibles.</p>
          </section>
        </>
      )}
    </section>
  )
}

export default RequestDetailPage
