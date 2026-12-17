begin;

do $$
begin
  if not exists (
    select 1
    from storage.buckets as b
    where b.id = 'solicitudes'
      and b.public = false
      and b.file_size_limit = 20971520
      and b.allowed_mime_types @> array['application/pdf', 'image/jpeg', 'image/png']::text[]
      and b.allowed_mime_types <@ array['application/pdf', 'image/jpeg', 'image/png']::text[]
  ) then
    raise exception 'Configura el bucket solicitudes como privado, con límite de 20971520 bytes y tipos application/pdf, image/jpeg e image/png.';
  end if;
end;
$$;

create table public.solicitud_documento (
  solicitud_pago bigint primary key references public.solicitud_pago(id),
  ruta text not null unique,
  nombre text not null check (pg_catalog.char_length(pg_catalog.btrim(nombre)) between 1 and 255),
  tipo_mime text not null check (tipo_mime in ('application/pdf', 'image/jpeg', 'image/png')),
  tamano_bytes bigint not null check (tamano_bytes between 1 and 20971520),
  creado_en timestamp with time zone not null default pg_catalog.now()
);

alter table public.solicitud_documento enable row level security;
revoke all on public.solicitud_documento from public, anon, authenticated;
grant select on public.solicitud_documento to authenticated;

create policy "Ver documento de solicitud propia"
on public.solicitud_documento
for select to authenticated
using (
  exists (
    select 1
    from public.solicitud_pago as s
    where s.id = solicitud_documento.solicitud_pago
      and s."createdBy" = (select auth.uid())
  )
);

create function public.documento_solicitud_puede_leer(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and pg_catalog.split_part(p_ruta, '/', 1) = auth.uid()::text
    and p_ruta ~ '^[^/]+/[0-9]+/[0-9a-f-]{36}\.(pdf|jpg|jpeg|png)$'
    and exists (
      select 1
      from public.solicitud_pago as s
      where s.id::text = pg_catalog.split_part(p_ruta, '/', 2)
        and s."createdBy" = auth.uid()
    );
$$;

create function public.documento_solicitud_puede_subir(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.documento_solicitud_puede_leer(p_ruta)
    and exists (
      select 1
      from storage.buckets as b
      where b.id = 'solicitudes'
        and b.public = false
        and b.file_size_limit = 20971520
        and b.allowed_mime_types @> array['application/pdf', 'image/jpeg', 'image/png']::text[]
        and b.allowed_mime_types <@ array['application/pdf', 'image/jpeg', 'image/png']::text[]
    )
    and exists (
      select 1
      from public.solicitud_pago as s
      where s.id::text = pg_catalog.split_part(p_ruta, '/', 2)
        and s."createdBy" = auth.uid()
        and s.estatus_solicitud = '1'
        and not exists (
          select 1
          from public.solicitud_documento as d
          where d.solicitud_pago = s.id
        )
    );
$$;

revoke all on function public.documento_solicitud_puede_leer(text) from public, anon;
revoke all on function public.documento_solicitud_puede_subir(text) from public, anon;
grant execute on function public.documento_solicitud_puede_leer(text) to authenticated;
grant execute on function public.documento_solicitud_puede_subir(text) to authenticated;

create policy "Subir documento de solicitud propia"
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'solicitudes'
  and public.documento_solicitud_puede_subir(name)
);

create policy "Leer documento de solicitud propia"
on storage.objects
for select to authenticated
using (
  bucket_id = 'solicitudes'
  and public.documento_solicitud_puede_leer(name)
);

create function public.registrar_documento_solicitud(
  p_solicitud bigint,
  p_ruta text,
  p_nombre text,
  p_tamano bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := auth.uid();
  v_estatus text;
  v_documento public.solicitud_documento%rowtype;
  v_mime text;
  v_tamano bigint;
begin
  if v_usuario is null then
    raise exception 'Debes iniciar sesión para registrar un documento.' using errcode = '42501';
  end if;

  select s.estatus_solicitud
  into v_estatus
  from public.solicitud_pago as s
  where s.id = p_solicitud and s."createdBy" = v_usuario
  for update;

  if not found then
    raise exception 'La solicitud no existe o no tienes permiso para modificarla.' using errcode = '42501';
  end if;

  select d.* into v_documento
  from public.solicitud_documento as d
  where d.solicitud_pago = p_solicitud;

  if found then
    if v_documento.ruta is distinct from p_ruta
      or v_documento.nombre is distinct from pg_catalog.btrim(p_nombre)
      or v_documento.tamano_bytes is distinct from p_tamano then
      raise exception 'Esta solicitud ya tiene un documento y no permite reemplazarlo.';
    end if;
    return pg_catalog.jsonb_build_object(
      'ruta', v_documento.ruta,
      'nombre', v_documento.nombre,
      'tipo_mime', v_documento.tipo_mime,
      'tamano_bytes', v_documento.tamano_bytes
    );
  end if;

  if v_estatus is distinct from '1' then
    raise exception 'Solo se puede subir un documento cuando la solicitud está en estatus 1.';
  end if;
  if p_nombre is null or pg_catalog.char_length(pg_catalog.btrim(p_nombre)) not between 1 and 255 then
    raise exception 'El nombre del documento no es válido.';
  end if;
  if pg_catalog.split_part(p_ruta, '/', 2) is distinct from p_solicitud::text
    or public.documento_solicitud_puede_subir(p_ruta) is distinct from true then
    raise exception 'No se permite registrar el archivo: revisa la solicitud y la configuración privada del bucket.';
  end if;

  select o.metadata->>'mimetype', (o.metadata->>'size')::bigint
  into v_mime, v_tamano
  from storage.objects as o
  where o.bucket_id = 'solicitudes'
    and o.name = p_ruta
    and o.owner_id = v_usuario::text;

  if not found then
    raise exception 'No se encontró el archivo subido para esta solicitud.';
  end if;
  if v_mime is null or v_mime not in ('application/pdf', 'image/jpeg', 'image/png')
    or v_tamano is null or v_tamano not between 1 and 20971520
    or v_tamano is distinct from p_tamano then
    raise exception 'El archivo debe ser PDF, JPG o PNG y pesar hasta 20 MB.';
  end if;
  if not (
    (v_mime = 'application/pdf' and pg_catalog.lower(p_nombre) like '%.pdf' and p_ruta like '%.pdf')
    or (v_mime = 'image/jpeg' and pg_catalog.lower(p_nombre) ~ '\.(jpg|jpeg)$' and p_ruta ~ '\.(jpg|jpeg)$')
    or (v_mime = 'image/png' and pg_catalog.lower(p_nombre) like '%.png' and p_ruta like '%.png')
  ) then
    raise exception 'La extensión del archivo no coincide con su tipo.';
  end if;

  insert into public.solicitud_documento (
    solicitud_pago, ruta, nombre, tipo_mime, tamano_bytes
  ) values (
    p_solicitud, p_ruta, pg_catalog.btrim(p_nombre), v_mime, v_tamano
  ) returning * into v_documento;

  update public.solicitud_pago
  set estatus_solicitud = '2'
  where id = p_solicitud and "createdBy" = v_usuario
  returning estatus_solicitud into v_estatus;

  if v_estatus is distinct from '2' then
    raise exception 'No se pudo actualizar el estatus de la solicitud.';
  end if;

  return pg_catalog.jsonb_build_object(
    'ruta', v_documento.ruta,
    'nombre', v_documento.nombre,
    'tipo_mime', v_documento.tipo_mime,
    'tamano_bytes', v_documento.tamano_bytes
  );
end;
$$;

revoke all on function public.registrar_documento_solicitud(bigint, text, text, bigint) from public, anon;
grant execute on function public.registrar_documento_solicitud(bigint, text, text, bigint) to authenticated;

commit;
