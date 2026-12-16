create or replace function public.crear_solicitud_pago(p_detalles jsonb)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_usuario uuid := auth.uid();
  v_solicitud_id bigint;
  v_cuenta_id bigint;
  v_detalle jsonb;
  v_indice integer := 0;
begin
  if v_usuario is null then
    raise exception 'Debes iniciar sesión para crear una solicitud.'
      using errcode = '42501';
  end if;

  if pg_catalog.jsonb_typeof(p_detalles) is distinct from 'array' then
    raise exception 'Los detalles deben ser una lista.';
  end if;

  if pg_catalog.jsonb_array_length(p_detalles) = 0 then
    raise exception 'La solicitud debe tener al menos un detalle.';
  end if;

  insert into public.solicitud_pago (created_at, "createdBy")
  values (pg_catalog.timezone('UTC', pg_catalog.now()), v_usuario)
  returning id into v_solicitud_id;

  for v_detalle in select value from pg_catalog.jsonb_array_elements(p_detalles)
  loop
    v_indice := v_indice + 1;
    if pg_catalog.jsonb_typeof(v_detalle) is distinct from 'object'
      or nullif(pg_catalog.btrim(v_detalle->>'no_factura'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'fecha_factura'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'proveedor'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'concepto'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'banco'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'cambio_moneda'), '') is null
      or nullif(pg_catalog.btrim(v_detalle->>'total'), '') is null then
      raise exception 'Completa los campos obligatorios del detalle %.', v_indice;
    end if;

    select id into v_cuenta_id
    from public.cuenta_bancaria
    where banco = (v_detalle->>'banco')::bigint and activa = true
    order by id desc
    limit 1;

    if v_cuenta_id is null then
      raise exception 'No hay una cuenta bancaria activa y accesible para el banco del detalle %.', v_indice;
    end if;

    if not exists (
      select 1 from public.cambio_moneda
      where id = (v_detalle->>'cambio_moneda')::uuid
    ) then
      raise exception 'El cambio de moneda del detalle % no existe o no es accesible.', v_indice;
    end if;

    insert into public.detalle_solicitud (
      solicitud_pago, no_factura, fecha_factura, proveedor, concepto,
      referencia_bancaria, total, observaciones, cambio_moneda
    )
    values (
      v_solicitud_id,
      pg_catalog.btrim(v_detalle->>'no_factura'),
      (v_detalle->>'fecha_factura')::date,
      (v_detalle->>'proveedor')::bigint,
      (v_detalle->>'concepto')::bigint,
      v_cuenta_id,
      (v_detalle->>'total')::double precision,
      nullif(pg_catalog.btrim(v_detalle->>'observaciones'), ''),
      (v_detalle->>'cambio_moneda')::uuid
    );
  end loop;

  return v_solicitud_id::text;
end;
$$;

revoke all on function public.crear_solicitud_pago(jsonb) from public, anon;
grant execute on function public.crear_solicitud_pago(jsonb) to authenticated;
