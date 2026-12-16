import { useEffect, useRef, useState, type FormEvent } from 'react'
import InvoiceDetail, {
  type Catalog,
  type CatalogOption,
  type CatalogState,
} from './components/InvoiceDetail'
import { buildRequestDetails } from './lib/solicitud'
import { supabase } from './lib/supabase'
import './FormPage.css'

const initialCatalogs: Record<Catalog, CatalogState> = {
  proveedor: { status: 'loading', options: [] },
  concepto_solicitud: { status: 'loading', options: [] },
  banco: { status: 'loading', options: [] },
  cambio_moneda: { status: 'loading', options: [] },
}

function isCatalogOption(value: unknown): value is CatalogOption {
  if (typeof value !== 'object' || value === null) return false
  if (!('id' in value) || !('nombre' in value)) return false
  return (
    (typeof value.id === 'string' || typeof value.id === 'number') &&
    typeof value.nombre === 'string'
  )
}

function FormPage({ onCreated }: { onCreated: (id: string | number) => void }) {
  const [catalogs, setCatalogs] = useState(initialCatalogs)
  const [details, setDetails] = useState([0])
  const nextDetailId = useRef(1)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const savingRef = useRef(false)
  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadCatalog(table: Catalog) {
      try {
        const options: CatalogOption[] = []
        const pageSize = 500

        while (active) {
          const { data, error, count } = await supabase
            .from(table)
            .select('id, nombre', { count: 'exact' })
            .order('nombre')
            .order('id')
            .range(options.length, options.length + pageSize - 1)

          if (error) throw new Error(error.message)
          if (!data || !data.every(isCatalogOption)) {
            throw new Error('Los datos recibidos no contienen un id y nombre válidos.')
          }
          if (count === null) {
            throw new Error('No se pudo determinar el número de opciones.')
          }
          if (!active) return
          if (data.length === 0 && options.length < count) {
            throw new Error('No se pudieron cargar todas las opciones.')
          }
          options.push(...data)
          if (options.length >= count) break
        }

        if (active) {
          setCatalogs((current) => ({
            ...current,
            [table]: { status: 'ready', options },
          }))
        }
      } catch (error) {
        if (active) {
          setCatalogs((current) => ({
            ...current,
            [table]: {
              status: 'error',
              options: [],
              error: error instanceof Error ? error.message : 'Error desconocido.',
            },
          }))
        }
      }
    }

    void loadCatalog('proveedor')
    void loadCatalog('concepto_solicitud')
    void loadCatalog('banco')
    void loadCatalog('cambio_moneda')

    return () => {
      active = false
    }
  }, [])

  function addDetail() {
    const id = nextDetailId.current++
    setDetails((current) => [...current, id])
  }

  function removeDetail(id: number) {
    setDetails((current) => current.filter((detailId) => detailId !== id))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingRef.current) return
    setSaveError('')

    if (details.length === 0) {
      setSaveError('Agrega al menos un detalle antes de guardar.')
      return
    }

    if (Object.values(catalogs).some((catalog) => catalog.status !== 'ready' || catalog.options.length === 0)) {
      setSaveError('Todos los catálogos deben estar disponibles antes de guardar.')
      return
    }

    const formData = new FormData(event.currentTarget)

    try {
      const payload = buildRequestDetails(formData, details)

      savingRef.current = true
      setSaving(true)
      const { data, error, status } = await supabase.rpc('crear_solicitud_pago', {
        p_detalles: payload,
      })

      if (error) {
        const warning = status === 0 || status >= 500
          ? ' No se pudo confirmar el resultado; verifica si se guardó antes de reintentar.'
          : ''
        throw new Error(`${error.message}${warning}`)
      }
      if (typeof data !== 'number' && typeof data !== 'string') {
        throw new Error('La solicitud se envió, pero no se recibió su identificador. Verifica antes de intentar nuevamente.')
      }

      if (mountedRef.current) onCreated(data)
    } catch (error) {
      if (mountedRef.current) {
        setSaveError(error instanceof Error ? error.message : 'No se pudo guardar la solicitud.')
      }
    } finally {
      savingRef.current = false
      if (mountedRef.current) setSaving(false)
    }
  }

  return (
    <section className="welcome-panel form-panel" aria-labelledby="form-title">
      <p className="eyebrow">Solicitud</p>
      <h1 id="form-title">Detalles de la solicitud</h1>
      <p className="panel-description">
        Agrega una factura por cada detalle de la solicitud.
      </p>
      <form className="invoice-form" onSubmit={handleSubmit}>
        <fieldset className="details-group" disabled={saving}>
          {details.map((id, index) => (
            <InvoiceDetail
              key={id}
              detailId={id}
              number={index + 1}
              catalogs={catalogs}
              onRemove={() => removeDetail(id)}
            />
          ))}
          {details.length === 0 && (
            <p className="invoice-notice">No hay detalles agregados.</p>
          )}
          <button className="secondary-button add-detail" type="button" onClick={addDetail}>
            Agregar detalle
          </button>
        </fieldset>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <button className="primary-button" type="submit" disabled={saving}>
          {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </form>
    </section>
  )
}

export default FormPage
