begin;

do $$
begin
  if (
    select pg_catalog.count(*)
    from pg_catalog.pg_class as c
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('solicitud_pago', 'detalle_solicitud', 'cuenta_bancaria')
      and c.relrowsecurity
  ) <> 3 then
    raise exception 'Activa y revisa RLS en solicitud_pago, detalle_solicitud y cuenta_bancaria antes de conceder lectura.';
  end if;
end;
$$;

create policy "Ver detalles de solicitudes propias"
on public.detalle_solicitud
for select to authenticated
using (
  exists (
    select 1
    from public.solicitud_pago as s
    where s.id = detalle_solicitud.solicitud_pago
      and s."createdBy" = (select auth.uid())
  )
);

grant select (
  id, solicitud_pago, no_factura, fecha_factura, proveedor, concepto,
  referencia_bancaria, total, observaciones, cambio_moneda
) on public.detalle_solicitud to authenticated;

create policy "Ver cuentas de solicitudes propias"
on public.cuenta_bancaria
for select to authenticated
using (
  exists (
    select 1
    from public.detalle_solicitud as d
    join public.solicitud_pago as s on s.id = d.solicitud_pago
    where d.referencia_bancaria = cuenta_bancaria.id
      and s."createdBy" = (select auth.uid())
  )
);

grant select (id, banco) on public.cuenta_bancaria to authenticated;

commit;
