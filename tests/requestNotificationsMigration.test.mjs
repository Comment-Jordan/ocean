import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const userA = '00000000-0000-4000-8000-000000000001'
const userB = '00000000-0000-4000-8000-000000000002'

async function fixture(t) {
  const db = await PGlite.create()
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema realtime;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function realtime.topic() returns text language sql stable
      as $$ select current_setting('request.topic', true) $$;
    create table realtime.messages (payload jsonb, event text, topic text, private boolean, extension text);
    alter table realtime.messages enable row level security;
    create function realtime.send(payload jsonb, event text, topic text, private boolean)
    returns void language sql security definer
      as $$ insert into realtime.messages values (payload, event, topic, private, 'broadcast') $$;
    create table public.solicitud_pago (id bigint primary key, "createdBy" uuid not null);
    alter table public.solicitud_pago enable row level security;
    create policy own_read on public.solicitud_pago for select to authenticated using ("createdBy" = auth.uid());
    create policy own_insert on public.solicitud_pago for insert to authenticated with check ("createdBy" = auth.uid());
    grant usage on schema public, auth, realtime to authenticated, anon;
    grant select, insert on public.solicitud_pago to authenticated;
    grant select, insert on realtime.messages to authenticated;
  `)
  await db.exec(await readFile(resolve('supabase', 'migrations', '20261216193000_notificaciones_solicitudes.sql'), 'utf8'))
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userA])
  await db.query("select set_config('request.topic', 'solicitudes-global', false)")
  return db
}

test('broadcasts only a generic private message for committed requests, including other users', async (t) => {
  const db = await fixture(t)
  await db.query('insert into public.solicitud_pago values (1, $1)', [userA])
  await db.exec('begin')
  await db.query('insert into public.solicitud_pago values (2, $1)', [userA])
  await db.exec('rollback')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userB])
  assert.equal((await db.query('select count(*)::int as n from public.solicitud_pago')).rows[0].n, 0)
  assert.deepEqual((await db.query('select payload, event, topic, private from realtime.messages')).rows, [
    { payload: {}, event: 'solicitud_creada', topic: 'solicitudes-global', private: true },
  ])
  await assert.rejects(db.exec("insert into realtime.messages values ('{}', 'solicitud_creada', 'solicitudes-global', true, 'broadcast')"), /row-level security/)
  await db.query("select set_config('request.topic', 'otro', false)")
  assert.equal((await db.query('select count(*)::int as n from realtime.messages')).rows[0].n, 0)
  await db.exec('reset role; set role anon')
  await assert.rejects(db.exec('select * from realtime.messages'), /permission denied/)
})

test('rolls back request creation if the notification trigger raises an error', async (t) => {
  const db = await fixture(t)
  await db.exec(`
    reset role;
    create or replace function realtime.send(payload jsonb, event text, topic text, private boolean)
    returns void language plpgsql security definer
      as $$ begin raise exception 'broadcast failed'; end $$;
    set role authenticated;
  `)
  await assert.rejects(db.query('insert into public.solicitud_pago values (1, $1)', [userA]), /broadcast failed/)
  assert.equal((await db.query('select count(*)::int as n from public.solicitud_pago')).rows[0].n, 0)
})
