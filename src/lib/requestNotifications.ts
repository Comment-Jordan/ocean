import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

type NotificationCallbacks = {
  onRequest: () => void
  onConnected: () => void
  onError: (message: string) => void
}

export function watchNewRequests(
  client: SupabaseClient,
  callbacks: NotificationCallbacks,
  previousCleanup: Promise<void> = Promise.resolve(),
) {
  let active = true
  let channel: RealtimeChannel | undefined

  const started = (async () => {
    try {
      await previousCleanup
      if (!active) return
      await client.realtime.setAuth()
      if (!active) return
      channel = client.channel('solicitudes-global', { config: { private: true } })
        .on('broadcast', { event: 'solicitud_creada' }, () => {
          if (active) callbacks.onRequest()
        })
        .subscribe((status, error) => {
          if (!active) return
          if (status === 'SUBSCRIBED') callbacks.onConnected()
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            callbacks.onError(error?.message ?? 'Se interrumpió la conexión en tiempo real.')
          }
        })
    } catch (error) {
      if (active) callbacks.onError(error instanceof Error ? error.message : 'Error desconocido.')
    }
  })()

  return async () => {
    active = false
    await started
    if (channel) {
      const result = await client.removeChannel(channel)
      if (result !== 'ok') throw new Error(`No se pudo cerrar el canal de notificaciones: ${result}.`)
    }
  }
}
