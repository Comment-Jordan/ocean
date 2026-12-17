import type { SupabaseClient } from '@supabase/supabase-js'

export const documentBucket = 'solicitudes'
export const maxDocumentSize = 20 * 1024 * 1024

export type StoredDocument = {
  ruta: string
  nombre: string
  tipo_mime: string
  tamano_bytes: number
}

export type UploadAttempt = {
  path: string
  name: string
  mime: string
  size: number
  attempted: boolean
  uploaded: boolean
}

export function isStoredDocument(value: unknown): value is StoredDocument {
  if (typeof value !== 'object' || value === null) return false
  return (
    'ruta' in value && typeof value.ruta === 'string' &&
    'nombre' in value && typeof value.nombre === 'string' &&
    'tipo_mime' in value && typeof value.tipo_mime === 'string' &&
    'tamano_bytes' in value && typeof value.tamano_bytes === 'number'
  )
}

export function validateDocument(file: Pick<File, 'name' | 'size' | 'type'>) {
  const name = file.name.trim()
  const dot = name.lastIndexOf('.')
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : undefined
  let mime: string

  if (extension === 'pdf') mime = 'application/pdf'
  else if (extension === 'jpg' || extension === 'jpeg') mime = 'image/jpeg'
  else if (extension === 'png') mime = 'image/png'
  else throw new Error('Selecciona un archivo PDF, JPG, JPEG o PNG.')

  if (!name || name.length > 255) {
    throw new Error('El nombre del archivo debe tener entre 1 y 255 caracteres.')
  }
  if (file.type && file.type !== mime) {
    throw new Error('El tipo del archivo no coincide con su extensión.')
  }
  if (file.size <= 0 || file.size > maxDocumentSize) {
    throw new Error('El archivo debe tener contenido y pesar como máximo 20 MB.')
  }

  return { name, extension, mime }
}

export async function uploadRequestDocument(
  client: SupabaseClient,
  requestId: string | number,
  file: File,
  previous: UploadAttempt | null,
  onAttempt: (attempt: UploadAttempt) => void,
): Promise<StoredDocument> {
  let attempt = previous

  if (!attempt) {
    const { name, extension, mime } = validateDocument(file)
    if (!/^[0-9]+$/.test(String(requestId))) {
      throw new Error('El identificador de la solicitud no es válido.')
    }

    const { data, error } = await client.auth.getUser()
    if (error) throw new Error(`No se pudo verificar la sesión: ${error.message}`)
    if (!data.user) throw new Error('Debes iniciar sesión para subir un documento.')
    if (typeof globalThis.crypto?.randomUUID !== 'function') {
      throw new Error('La carga de documentos requiere HTTPS o localhost.')
    }

    attempt = {
      path: `${data.user.id}/${requestId}/${globalThis.crypto.randomUUID()}.${extension}`,
      name,
      mime,
      size: file.size,
      attempted: false,
      uploaded: false,
    }
    onAttempt(attempt)
  }

  if (attempt.name !== file.name.trim() || attempt.size !== file.size) {
    throw new Error('Para reintentar, conserva el mismo archivo seleccionado.')
  }

  if (!attempt.uploaded) {
    if (!attempt.attempted) {
      const { data, error } = await client.rpc('documento_solicitud_puede_subir', {
        p_ruta: attempt.path,
      })
      if (error) throw new Error(`No se pudo comprobar la carga: ${error.message}`)
      if (data !== true) {
        throw new Error('No se puede subir el archivo. Revisa el estatus, los permisos y la configuración privada del bucket.')
      }
    }

    const wasAttempted = attempt.attempted
    attempt = { ...attempt, attempted: true }
    onAttempt(attempt)

    const { error } = await client.storage.from(documentBucket).upload(attempt.path, file, {
      contentType: attempt.mime,
      upsert: false,
    })
    const alreadyExists = error && (
      error.status === 409 ||
      error.statusCode === '409' ||
      error.statusCode === 'Duplicate' ||
      error.statusCode === 'ResourceAlreadyExists' ||
      ('code' in error && (error.code === 'Duplicate' || error.code === 'ResourceAlreadyExists'))
    )
    if (error && !(wasAttempted && alreadyExists)) {
      throw new Error(`No se pudo confirmar la carga: ${error.message}. Puedes reintentar; el archivo podría haber llegado al almacenamiento.`)
    }

    attempt = { ...attempt, uploaded: true }
    onAttempt(attempt)
  }

  const { data, error } = await client.rpc('registrar_documento_solicitud', {
    p_solicitud: requestId,
    p_ruta: attempt.path,
    p_nombre: attempt.name,
    p_tamano: attempt.size,
  })
  if (error) {
    throw new Error(`El archivo se subió, pero no se pudo confirmar el registro: ${error.message}. Reintenta sin salir de esta pantalla.`)
  }
  if (
    !isStoredDocument(data) ||
    data.ruta !== attempt.path ||
    data.nombre !== attempt.name ||
    data.tipo_mime !== attempt.mime ||
    data.tamano_bytes !== attempt.size
  ) {
    throw new Error('No se pudo confirmar el registro del documento. Reintenta sin salir de esta pantalla.')
  }
  return data
}
