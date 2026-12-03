-- Organization-to-organization structure and map territories
create table if not exists public.organization_relations (
  id uuid primary key default gen_random_uuid(),
  parent_organization_id uuid not null references public.organizations(id) on delete restrict,
  child_organization_id uuid not null references public.organizations(id) on delete restrict,
  relation_type text not null default 'subordinate',
  relation_label text,
  note text,
  valid_from date,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_by uuid references auth.users(id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  deletion_reason text,
  constraint organization_relations_not_self check (parent_organization_id <> child_organization_id),
  constraint organization_relations_dates check (valid_to is null or valid_from is null or valid_to >= valid_from)
);

create unique index if not exists organization_relations_active_pair_uidx
  on public.organization_relations(parent_organization_id, child_organization_id)
  where deleted_at is null;

create index if not exists organization_relations_child_idx
  on public.organization_relations(child_organization_id) where deleted_at is null;

create table if not exists public.organization_territories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null,
  geometry jsonb not null,
  fill_color text not null default '#913E46',
  border_color text not null default '#C58B82',
  note text,
  valid_from date,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  updated_by uuid references auth.users(id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id),
  deletion_reason text,
  constraint organization_territories_geojson_type check (
    geometry->>'type' in ('Polygon','MultiPolygon')
    and jsonb_typeof(geometry->'coordinates') = 'array'
  ),
  constraint organization_territories_dates check (valid_to is null or valid_from is null or valid_to >= valid_from)
);

create index if not exists organization_territories_org_idx
  on public.organization_territories(organization_id) where deleted_at is null;

alter table public.organization_relations enable row level security;
alter table public.organization_territories enable row level security;

drop policy if exists organization_relations_active_gm_all on public.organization_relations;
create policy organization_relations_active_gm_all on public.organization_relations
  for all to authenticated
  using ((select private.is_active_gm()))
  with check ((select private.is_active_gm()));

drop policy if exists organization_territories_active_gm_all on public.organization_territories;
create policy organization_territories_active_gm_all on public.organization_territories
  for all to authenticated
  using ((select private.is_active_gm()))
  with check ((select private.is_active_gm()));

drop trigger if exists organization_relations_set_updated_at on public.organization_relations;
create trigger organization_relations_set_updated_at before update on public.organization_relations
  for each row execute function private.set_updated_at();
drop trigger if exists organization_relations_audit on public.organization_relations;
create trigger organization_relations_audit after insert or update or delete on public.organization_relations
  for each row execute function private.write_audit_log();

drop trigger if exists organization_territories_set_updated_at on public.organization_territories;
create trigger organization_territories_set_updated_at before update on public.organization_territories
  for each row execute function private.set_updated_at();
drop trigger if exists organization_territories_audit on public.organization_territories;
create trigger organization_territories_audit after insert or update or delete on public.organization_territories
  for each row execute function private.write_audit_log();

create or replace function private.validate_organization_relation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_organization_id = new.child_organization_id then
    raise exception 'Organizacja nie może być własną jednostką nadrzędną.';
  end if;

  if exists (
    with recursive descendants(id) as (
      select new.child_organization_id
      union
      select r.child_organization_id
      from public.organization_relations r
      join descendants d on r.parent_organization_id = d.id
      where r.deleted_at is null and r.id is distinct from new.id
    )
    select 1 from descendants where id = new.parent_organization_id
  ) then
    raise exception 'Ta relacja utworzyłaby cykl w hierarchii organizacji.';
  end if;

  return new;
end;
$$;

drop trigger if exists organization_relations_validate on public.organization_relations;
create trigger organization_relations_validate before insert or update of parent_organization_id, child_organization_id, deleted_at
  on public.organization_relations
  for each row execute function private.validate_organization_relation();
