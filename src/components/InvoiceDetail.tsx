import { useId } from 'react'
import './InvoiceDetail.css'

export type Catalog = 'proveedor' | 'concepto_solicitud' | 'banco' | 'cambio_moneda'
export type CatalogOption = { id: string | number; nombre: string }
export type CatalogState = {
  status: 'loading' | 'ready' | 'error'
  options: CatalogOption[]
  error?: string
}

type InvoiceDetailProps = {
  detailId: number
  number: number
  catalogs: Record<Catalog, CatalogState>
  onRemove: () => void
}

function InvoiceDetail({ detailId, number, catalogs, onRemove }: InvoiceDetailProps) {
  const id = useId()
  const fieldName = (field: string) => `details[${detailId}][${field}]`

  return (
    <fieldset className="invoice-detail">
      <legend>Detalle {number}</legend>
      <div className="detail-fields">
        <div className="invoice-field">
          <label htmlFor={`${id}-invoice-number`}>Número de factura</label>
          <input id={`${id}-invoice-number`} name={fieldName('invoiceNumber')} type="text" required />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-invoice-date`}>Fecha de factura</label>
          <input id={`${id}-invoice-date`} name={fieldName('invoiceDate')} type="date" required />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-supplier`}>Proveedor</label>
          <CatalogSelect id={`${id}-supplier`} name={fieldName('supplier')} catalog={catalogs.proveedor} />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-concept`}>Concepto</label>
          <CatalogSelect id={`${id}-concept`} name={fieldName('concept')} catalog={catalogs.concepto_solicitud} />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-bank-reference`}>Referencia bancaria</label>
          <CatalogSelect id={`${id}-bank-reference`} name={fieldName('bankReference')} catalog={catalogs.banco} />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-currency-exchange`}>Cambio de moneda</label>
          <CatalogSelect id={`${id}-currency-exchange`} name={fieldName('currencyExchange')} catalog={catalogs.cambio_moneda} />
        </div>
        <div className="invoice-field">
          <label htmlFor={`${id}-total`}>Total</label>
          <input id={`${id}-total`} name={fieldName('total')} type="number" step="any" required />
        </div>
        <div className="invoice-field invoice-field-wide">
          <label htmlFor={`${id}-observations`}>Observaciones</label>
          <textarea id={`${id}-observations`} name={fieldName('observations')} rows={4} />
        </div>
      </div>
      <button
        className="secondary-button remove-detail"
        type="button"
        onClick={onRemove}
        aria-label={`Eliminar detalle ${number}`}
      >
        Eliminar detalle
      </button>
    </fieldset>
  )
}

function CatalogSelect({
  id,
  name,
  catalog,
}: {
  id: string
  name: string
  catalog: CatalogState
}) {
  const errorId = `${id}-error`
  const placeholder =
    catalog.status === 'loading'
      ? 'Cargando...'
      : catalog.status === 'error'
        ? 'No se pudieron cargar las opciones'
        : catalog.options.length === 0
          ? 'No hay opciones disponibles'
          : 'Selecciona una opción'

  return (
    <>
      <select
        id={id}
        name={name}
        defaultValue=""
        required
        disabled={catalog.status !== 'ready' || catalog.options.length === 0}
        aria-describedby={catalog.status === 'error' ? errorId : undefined}
      >
        <option value="" disabled>{placeholder}</option>
        {catalog.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.nombre}
          </option>
        ))}
      </select>
      {catalog.status === 'error' && (
        <p id={errorId} className="form-error" role="alert">
          No se pudo cargar el catálogo: {catalog.error}
        </p>
      )}
    </>
  )
}

export default InvoiceDetail
