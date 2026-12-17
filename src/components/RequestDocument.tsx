import { useEffect, useId, useRef, useState } from 'react'
import {
  documentBucket,
  isStoredDocument,
  uploadRequestDocument,
  type StoredDocument,
  type UploadAttempt,
} from '../lib/requestDocument'
import { supabase } from '../lib/supabase'

type DocumentState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; document: StoredDocument | null }

function RequestDocument({
  requestId,
  requestStatus,
  onUploaded,
}: {
  requestId: string | number
  requestStatus: string | null
  onUploaded: () => void
}) {
  const fileInputId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(false)
  const busyRef = useRef(false)
  const [state, setState] = useState<DocumentState>({ status: 'loading' })
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [attempt, setAttempt] = useState<UploadAttempt | null>(null)
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    let active = true

    async function loadDocument() {
      try {
        const { data, error } = await supabase
          .from('solicitud_documento')
          .select('ruta, nombre, tipo_mime, tamano_bytes')
          .eq('solicitud_pago', requestId)
          .maybeSingle()

        if (error) throw new Error(error.message)
        if (data !== null && !isStoredDocument(data)) {
          throw new Error('El documento registrado no tiene el formato esperado.')
        }
        if (active) setState({ status: 'ready', document: data })
      } catch (error) {
        if (active) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Error desconocido.',
          })
        }
      }
    }

    void loadDocument()
    return () => { active = false }
  }, [requestId, reload])

  async function handleUpload() {
    if (busyRef.current || !selectedFile) return
    busyRef.current = true
    setBusy(true)
    setErrorMessage('')
    setSuccess(false)

    try {
      const saved = await uploadRequestDocument(
        supabase,
        requestId,
        selectedFile,
        attempt,
        (next) => {
          if (mountedRef.current) setAttempt(next)
        },
      )
      if (mountedRef.current) {
        setState({ status: 'ready', document: saved })
        setAttempt(null)
        setSelectedFile(null)
        setSuccess(true)
        onUploaded()
      }
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage(error instanceof Error ? error.message : 'No se pudo subir el documento.')
      }
    } finally {
      busyRef.current = false
      if (mountedRef.current) setBusy(false)
    }
  }

  async function handleDownload(stored: StoredDocument) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setErrorMessage('')
    try {
      const { data, error } = await supabase.storage.from(documentBucket).download(stored.ruta)
      if (error) throw new Error(error.message)
      if (!data) throw new Error('No se recibió el archivo.')

      const url = URL.createObjectURL(data)
      const link = window.document.createElement('a')
      link.href = url
      link.download = stored.nombre
      window.document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage(error instanceof Error ? error.message : 'No se pudo descargar el documento.')
      }
    } finally {
      busyRef.current = false
      if (mountedRef.current) setBusy(false)
    }
  }

  return (
    <section className="document-section" aria-labelledby="document-title">
      <div className="document-heading">
        <div>
          <h2 id="document-title">Documento de soporte</h2>
          <p>Un documento por solicitud. No se puede reemplazar después de subirlo.</p>
        </div>
      </div>

      {state.status === 'loading' && (
        <p className="document-note" role="status">Comprobando documento...</p>
      )}
      {state.status === 'error' && (
        <div className="document-message">
          <p className="form-error" role="alert">No se pudo consultar el documento: {state.message}</p>
          <button className="secondary-button retry-button" type="button" onClick={() => {
            setState({ status: 'loading' })
            setReload((current) => current + 1)
          }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && state.document && (
        <div className="document-saved">
          <span className="document-icon" aria-hidden="true">✓</span>
          <div>
            <strong>{state.document.nombre}</strong>
            <p>Documento registrado · {(state.document.tamano_bytes / (1024 * 1024)).toFixed(2)} MB</p>
          </div>
          <button className="secondary-button" type="button" disabled={busy} onClick={() => {
            if (state.document) void handleDownload(state.document)
          }}>
            {busy ? 'Descargando...' : 'Descargar'}
          </button>
        </div>
      )}
      {state.status === 'ready' && !state.document && requestStatus !== '1' && (
        <p className="document-note">
          No hay un documento registrado. Solo se puede subir cuando la solicitud está en estatus 1.
        </p>
      )}
      {state.status === 'ready' && !state.document && requestStatus === '1' && (
        <>
          <label className="document-dropzone" htmlFor={fileInputId}>
            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              disabled={busy || attempt !== null}
              onChange={(event) => {
                setSelectedFile(event.target.files?.[0] ?? null)
                setErrorMessage('')
              }}
            />
            <span className="document-icon" aria-hidden="true">↑</span>
            <strong>{selectedFile?.name || 'Selecciona un documento'}</strong>
            <span>{attempt ? 'Conserva este archivo para reintentar' : 'Haz clic aquí para elegir un archivo'}</span>
          </label>
          <p className="document-note">PDF, JPG, JPEG o PNG de hasta 20 MB.</p>
          {attempt?.attempted && (
            <p className="document-note">
              Si la carga no se confirma, reintenta sin salir. El archivo podría quedar en el almacenamiento aunque no se registre.
            </p>
          )}
          <div className="document-actions">
            <button className="primary-button" type="button" disabled={busy || !selectedFile} onClick={() => void handleUpload()}>
              {busy ? 'Subiendo...' : attempt ? 'Reintentar' : 'Subir documento'}
            </button>
            {attempt && !attempt.attempted && (
              <button className="secondary-button" type="button" disabled={busy} onClick={() => {
                setAttempt(null)
                setSelectedFile(null)
                setErrorMessage('')
                if (fileInputRef.current) fileInputRef.current.value = ''
              }}>
                Elegir otro archivo
              </button>
            )}
          </div>
        </>
      )}
      {errorMessage && <p className="document-error form-error" role="alert">{errorMessage}</p>}
      {success && (
        <p className="document-success" role="status">Documento subido. La solicitud cambió al estatus 2.</p>
      )}
    </section>
  )
}

export default RequestDocument
