-- AUTH-T-08 / AUTH-FR-13, AUTH-FR-10, AUTH-FR-09, AUTH-NFR-01, AUTH-NFR-07
-- ADR 0017 (write-closed tables), ADR 0012 (conventions), ADR 0005 and 0019.
--
-- Creates profiles, tenants and memberships, their RLS and grants, and
-- public.is_tenant_member(uuid), the policy template for tenant-owned tables.
--
-- The tables are write-closed: `authenticated` gets SELECT only and `anon`
-- nothing, and no insert/update/delete policy exists. Rows are written only by
-- SECURITY DEFINER functions (handle_new_user, added by the next migration).

-- profiles: one row per auth user. No email (it lives in auth.users).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null
    constraint profiles_first_name_length check (char_length(btrim(first_name)) between 1 and 100),
  last_name text not null
    constraint profiles_last_name_length check (char_length(btrim(last_name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- tenants: a company. No unique on name or slug (spec D-decisions: duplicates
-- are allowed). created_by is nullable so deleting a user keeps the company.
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint tenants_name_length check (char_length(btrim(name)) between 2 and 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- memberships: user belongs to tenant. Composite primary key, no surrogate id
-- and no role yet (a later epic adds role and removes the guard allowlist
-- entries for this table).
create table public.memberships (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- Foreign keys not covered by the primary key's leading column, and the
-- columns the policies and queries filter on.
create index memberships_user_id_idx on public.memberships (user_id);
create index tenants_created_by_idx on public.tenants (created_by);

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger tenants_set_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();

-- Policy template for every tenant-owned table. SECURITY DEFINER so it reads
-- memberships without going through memberships' own RLS (avoids recursion
-- when policies on other tables call it); it only answers a boolean about the
-- caller (auth.uid()), never about another user. search_path is empty, so
-- every reference is schema-qualified.
create function public.is_tenant_member(target_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships
    where tenant_id = target_tenant_id
      and user_id = (select auth.uid())
  );
$$;

-- Default privileges strip PUBLIC/anon/authenticated (ADR 0003); policies run
-- as the calling role, so authenticated needs execute. anon gets none.
revoke all on function public.is_tenant_member(uuid) from public, anon;
grant execute on function public.is_tenant_member(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;

-- Read-only grants: with no write privilege and no write policy, every write
-- by authenticated or anon is denied.
grant select on public.profiles, public.tenants, public.memberships to authenticated;

-- Own row only. Other members' profiles are deliberately not readable in this
-- epic (a company has one member); invitations add that policy.
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

-- Own rows only and non-recursive: does not call is_tenant_member.
create policy memberships_select_own on public.memberships
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy tenants_select_member on public.tenants
  for select to authenticated
  using (public.is_tenant_member(id));
