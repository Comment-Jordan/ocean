begin;

do $$
begin
  if (
    select count(*)
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_roles r on r.rolname = current_user
    where n.nspname = 'public'
      and c.relname in ('solicitud_pago', 'detalle_solicitud', 'usuario_departamento', 'departamento')
      and c.relkind in ('r', 'p')
      and pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT')
      and (r.rolsuper or r.rolbypassrls or (c.relowner = r.oid and not c.relforcerowsecurity))
  ) <> 4 then
    raise exception 'La migración debe ejecutarse con un rol que pueda leer todas las filas de las cuatro tablas del dashboard, sin restricciones RLS.';
  end if;
end;
$$;

create function public.dashboard_solicitudes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para consultar el dashboard.' using errcode = '42501';
  end if;

  with solicitudes as (
    select s.id, s.created_at, s.estatus_solicitud, dep.id as departamento_id, dep.nombre as departamento
    from public.solicitud_pago s
    left join lateral (
      select ud.departamento
      from public.usuario_departamento ud
      where ud.usuario = s."createdBy"
      order by ud.id desc
      limit 1
    ) ultimo on true
    left join public.departamento dep on dep.id = ultimo.departamento
  ),
  importes as (
    select s.departamento_id, s.departamento, d.cambio_moneda, d.total,
      d.total is not null and d.total::text not in ('NaN', 'Infinity', '-Infinity') as total_valido
    from solicitudes s
    join public.detalle_solicitud d on d.solicitud_pago = s.id
    where s.estatus_solicitud = '2'
  ),
  por_departamento as (
    select s.departamento_id, s.departamento, count(*) as cantidad
    from solicitudes s
    group by s.departamento_id, s.departamento
  ),
  costo_departamento as (
    select i.departamento_id, i.departamento,
      coalesce(sum(case when i.cambio_moneda = 1 and i.total_valido then i.total::numeric end), 0) as mxn,
      coalesce(sum(case when i.cambio_moneda = 2 and i.total_valido then i.total::numeric end), 0) as usd
    from importes i
    group by i.departamento_id, i.departamento
  ),
  por_mes as (
    select pg_catalog.to_char(s.created_at, 'YYYY-MM') as mes, count(*) as cantidad
    from solicitudes s
    group by pg_catalog.to_char(s.created_at, 'YYYY-MM')
  )
  select pg_catalog.jsonb_build_object(
    'total', (select count(*) from solicitudes),
    'autorizadas', (select count(*) from solicitudes where estatus_solicitud = '2'),
    'mxn', (select coalesce(sum(mxn), 0) from costo_departamento),
    'usd', (select coalesce(sum(usd), 0) from costo_departamento),
    'monedas_desconocidas', (select count(*) from importes where cambio_moneda is null or cambio_moneda not in (1, 2)),
    'importes_invalidos', (select count(*) from importes where not total_valido),
    'autorizadas_sin_detalles', (
      select count(*) from solicitudes s
      where s.estatus_solicitud = '2'
        and not exists (select 1 from public.detalle_solicitud d where d.solicitud_pago = s.id)
    ),
    'departamentos', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', d.departamento_id, 'nombre', d.departamento, 'cantidad', d.cantidad,
        'mxn', coalesce(c.mxn, 0), 'usd', coalesce(c.usd, 0)
      ) order by d.cantidad desc, d.departamento nulls last, d.departamento_id)
      from por_departamento d
      left join costo_departamento c on c.departamento_id is not distinct from d.departamento_id
    ), '[]'::jsonb),
    'meses', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('mes', m.mes, 'cantidad', m.cantidad) order by m.mes)
      from por_mes m
    ), '[]'::jsonb)
  ) into resultado;

  return resultado;
end;
$$;

revoke all on function public.dashboard_solicitudes() from public, anon, authenticated;
grant execute on function public.dashboard_solicitudes() to authenticated;

commit;
