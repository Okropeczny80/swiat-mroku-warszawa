-- Direct character-to-location links, independent of organization membership.
create table if not exists public.location_character_links (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete restrict,
  character_id uuid not null references public.characters(id) on delete restrict,
  relation_label text not null default 'Powiązanie',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_by uuid references auth.users(id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  deletion_reason text
);
create unique index if not exists location_character_links_active_pair_uidx
  on public.location_character_links(location_id, character_id) where deleted_at is null;
create index if not exists location_character_links_location_idx
  on public.location_character_links(location_id) where deleted_at is null;
alter table public.location_character_links enable row level security;
drop policy if exists location_character_links_active_gm_all on public.location_character_links;
create policy location_character_links_active_gm_all on public.location_character_links
  for all to authenticated
  using ((select private.is_active_gm()))
  with check ((select private.is_active_gm()));
drop trigger if exists location_character_links_set_updated_at on public.location_character_links;
create trigger location_character_links_set_updated_at before update on public.location_character_links
  for each row execute function private.set_updated_at();
drop trigger if exists location_character_links_audit on public.location_character_links;
create trigger location_character_links_audit after insert or update or delete on public.location_character_links
  for each row execute function private.write_audit_log();
