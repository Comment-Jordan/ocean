import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import DashboardPage from './DashboardPage'
import FormPage from './FormPage'
import RequestListPage from './RequestListPage'
import RequestDetailPage from './RequestDetailPage'
import Sidebar, { type Page } from './layouts/Sidebar'
import { supabase } from './lib/supabase'
import { watchNewRequests } from './lib/requestNotifications'
import './App.css'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [page, setPage] = useState<Page>('home')
  const [selectedRequest, setSelectedRequest] = useState<string | number | null>(null)
  const [notice, setNotice] = useState<{ type: 'created' } | { type: 'incoming'; count: number } | null>(null)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const [realtimeAttempt, setRealtimeAttempt] = useState(0)
  const [realtimeError, setRealtimeError] = useState<string | null>(null)
  const realtimeCleanup = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setCheckingSession(false)
      if (!session) {
        setPage('home')
        setSelectedRequest(null)
        setNotice(null)
        setRealtimeError(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), 8000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!user?.id) return
    const stop = watchNewRequests(supabase, {
      onRequest: () => {
        setRefreshVersion((current) => current + 1)
        setNotice((current) => ({
          type: 'incoming',
          count: current?.type === 'incoming' ? current.count + 1 : 1,
        }))
      },
      onConnected: () => {
        setRealtimeError(null)
        setRefreshVersion((current) => current + 1)
      },
      onError: (message) => setRealtimeError(message),
    }, realtimeCleanup.current)
    return () => {
      realtimeCleanup.current = stop().catch((error: unknown) => {
        console.error('Error al cerrar el canal de notificaciones:', error)
      })
    }
  }, [user?.id, realtimeAttempt])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setErrorMessage('')

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) setErrorMessage(error.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo iniciar sesión.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleLogout() {
    setErrorMessage('')

    try {
      const { error } = await supabase.auth.signOut()
      if (error) setErrorMessage(error.message)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'No se pudo cerrar sesión.',
      )
    }
  }

  if (checkingSession) {
    return (
      <main className="auth-shell" aria-live="polite">
        <p className="session-message">Verificando tu sesión...</p>
      </main>
    )
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <section className="auth-card" aria-labelledby="login-title">
          <div className="brand-mark" aria-hidden="true">
            O
          </div>
          <p className="eyebrow">Acceso seguro</p>
          <h1 id="login-title">Bienvenido</h1>
          <p className="intro">Inicia sesión para continuar.</p>

          <form className="login-form" onSubmit={handleLogin}>
            <label htmlFor="email">Correo electrónico</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nombre@ejemplo.com"
              required
            />

            <label htmlFor="password">Contraseña</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Tu contraseña"
              required
            />

            {errorMessage && (
              <p className="form-error" role="alert">
                {errorMessage}
              </p>
            )}
            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>

          <p className="auth-footnote">
            Usa una cuenta creada en Authentication en tu proyecto de Supabase.
          </p>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <Sidebar page={page} onNavigate={setPage} />

      <div className="app-content">
        <header className="app-header">
          <span className="header-title">
            {page === 'home' ? 'Inicio' : page === 'form' ? 'Formulario' : 'Solicitudes'}
          </span>
          <div className="account-controls">
            <span className="account-email">{user.email}</span>
            <button className="secondary-button" type="button" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        </header>

        <main className="page-content">
          {errorMessage && (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          )}
          {realtimeError && (
            <div className="realtime-warning" role="alert">
              <span>No se pueden recibir avisos en tiempo real: {realtimeError}</span>
              <button className="secondary-button" type="button" onClick={() => {
                setRealtimeError(null)
                setRealtimeAttempt((current) => current + 1)
              }}>Reconectar</button>
            </div>
          )}
          {page === 'home' && (
            <DashboardPage onOpenRequests={() => setPage('requests')} />
          )}
          {page === 'form' && (
            <FormPage onCreated={() => {
              setNotice({ type: 'created' })
              setPage('requests')
            }} />
          )}
          {page === 'requests' && (
            <RequestListPage
              refreshVersion={refreshVersion}
              onCreate={() => setPage('form')}
              onOpen={(id) => {
                setSelectedRequest(id)
                setPage('request-detail')
              }}
            />
          )}
          {page === 'request-detail' && selectedRequest !== null && (
            <RequestDetailPage
              key={selectedRequest}
              requestId={selectedRequest}
              onBack={() => setPage('requests')}
            />
          )}
        </main>
      </div>
      {notice !== null && (
        <p className="save-success" role="status">
          {notice.type === 'created' ? 'Solicitud creada' : notice.count === 1 ? 'Nueva solicitud registrada' : `${notice.count} nuevas solicitudes registradas`}
        </p>
      )}
    </div>
  )
}

export default App
