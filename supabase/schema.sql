-- Controladoria Rural | esquema do banco (Supabase / Postgres)
-- Como usar: Supabase > SQL Editor > cole tudo > Run.
-- Cada propriedade é isolada: ninguém enxerga dados de outra propriedade (RLS).

create table if not exists public.propriedades (
  id uuid primary key default gen_random_uuid(),
  nome text not null default 'Minha propriedade',
  saldo_inicial numeric(14,2) not null default 0,
  saldo_data date,
  criado_em timestamptz not null default now()
);

create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  propriedade_id uuid not null references public.propriedades(id) on delete cascade,
  nome text not null default '',
  role text not null default 'dono' check (role in ('dono','gerente','campo')),
  criado_em timestamptz not null default now()
);

create table if not exists public.lancamentos (
  id uuid primary key,
  propriedade_id uuid not null references public.propriedades(id) on delete cascade,
  tipo text not null check (tipo in ('receita','despesa')),
  descricao text not null,
  categoria text not null default 'Outros',
  centro text not null default 'Geral',
  valor numeric(14,2) not null check (valor > 0),
  vencimento date not null,
  pago_em date,
  forma text not null default '',
  contraparte text not null default '',
  grupo uuid,
  parcela_n integer not null default 0,
  parcela_total integer not null default 0,
  obs text not null default '',
  criado_por uuid default auth.uid(),
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists lanc_sync on public.lancamentos (propriedade_id, updated_at);
create index if not exists lanc_venc on public.lancamentos (propriedade_id, vencimento);

-- Funções auxiliares (security definer evita recursão nas políticas)
create or replace function public.minha_propriedade() returns uuid
language sql stable security definer set search_path = public as
$$ select propriedade_id from public.perfis where id = auth.uid() $$;

create or replace function public.meu_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.perfis where id = auth.uid() $$;

-- updated_at sempre vem do servidor (resolve relógio errado no celular)
create or replace function public.carimbo() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists lanc_carimbo on public.lancamentos;
create trigger lanc_carimbo before insert or update on public.lancamentos for each row execute function public.carimbo();

-- Novo usuário: cria a propriedade dele (dono) ou entra numa existente se foi convidado.
-- Convite: ao criar o usuário no painel, preencha "User Metadata" com
--   {"propriedade_id":"<uuid>","role":"campo","nome":"João"}
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as
$$
declare pid uuid; r text; n text;
begin
  n := coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1));
  if (new.raw_user_meta_data->>'propriedade_id') is not null then
    pid := (new.raw_user_meta_data->>'propriedade_id')::uuid;
    r := coalesce(new.raw_user_meta_data->>'role','campo');
    if r not in ('gerente','campo') then r := 'campo'; end if;   -- convite nunca cria dono
    if not exists (select 1 from public.propriedades where id = pid) then
      raise exception 'propriedade do convite não existe';
    end if;
  else
    insert into public.propriedades (nome) values ('Propriedade de ' || n) returning id into pid;
    r := 'dono';
  end if;
  insert into public.perfis (id, propriedade_id, nome, role) values (new.id, pid, n, r);
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.novo_usuario();

-- RLS
alter table public.propriedades enable row level security;
alter table public.perfis enable row level security;
alter table public.lancamentos enable row level security;

drop policy if exists prop_ler on public.propriedades;
create policy prop_ler on public.propriedades for select using (id = public.minha_propriedade());
drop policy if exists prop_editar on public.propriedades;
create policy prop_editar on public.propriedades for update using (id = public.minha_propriedade() and public.meu_role() = 'dono');

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select using (propriedade_id = public.minha_propriedade());

-- Dono e gerente enxergam e lançam tudo. O perfil campo só LANÇA DESPESAS e só enxerga o que ele mesmo lançou.
drop policy if exists lanc_ler on public.lancamentos;
create policy lanc_ler on public.lancamentos for select using (
  propriedade_id = public.minha_propriedade()
  and (public.meu_role() in ('dono','gerente') or criado_por = auth.uid()));
drop policy if exists lanc_inserir on public.lancamentos;
create policy lanc_inserir on public.lancamentos for insert with check (
  propriedade_id = public.minha_propriedade() and criado_por = auth.uid()
  and (public.meu_role() in ('dono','gerente') or (public.meu_role() = 'campo' and tipo = 'despesa' and pago_em is null)));
drop policy if exists lanc_editar on public.lancamentos;
create policy lanc_editar on public.lancamentos for update using (propriedade_id = public.minha_propriedade() and public.meu_role() in ('dono','gerente'))
  with check (propriedade_id = public.minha_propriedade());

-- Nunca apagamos de verdade: a exclusão é "deleted = true", para sincronizar com os aparelhos.
-- Sem política de DELETE = ninguém consegue apagar linhas pela API.
