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
    create table public.solicitud_pago (
      id bigint primary key, "createdBy" uuid not null,
      created_at timestamp not null, estatus_solicitud varchar
    );
    create table public.detalle_solicitud (
      id bigint primary key, solicitud_pago bigint, cambio_moneda bigint, total double precision
    );
    create table public.usuario_departamento (id bigint primary key, usuario uuid, departamento bigint);
    create table public.departamento (id bigint primary key, nombre varchar);
    alter table public.solicitud_pago enable row level security;
    alter table public.detalle_solicitud enable row level security;
    create policy own_requests on public.solicitud_pago for select to authenticated
      using ("createdBy" = auth.uid());
    grant usage on schema public, auth to authenticated, anon;
    grant select on public.solicitud_pago to authenticated;
  `)
  await db.exec(await readFile(resolve('supabase', 'migrations', '20261216191000_dashboard_solicitudes.sql'), 'utf8'))
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userA])
  return db
}

async function dashboard(db) {
  return (await db.query('select public.dashboard_solicitudes() as data')).rows[0].data
}

test('aggregates all company requests without multiplying details or combining currencies', async (t) => {
  const db = await fixture(t)
  await db.exec(`
    reset role;
    insert into public.solicitud_pago values
      (1, '${userA}', '2026-01-03', '2'),
      (2, '${userB}', '2026-01-15', '2'),
      (3, '${userA}', '2026-02-01', '1'),
      (4, '${userC}', '2026-02-02', '2');
    insert into public.usuario_departamento values
      (1, '${userA}', 1), (2, '${userA}', 2), (3, '${userB}', 1);
    insert into public.departamento values (1, 'Ventas'), (2, 'Finanzas');
    insert into public.detalle_solicitud values
      (1, 1, 1, 100.25), (2, 1, 1, 49.75), (3, 1, 2, 12),
      (4, 2, 1, 20), (5, 2, 2, -3), (6, 3, 1, 500);
    set role authenticated;
  `)
  assert.equal((await db.query('select count(*)::int as n from public.solicitud_pago')).rows[0].n, 2)
  assert.deepEqual(await dashboard(db), {
    total: 4, autorizadas: 3, mxn: 170, usd: 9,
    monedas_desconocidas: 0, importes_invalidos: 0, autorizadas_sin_detalles: 1,
    meses: [{ mes: '2026-01', cantidad: 2 }, { mes: '2026-02', cantidad: 2 }],
    departamentos: [
      { id: 2, nombre: 'Finanzas', cantidad: 2, mxn: 150, usd: 12 },
      { id: 1, nombre: 'Ventas', cantidad: 1, mxn: 20, usd: -3 },
      { id: null, nombre: null, cantidad: 1, mxn: 0, usd: 0 },
    ],
  })
})

test('reports incomplete approved details rather than counting them as currency amounts', async (t) => {
  const db = await fixture(t)
  await db.exec(`
    reset role;
    insert into public.solicitud_pago values (1, '${userA}', '2026-03-01', '2');
    insert into public.detalle_solicitud values
      (1, 1, 3, 30), (2, 1, null, 40), (3, 1, 1, null), (4, 1, 2, 'Infinity'), (5, 1, 1, 5);
    set role authenticated;
  `)
  const result = await dashboard(db)
  assert.equal(result.mxn, 5)
  assert.equal(result.usd, 0)
  assert.equal(result.monedas_desconocidas, 2)
  assert.equal(result.importes_invalidos, 2)
  assert.equal(result.autorizadas_sin_detalles, 0)
})

test('handles empty data and rejects anonymous or missing identities', async (t) => {
  const db = await fixture(t)
  assert.deepEqual(await dashboard(db), {
    total: 0, autorizadas: 0, mxn: 0, usd: 0,
    monedas_desconocidas: 0, importes_invalidos: 0, autorizadas_sin_detalles: 0,
    meses: [], departamentos: [],
  })
  await db.query("select set_config('request.jwt.claim.sub', '', false)")
  await assert.rejects(dashboard(db), /Debes iniciar sesión/)
  await db.exec('reset role; set role anon')
  await assert.rejects(dashboard(db), /permission denied/)
})
