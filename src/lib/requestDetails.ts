export type Relation = { nombre: string } | null
export type RequestDetail = {
  id: string | number
  no_factura: string
  fecha_factura: string
  proveedor: string | number
  concepto: string | number
  referencia_bancaria: string | number
  total: number
  observaciones: string | null
  cambio_moneda: string | number
  proveedor_info: Relation
  concepto_info: Relation
  moneda_info: Relation
  cuenta_info: { banco_info: Relation } | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isId(value: unknown): value is string | number {
  return typeof value === 'string' || typeof value === 'number'
}

function isRelation(value: unknown): value is Relation {
  return value === null || (isRecord(value) && typeof value.nombre === 'string')
}

export function isRequestDetail(value: unknown): value is RequestDetail {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.no_factura === 'string' &&
    typeof value.fecha_factura === 'string' &&
    isId(value.proveedor) &&
    isId(value.concepto) &&
    isId(value.referencia_bancaria) &&
    typeof value.total === 'number' &&
    Number.isFinite(value.total) &&
    (typeof value.observaciones === 'string' || value.observaciones === null) &&
    isId(value.cambio_moneda) &&
    isRelation(value.proveedor_info) &&
    isRelation(value.concepto_info) &&
    isRelation(value.moneda_info) &&
    (value.cuenta_info === null ||
      (isRecord(value.cuenta_info) && isRelation(value.cuenta_info.banco_info)))
  )
}
