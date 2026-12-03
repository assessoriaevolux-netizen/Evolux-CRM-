-- ════════════════════════════════════════════════════════════════════════════
-- Evolux CRM — Ficha de cadastro (03/12/2026)
-- Rodar no SQL Editor do Supabase. Pode rodar mais de uma vez.
--
-- • O gestor sobe o PDF da ficha da empresa (cada empresa tem a sua).
-- • Qualquer pessoa da empresa abre a ficha, toca no espaço em branco e digita.
-- • Os PDFs ficam numa pasta PRIVADA do Storage ("fichas"), separada por empresa
--   (a ficha preenchida tem CPF, renda etc. — nada é público).
-- • A ficha preenchida guarda só o que foi digitado e onde; o PDF final é montado
--   na hora de baixar, em cima do PDF original da empresa.
-- • Quem vê as fichas preenchidas: quem criou, o líder da equipe e o gestor
--   (mesma regra de visibilidade dos leads). Só quem criou ou o gestor altera/apaga.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ─── Modelos (o PDF em branco de cada empresa) ─────────────────────────────
create table if not exists public.fichas_modelos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  text not null default public.crm_empresa(),
  nome        text not null,
  arquivo     text not null,                 -- caminho no Storage: <empresa>/modelos/<arquivo>.pdf
  paginas     integer not null default 1,
  ativo       boolean not null default true, -- "remover" só esconde: fichas antigas continuam abrindo
  criado_por  uuid not null default auth.uid(),
  criado_em   timestamptz not null default now()
);
create index if not exists fichas_modelos_emp on public.fichas_modelos (empresa_id, criado_em);

alter table public.fichas_modelos enable row level security;
revoke all on public.fichas_modelos from anon;
grant select, insert, update on public.fichas_modelos to authenticated;

drop policy if exists fichas_modelos_ver on public.fichas_modelos;
create policy fichas_modelos_ver on public.fichas_modelos for select to authenticated
  using (empresa_id = (select public.crm_empresa()));

drop policy if exists fichas_modelos_criar on public.fichas_modelos;
create policy fichas_modelos_criar on public.fichas_modelos for insert to authenticated
  with check (empresa_id = (select public.crm_empresa())
              and criado_por = auth.uid()
              and (select public.crm_gestor()));

drop policy if exists fichas_modelos_editar on public.fichas_modelos;
create policy fichas_modelos_editar on public.fichas_modelos for update to authenticated
  using (empresa_id = (select public.crm_empresa()) and (select public.crm_gestor()))
  with check (empresa_id = (select public.crm_empresa()) and (select public.crm_gestor()));

drop trigger if exists crm_bloqueio_suspensa on public.fichas_modelos;
create trigger crm_bloqueio_suspensa before insert or update or delete on public.fichas_modelos
  for each row execute function public.crm_guarda_suspensa();

-- ─── Fichas preenchidas ────────────────────────────────────────────────────
-- campos = [{ "p": página (0..), "x": 0..1, "y": 0..1, "s": tamanho da letra (fração da largura), "t": "texto" }]
create table if not exists public.fichas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    text not null default public.crm_empresa(),
  modelo_id     uuid not null references public.fichas_modelos (id),
  cliente       text not null default '',
  campos        jsonb not null default '[]'::jsonb check (jsonb_typeof(campos) = 'array'),
  criado_por    uuid not null default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists fichas_emp on public.fichas (empresa_id, atualizado_em desc);
create index if not exists fichas_user on public.fichas (criado_por, atualizado_em desc);

alter table public.fichas enable row level security;
revoke all on public.fichas from anon;
grant select, insert, update, delete on public.fichas to authenticated;

drop policy if exists fichas_ver on public.fichas;
create policy fichas_ver on public.fichas for select to authenticated
  using (empresa_id = (select public.crm_empresa())
         and (criado_por::text = any ((select public.crm_visiveis())::text[]) or (select public.crm_gestor())));

drop policy if exists fichas_criar on public.fichas;
create policy fichas_criar on public.fichas for insert to authenticated
  with check (empresa_id = (select public.crm_empresa())
              and criado_por = auth.uid()
              and exists (select 1 from public.fichas_modelos m
                           where m.id = modelo_id and m.empresa_id = (select public.crm_empresa())));

drop policy if exists fichas_editar on public.fichas;
create policy fichas_editar on public.fichas for update to authenticated
  using (empresa_id = (select public.crm_empresa()) and (criado_por = auth.uid() or (select public.crm_gestor())))
  with check (empresa_id = (select public.crm_empresa()));

drop policy if exists fichas_apagar on public.fichas;
create policy fichas_apagar on public.fichas for delete to authenticated
  using (empresa_id = (select public.crm_empresa()) and (criado_por = auth.uid() or (select public.crm_gestor())));

-- Na edição só mudam o nome do cliente e o que foi digitado
create or replace function public.fichas_tg_editar() returns trigger
language plpgsql as $$
begin
  new.empresa_id := old.empresa_id;
  new.modelo_id  := old.modelo_id;
  new.criado_por := old.criado_por;
  new.criado_em  := old.criado_em;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists fichas_editar on public.fichas;
create trigger fichas_editar before update on public.fichas
  for each row execute function public.fichas_tg_editar();

drop trigger if exists crm_bloqueio_suspensa on public.fichas;
create trigger crm_bloqueio_suspensa before insert or update or delete on public.fichas
  for each row execute function public.crm_guarda_suspensa();

-- ─── Pasta PRIVADA no Storage ──────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fichas', 'fichas', false, 15728640, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 15728640, allowed_mime_types = array['application/pdf'];

drop policy if exists fichas_arq_ver on storage.objects;
create policy fichas_arq_ver on storage.objects for select to authenticated
  using (bucket_id = 'fichas'
         and (storage.foldername(name))[1] = (select public.crm_empresa()));

drop policy if exists fichas_arq_enviar on storage.objects;
create policy fichas_arq_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fichas'
              and (storage.foldername(name))[1] = (select public.crm_empresa())
              and (select public.crm_gestor()));

commit;

notify pgrst, 'reload schema';
