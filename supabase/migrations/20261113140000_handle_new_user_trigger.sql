-- AUTH-T-09 / AUTH-FR-04, AUTH-FR-02, AUTH-FR-10, AUTH-NFR-07
-- ADR 0017 (sign-up trigger, atomicity) and its AUTH-T-07 amendment.
--
-- public.handle_new_user() runs inside GoTrue's insert into auth.users, in the
-- same transaction. If it raises, the user insert rolls back, so user, profile,
-- tenant and membership exist together or not at all, also when the public
-- Auth endpoint is called directly (AUTH-FL-01-AC-19).
--
-- Why SECURITY DEFINER: the tables are write-closed (no write grant or policy
-- for authenticated or anon, and GoTrue's role has no rights on them), so only
-- a function owned by postgres can insert. search_path is empty, so every
-- reference is schema-qualified.
--
-- Metadata contract (docs/architecture.md): raw_user_meta_data keys
-- `first_name`, `last_name`, `company_name`, read by name so a later invitation
-- path can branch on other keys without a schema change. Values must be JSON
-- strings; they are trimmed, then checked against the D4 limits (names 1 to
-- 100, company 2 to 100 characters). Validation runs BEFORE any insert so the
-- table CHECKs are only a backstop: their error text includes the failing row.
--
-- Raw GoTrue calls (no X-Supabase-Api-Version header) forward the database
-- error text to the caller, so the only message raised here is fixed and
-- value-free.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  first_name_value text;
  last_name_value text;
  company_name_value text;
  new_tenant_id uuid;
begin
  -- Non-string values (numbers, objects, null) are rejected, not coerced.
  if jsonb_typeof(metadata -> 'first_name') is distinct from 'string'
    or jsonb_typeof(metadata -> 'last_name') is distinct from 'string'
    or jsonb_typeof(metadata -> 'company_name') is distinct from 'string'
  then
    raise exception 'invalid signup metadata' using errcode = '22023';
  end if;

  -- Trim all leading and trailing whitespace (spaces, tabs, newlines).
  first_name_value := regexp_replace(metadata ->> 'first_name', '^\s+|\s+$', '', 'g');
  last_name_value := regexp_replace(metadata ->> 'last_name', '^\s+|\s+$', '', 'g');
  company_name_value := regexp_replace(metadata ->> 'company_name', '^\s+|\s+$', '', 'g');

  if char_length(first_name_value) not between 1 and 100
    or char_length(last_name_value) not between 1 and 100
    or char_length(company_name_value) not between 2 and 100
  then
    raise exception 'invalid signup metadata' using errcode = '22023';
  end if;

  insert into public.profiles (id, first_name, last_name)
  values (new.id, first_name_value, last_name_value);

  insert into public.tenants (name, created_by)
  values (company_name_value, new.id)
  returning id into new_tenant_id;

  insert into public.memberships (tenant_id, user_id)
  values (new_tenant_id, new.id);

  return new;
end;
$$;

-- Only the trigger machinery calls it: no execute for anyone else (the default
-- privileges already strip PUBLIC, anon and authenticated; stated explicitly).
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
