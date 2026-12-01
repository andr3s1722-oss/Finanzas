-- Lo que realmente depositaste en cada bot. Si está, la app lo usa como capital y muestra aparte
-- lo que no viene de las compras (bonos, premios): saldo − depositado − resultado de las compras.
create table if not exists public.bot_capital (
  user_id uuid not null references auth.users(id) on delete cascade,
  bot text not null check (bot in ('hip4', 'predict', 'polymarket', 'kalshi')),
  depositado numeric(14, 2) not null check (depositado >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, bot)
);
alter table public.bot_capital enable row level security;

drop policy if exists "bot_capital_own" on public.bot_capital;
create policy "bot_capital_own" on public.bot_capital
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on table public.bot_capital to authenticated;
