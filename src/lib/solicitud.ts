export function buildRequestDetails(formData: FormData, details: number[]) {
  return details.map((id, index) => {
    function getValue(name: string, label: string, required = true) {
      const value = formData.get(`details[${id}][${name}]`)
      if (typeof value !== 'string') {
        throw new Error(`No se pudo leer ${label} del detalle ${index + 1}.`)
      }

      const trimmed = value.trim()
      if (required && !trimmed) {
        throw new Error(`${label} es obligatorio en el detalle ${index + 1}.`)
      }
      return trimmed
    }

    return {
      no_factura: getValue('invoiceNumber', 'El número de factura'),
      fecha_factura: getValue('invoiceDate', 'La fecha de factura'),
      proveedor: getValue('supplier', 'El proveedor'),
      concepto: getValue('concept', 'El concepto'),
      banco: getValue('bankReference', 'La referencia bancaria'),
      cambio_moneda: getValue('currencyExchange', 'El cambio de moneda'),
      total: getValue('total', 'El total'),
      observaciones: getValue('observations', 'Las observaciones', false),
    }
  })
}
