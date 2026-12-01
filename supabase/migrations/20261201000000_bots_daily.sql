-- Sección "Bots": cada bot manda una fila por día (hora de Colombia) con su saldo y su resultado.
-- Los bots usan una llave propia (solo se guarda su huella sha256), distinta de la del atajo de Apple Pay.
-- Con esa llave solo se puede escribir en bot_days; leer exige la sesión del dueño (RLS).

create table if not exists public.bot_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.bot_tokens enable row level security;   -- sin políticas: nadie la lee por la API

create table if not exists public.bot_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  bot text not null check (bot in ('hip4', 'predict', 'polymarket', 'kalshi')),
  day date not null,
  saldo_inicio numeric(14, 2),
  saldo_fin numeric(14, 2),
  resultado numeric(14, 2) not null default 0,
  compras integer not null default 0,
  ganadas integer not null default 0,
  perdidas integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, bot, day)
);
alter table public.bot_days enable row level security;

drop policy if exists "bot_days_select_own" on public.bot_days;
create policy "bot_days_select_own" on public.bot_days
  for select to authenticated using (user_id = auth.uid());

grant usage on schema public to authenticated;
grant select on table public.bot_days to authenticated;

-- Crea (o reemplaza) la llave de los bots del usuario con sesión. La llave se muestra una sola vez.
create or replace function public.create_bot_token() returns text
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  raw text;
begin
  if me is null then raise exception 'sin sesión'; end if;
  raw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  delete from public.bot_tokens where user_id = me;
  insert into public.bot_tokens(token_hash, user_id) values (encode(sha256(convert_to(raw, 'UTF8')), 'hex'), me);
  return raw;
end;
$$;
revoke all on function public.create_bot_token() from public;
grant execute on function public.create_bot_token() to authenticated;

create or replace function public.revoke_bot_token() returns void
language sql security definer set search_path = public
as $$ delete from public.bot_tokens where user_id = auth.uid(); $$;
revoke all on function public.revoke_bot_token() from public;
grant execute on function public.revoke_bot_token() to authenticated;

-- Para crear la llave desde el editor SQL de Supabase (allí no hay sesión de usuario). No se expone por la API.
create or replace function public.admin_create_bot_token(owner_email text) returns text
language plpgsql security definer set search_path = public
as $$
declare
  owner_id uuid;
  raw text;
begin
  select id into owner_id from auth.users where lower(email) = lower(trim(owner_email));
  if owner_id is null then raise exception 'no existe un usuario con ese correo'; end if;
  raw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  delete from public.bot_tokens where user_id = owner_id;
  insert into public.bot_tokens(token_hash, user_id) values (encode(sha256(convert_to(raw, 'UTF8')), 'hex'), owner_id);
  return raw;
end;
$$;
revoke all on function public.admin_create_bot_token(text) from public, anon, authenticated;

-- Lo que llaman los bots al cerrar cada día. Si no traen saldo inicial se toma el saldo final del día anterior.
create or replace function public.report_bot_day(
  token text,
  bot text,
  day date,
  saldo_inicio numeric default null,
  saldo_fin numeric default null,
  resultado numeric default 0,
  compras integer default 0,
  ganadas integer default 0,
  perdidas integer default 0
) returns boolean
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  owner_id uuid;
  clean_bot text := lower(trim(coalesce(report_bot_day.bot, '')));
  start_value numeric := report_bot_day.saldo_inicio;
begin
  if length(coalesce(report_bot_day.token, '')) < 32 then return false; end if;
  if clean_bot not in ('hip4', 'predict', 'polymarket', 'kalshi') then return false; end if;
  if report_bot_day.day is null or report_bot_day.day < date '2025-01-01' or report_bot_day.day > (now() at time zone 'America/Bogota')::date + 1 then return false; end if;
  if abs(coalesce(report_bot_day.saldo_fin, 0)) > 1e9 or abs(coalesce(start_value, 0)) > 1e9 or abs(coalesce(report_bot_day.resultado, 0)) > 1e9 then return false; end if;
  if least(coalesce(report_bot_day.compras, 0), coalesce(report_bot_day.ganadas, 0), coalesce(report_bot_day.perdidas, 0)) < 0 or coalesce(report_bot_day.compras, 0) > 100000 then return false; end if;

  select t.user_id into owner_id from public.bot_tokens t
  where t.token_hash = encode(sha256(convert_to(report_bot_day.token, 'UTF8')), 'hex');
  if owner_id is null then return false; end if;

  if start_value is null then
    select d.saldo_fin into start_value from public.bot_days d
    where d.user_id = owner_id and d.bot = clean_bot and d.day < report_bot_day.day and d.saldo_fin is not null
    order by d.day desc limit 1;
  end if;

  insert into public.bot_days as b(user_id, bot, day, saldo_inicio, saldo_fin, resultado, compras, ganadas, perdidas, updated_at)
  values (owner_id, clean_bot, report_bot_day.day, start_value, report_bot_day.saldo_fin, coalesce(report_bot_day.resultado, 0),
          coalesce(report_bot_day.compras, 0), coalesce(report_bot_day.ganadas, 0), coalesce(report_bot_day.perdidas, 0), now())
  on conflict (user_id, bot, day) do update set
    saldo_inicio = coalesce(excluded.saldo_inicio, b.saldo_inicio),
    saldo_fin = coalesce(excluded.saldo_fin, b.saldo_fin),
    resultado = excluded.resultado,
    compras = excluded.compras,
    ganadas = excluded.ganadas,
    perdidas = excluded.perdidas,
    updated_at = now();
  return true;
end;
$$;
revoke all on function public.report_bot_day(text, text, date, numeric, numeric, numeric, integer, integer, integer) from public;
grant execute on function public.report_bot_day(text, text, date, numeric, numeric, numeric, integer, integer, integer) to anon, authenticated;
