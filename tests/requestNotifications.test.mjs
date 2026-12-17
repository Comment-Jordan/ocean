import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { createServer } from 'vite'

let server
let watchNewRequests

before(async () => {
  server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  ;({ watchNewRequests } = await server.ssrLoadModule(resolve('src', 'lib', 'requestNotifications.ts')))
})

after(async () => {
  await server?.close()
})

function fakeClient() {
  const calls = []
  let onMessage
  let onStatus
  const channel = {
    on(type, filter, callback) {
      calls.push(['on', type, filter])
      onMessage = callback
      return this
    },
    subscribe(callback) {
      onStatus = callback
      return this
    },
  }
  const client = {
    realtime: { async setAuth() { calls.push(['auth']) } },
    channel(topic, options) {
      calls.push(['channel', topic, options])
      return channel
    },
    async removeChannel(removed) {
      assert.equal(removed, channel)
      calls.push(['remove'])
      return 'ok'
    },
  }
  return {
    client, calls,
    message: () => onMessage(),
    status: (status, error) => onStatus(status, error),
  }
}

test('listens privately, refreshes on reconnect and stops receiving after cleanup', async () => {
  const fake = fakeClient()
  const received = []
  const stop = watchNewRequests(fake.client, {
    onRequest: () => received.push('request'),
    onConnected: () => received.push('connected'),
    onError: (message) => received.push(message),
  })
  await new Promise(setImmediate)
  assert.deepEqual(fake.calls.slice(0, 3), [
    ['auth'],
    ['channel', 'solicitudes-global', { config: { private: true } }],
    ['on', 'broadcast', { event: 'solicitud_creada' }],
  ])
  fake.status('SUBSCRIBED')
  fake.message()
  fake.status('CHANNEL_ERROR', new Error('conexión perdida'))
  fake.status('SUBSCRIBED')
  assert.deepEqual(received, ['connected', 'request', 'conexión perdida', 'connected'])
  await stop()
  fake.message()
  fake.status('CLOSED')
  assert.deepEqual(received, ['connected', 'request', 'conexión perdida', 'connected'])
  assert.deepEqual(fake.calls.at(-1), ['remove'])
})

test('waits for previous cleanup and does not subscribe after being stopped', async () => {
  const fake = fakeClient()
  let release
  const previous = new Promise((resolve) => { release = resolve })
  const stop = watchNewRequests(fake.client, {
    onRequest: () => assert.fail('unexpected request'),
    onConnected: () => assert.fail('unexpected connection'),
    onError: () => assert.fail('unexpected error'),
  }, previous)
  const stopped = stop()
  release()
  await stopped
  assert.deepEqual(fake.calls, [])
})

test('surfaces authentication and subscription errors', async () => {
  const fake = fakeClient()
  fake.client.realtime.setAuth = async () => { throw new Error('sesión inválida') }
  const errors = []
  const stop = watchNewRequests(fake.client, {
    onRequest: () => {},
    onConnected: () => {},
    onError: (message) => errors.push(message),
  })
  await new Promise(setImmediate)
  assert.deepEqual(errors, ['sesión inválida'])
  await stop()
})
