import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const userA = '00000000-0000-4000-8000-000000000001'
const userB = '00000000-0000-4000-8000-000000000002'
const userC = '00000000-0000-4000-8000-000000000003'

async function fixture(t) {
  const db = await PGlite.create()
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);
    create table public.solicitud_pago (
      id bigint primary key, "createdBy" uuid not null, estatus_solicitud varchar
    );
    create table public.departamento (id bigint primary key, nombre varchar not null);
    create table public.usuario_departamento (
      id bigint primary key, usuario uuid not null, departamento bigint not null
    );
    create table public.estatus_solicitud (id bigint primary key, nombre varchar not null);
    alter table public.solicitud_pago enable row level security;
    alter table public.departamento enable row level security;
    alter table public.usuario_departamento enable row level security;
    alter table public.estatus_solicitud enable row level security;
    create policy "Ver solicitudes propias" on public.solicitud_pago
      for select to authenticated using ("createdBy" = auth.uid());
    grant usage on schema public, auth to authenticated;
    insert into auth.users values ('${userA}', 'a@example.com'), ('${userB}', 'b@example.com');
    insert into public.solicitud_pago values (1, '${userA}', '1'), (2, '${userB}', '2'), (3, '${userA}', null);
    insert into public.departamento values (1, 'Ventas'), (2, 'Finanzas'), (3, 'Privado');
    insert into public.usuario_departamento values
      (1, '${userA}', 1), (2, '${userA}', 2), (3, '${userB}', 3);
    insert into public.estatus_solicitud values (1, 'Por autorizar'), (2, 'Recibido');
  `)
  await db.exec(await readFile(resolve('supabase', 'migrations', '20261216190000_request_list_metadata.sql'), 'utf8'))
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userA])
  return db
}

test('returns the visible requester email, latest department and status name', async (t) => {
  const db = await fixture(t)
  const result = await db.query('select * from public.datos_lista_solicitudes($1::bigint[]) order by id', [[1, 2, 3]])
  assert.deepEqual(result.rows, [
    { id: 1, correo: 'a@example.com', departamento: 'Finanzas', estatus: 'Por autorizar' },
    { id: 3, correo: 'a@example.com', departamento: 'Finanzas', estatus: null },
  ])
  assert.deepEqual((await db.query('select correo from public.solicitud_perfil_correo')).rows, [{ correo: 'a@example.com' }])
  assert.equal((await db.query('select count(*)::int as count from public.usuario_departamento')).rows[0].count, 2)
  assert.equal((await db.query('select count(*)::int as count from public.departamento')).rows[0].count, 2)
  assert.equal((await db.query('select count(*)::int as count from public.estatus_solicitud')).rows[0].count, 1)
  await assert.rejects(db.exec("update public.solicitud_perfil_correo set correo = 'other@example.com'"), /permission denied/)
  await db.exec('reset role; set role anon')
  await assert.rejects(db.query('select * from public.datos_lista_solicitudes($1::bigint[])', [[1]]), /permission denied/)
  await assert.rejects(db.exec('select * from public.solicitud_perfil_correo'), /permission denied/)
})

test('syncs new and updated auth emails, including users without a department or status', async (t) => {
  const db = await fixture(t)
  await db.exec(`
    reset role;
    update auth.users set email = 'new@example.com' where id = '${userA}';
    insert into auth.users values ('${userC}', 'c@example.com');
    insert into public.solicitud_pago values (4, '${userC}', '99');
    set role authenticated;
  `)
  assert.equal((await db.query('select correo from public.datos_lista_solicitudes($1::bigint[])', [[1]])).rows[0].correo, 'new@example.com')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userC])
  assert.deepEqual((await db.query('select * from public.datos_lista_solicitudes($1::bigint[])', [[4]])).rows, [
    { id: 4, correo: 'c@example.com', departamento: null, estatus: null },
  ])
})

test('follows broader request visibility without revealing unrelated users', async (t) => {
  const db = await fixture(t)
  await db.exec(`
    reset role;
    create policy "Ver otra solicitud" on public.solicitud_pago
      for select to authenticated using (id = 2);
    set role authenticated;
  `)
  assert.deepEqual((await db.query('select * from public.datos_lista_solicitudes($1::bigint[])', [[2]])).rows, [
    { id: 2, correo: 'b@example.com', departamento: 'Privado', estatus: 'Recibido' },
  ])
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_perfil_correo')).rows[0].count, 2)
})
