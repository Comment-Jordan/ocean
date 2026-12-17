begin;

do $$
begin
  if (
    select count(*)
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('solicitud_pago', 'usuario_departamento', 'departamento', 'estatus_solicitud')
      and c.relrowsecurity
  ) <> 4 then
    raise exception 'Activa y revisa RLS en solicitud_pago, usuario_departamento, departamento y estatus_solicitud antes de continuar.';
  end if;
end;
$$;

create table public.solicitud_perfil_correo (
  usuario uuid primary key references auth.users (id) on delete cascade,
  correo text
);

alter table public.solicitud_perfil_correo enable row level security;

create policy "Ver correos de solicitantes visibles"
on public.solicitud_perfil_correo for select to authenticated
using (
  exists (
    select 1 from public.solicitud_pago s
    where s."createdBy" = solicitud_perfil_correo.usuario
  )
);

revoke all on public.solicitud_perfil_correo from public, anon, authenticated;
grant select (usuario, correo) on public.solicitud_perfil_correo to authenticated;

create function public.sincronizar_solicitud_perfil_correo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.solicitud_perfil_correo (usuario, correo)
  values (new.id, new.email)
  on conflict (usuario) do update set correo = excluded.correo;
  return new;
end;
$$;

revoke all on function public.sincronizar_solicitud_perfil_correo() from public, anon, authenticated;

create trigger sincronizar_solicitud_perfil_correo
after insert or update of email on auth.users
for each row execute function public.sincronizar_solicitud_perfil_correo();

insert into public.solicitud_perfil_correo (usuario, correo)
select id, email from auth.users;

create policy "Ver departamentos de solicitantes visibles"
on public.usuario_departamento for select to authenticated
using (
  exists (
    select 1 from public.solicitud_pago s
    where s."createdBy" = usuario_departamento.usuario
  )
);

create policy "Ver nombres de departamentos visibles"
on public.departamento for select to authenticated
using (
  exists (
    select 1 from public.usuario_departamento ud
    where ud.departamento = departamento.id
  )
);

create policy "Ver estatus de solicitudes visibles"
on public.estatus_solicitud for select to authenticated
using (
  exists (
    select 1 from public.solicitud_pago s
    where s.estatus_solicitud = estatus_solicitud.id::text
  )
);

grant select (id, "createdBy", estatus_solicitud) on public.solicitud_pago to authenticated;
grant select (id, usuario, departamento) on public.usuario_departamento to authenticated;
grant select (id, nombre) on public.departamento to authenticated;
grant select (id, nombre) on public.estatus_solicitud to authenticated;

create function public.datos_lista_solicitudes(p_ids bigint[])
returns table (id bigint, correo text, departamento text, estatus text)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, perfil.correo, dep.nombre, est.nombre
  from public.solicitud_pago s
  left join public.solicitud_perfil_correo perfil on perfil.usuario = s."createdBy"
  left join lateral (
    select ud.departamento
    from public.usuario_departamento ud
    where ud.usuario = s."createdBy"
    order by ud.id desc
    limit 1
  ) ultimo on true
  left join public.departamento dep on dep.id = ultimo.departamento
  left join public.estatus_solicitud est on est.id::text = s.estatus_solicitud
  where s.id = any(p_ids);
$$;

revoke all on function public.datos_lista_solicitudes(bigint[]) from public, anon;
grant execute on function public.datos_lista_solicitudes(bigint[]) to authenticated;

commit;
