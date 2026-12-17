import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const userA = '00000000-0000-4000-8000-000000000001'
const userB = '00000000-0000-4000-8000-000000000002'
const fileId = '00000000-0000-4000-8000-000000000003'
const pathA = `${userA}/42/${fileId}.pdf`

async function fixture(t) {
  const db = await PGlite.create()
  t.after(() => db.close())
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (
      id text primary key, public boolean not null,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      bucket_id text not null, name text not null,
      owner_id text, metadata jsonb, primary key (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    create table public.solicitud_pago (
      id bigint primary key, "createdBy" uuid not null, estatus_solicitud varchar
    );
    alter table public.solicitud_pago enable row level security;
    create policy "Leer solicitudes propias" on public.solicitud_pago
      for select to authenticated using ("createdBy" = auth.uid());
    grant usage on schema public, auth, storage to authenticated;
    grant select on public.solicitud_pago to authenticated;
    grant select, insert on storage.objects to authenticated;
    insert into storage.buckets values (
      'solicitudes', false, 20971520,
      array['application/pdf', 'image/jpeg', 'image/png']
    );
    insert into public.solicitud_pago values (42, '${userA}', '1'), (43, '${userB}', '1');
  `)
  const migration = await readFile(resolve('supabase', 'migrations', '20261216180000_documento_solicitud.sql'), 'utf8')
  await db.exec(migration)
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userA])
  return db
}

async function upload(db, path = pathA, user = userA) {
  await db.query(
    "insert into storage.objects (bucket_id, name, owner_id, metadata) values ('solicitudes', $1, $2, $3::jsonb)",
    [path, user, JSON.stringify({ mimetype: 'application/pdf', size: 5 })],
  )
}

async function register(db, requestId = 42, path = pathA, size = 5) {
  return db.query('select public.registrar_documento_solicitud($1, $2, $3, $4) as document', [
    requestId, path, 'factura.pdf', size,
  ])
}

test('registers the uploaded document and changes only its own request to status 2', async (t) => {
  const db = await fixture(t)
  await upload(db)
  const result = await register(db)
  assert.equal(result.rows[0].document.ruta, pathA)
  assert.equal((await db.query('select estatus_solicitud from public.solicitud_pago where id = 42')).rows[0].estatus_solicitud, '2')
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_documento')).rows[0].count, 1)
  assert.equal((await db.query('select count(*)::int as count from storage.objects')).rows[0].count, 1)
  await assert.rejects(db.exec("update public.solicitud_pago set estatus_solicitud = '2' where id = 42"), /permission denied/)
  await assert.rejects(db.query(
    "insert into public.solicitud_documento (solicitud_pago, ruta, nombre, tipo_mime, tamano_bytes) values (42, 'x', 'x', 'application/pdf', 1)",
  ), /permission denied/)
})

test('requires a stored file and rolls back metadata if the status update fails', async (t) => {
  const db = await fixture(t)
  await assert.rejects(register(db), /No se encontró el archivo/)
  assert.equal((await db.query('select estatus_solicitud from public.solicitud_pago where id = 42')).rows[0].estatus_solicitud, '1')
  await upload(db)
  await db.exec(`
    reset role;
    create function public.fail_status_update() returns trigger language plpgsql
      as $$ begin raise exception 'update failed'; end $$;
    create trigger fail_status_update before update on public.solicitud_pago
      for each row execute function public.fail_status_update();
    set role authenticated;
  `)
  await assert.rejects(register(db), /update failed/)
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_documento')).rows[0].count, 0)
  assert.equal((await db.query('select estatus_solicitud from public.solicitud_pago where id = 42')).rows[0].estatus_solicitud, '1')
})

test('permits safe retries but rejects replacement and other users', async (t) => {
  const db = await fixture(t)
  await upload(db)
  await register(db)
  assert.equal((await register(db)).rows[0].document.ruta, pathA)
  const otherPath = `${userA}/42/00000000-0000-4000-8000-000000000004.pdf`
  await assert.rejects(register(db, 42, otherPath), /no permite reemplazarlo/)
  await assert.rejects(upload(db, otherPath), /row-level security/)
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userB])
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_documento')).rows[0].count, 0)
  assert.equal((await db.query('select count(*)::int as count from storage.objects')).rows[0].count, 0)
  await assert.rejects(register(db), /no existe o no tienes permiso/)
  await assert.rejects(upload(db, pathA, userB), /row-level security/)
})

test('rejects inconsistent file metadata without registering or changing status', async (t) => {
  const db = await fixture(t)
  await upload(db)
  await assert.rejects(register(db, 42, pathA, 6), /PDF, JPG o PNG/)
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_documento')).rows[0].count, 0)
  assert.equal((await db.query('select estatus_solicitud from public.solicitud_pago where id = 42')).rows[0].estatus_solicitud, '1')
})

test('rejects an object with a different owner or incompatible MIME type', async (t) => {
  const db = await fixture(t)
  await upload(db, pathA, userB)
  await assert.rejects(register(db), /No se encontró el archivo/)
  await db.exec('reset role')
  await db.query("update storage.objects set owner_id = $1, metadata = $2::jsonb where name = $3", [
    userA, JSON.stringify({ mimetype: 'image/png', size: 5 }), pathA,
  ])
  await db.exec('set role authenticated')
  await assert.rejects(register(db), /extensión del archivo/)
  assert.equal((await db.query('select count(*)::int as count from public.solicitud_documento')).rows[0].count, 0)
  assert.equal((await db.query('select estatus_solicitud from public.solicitud_pago where id = 42')).rows[0].estatus_solicitud, '1')
})

test('rejects uploads if the bucket is public or the request is not in status 1', async (t) => {
  const db = await fixture(t)
  await db.exec("reset role; update storage.buckets set public = true where id = 'solicitudes'; set role authenticated;")
  assert.equal((await db.query('select public.documento_solicitud_puede_subir($1) as allowed', [pathA])).rows[0].allowed, false)
  await assert.rejects(upload(db), /row-level security/)
  await db.exec("reset role; update storage.buckets set public = false where id = 'solicitudes'; update public.solicitud_pago set estatus_solicitud = '2' where id = 42; set role authenticated;")
  assert.equal((await db.query('select public.documento_solicitud_puede_subir($1) as allowed', [pathA])).rows[0].allowed, false)
  await assert.rejects(upload(db), /row-level security/)
})
