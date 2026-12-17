begin;

create policy "Recibir avisos globales de solicitudes"
on realtime.messages
for select to authenticated
using (
  (select auth.uid()) is not null
  and (select realtime.topic()) = 'solicitudes-global'
  and extension = 'broadcast'
);

create function public.emitir_solicitud_creada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'solicitud_creada', 'solicitudes-global', true);
  return new;
end;
$$;

revoke all on function public.emitir_solicitud_creada() from public, anon, authenticated;

create trigger notificar_solicitud_creada
after insert on public.solicitud_pago
for each row execute function public.emitir_solicitud_creada();

commit;
