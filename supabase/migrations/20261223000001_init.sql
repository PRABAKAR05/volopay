-- QuoteFlow initial schema
-- Currency: INR only. All monetary values are stored as integer paise (minor units).
-- Business timezone: Asia/Kolkata. Event/expiry/payment dates are DATE; timestamps are TIMESTAMPTZ.

create extension if not exists pgcrypto with schema extensions;

create type public.quotation_status as enum ('DRAFT', 'PUBLISHED', 'ACCEPTED', 'EXPIRED', 'CANCELLED');
create type public.booking_status as enum ('CONFIRMED', 'CANCELLED');

create sequence public.quote_number_seq;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.india_today()
returns date
language sql
stable
set search_path = public, pg_temp
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  business_name text not null check (char_length(btrim(business_name)) between 1 and 120),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  email text not null check (char_length(email) between 3 and 320),
  mcp_token_hash text unique,
  mcp_token_last4 text,
  mcp_token_created_at timestamptz,
  mcp_last_used_at timestamptz,
  mcp_last_tool text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_mcp_hash_format check (mcp_token_hash is null or mcp_token_hash ~ '^[0-9a-f]{64}$'),
  constraint profiles_mcp_last4_format check (mcp_token_last4 is null or mcp_token_last4 ~ '^[A-Za-z0-9_-]{4}$'),
  constraint profiles_mcp_fields_consistent check (
    (mcp_token_hash is null and mcp_token_last4 is null and mcp_token_created_at is null)
    or (mcp_token_hash is not null and mcp_token_last4 is not null and mcp_token_created_at is not null)
  )
);

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  quote_number text not null unique default (
    'QF-' || to_char((now() at time zone 'Asia/Kolkata'), 'YYMM') || '-' ||
    lpad(nextval('public.quote_number_seq')::text, 4, '0')
  ),
  client_name text not null check (char_length(btrim(client_name)) between 1 and 120),
  client_contact text check (client_contact is null or char_length(client_contact) <= 160),
  event_name text not null check (char_length(btrim(event_name)) between 1 and 160),
  event_date date not null,
  event_venue text not null check (char_length(btrim(event_venue)) between 1 and 240),
  status public.quotation_status not null default 'DRAFT',
  discount_percentage numeric(5, 2) not null default 0 check (discount_percentage between 0 and 100),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  advance_percentage numeric(5, 2) not null default 0 check (advance_percentage between 0 and 100),
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_amount_minor bigint not null default 0 check (discount_amount_minor >= 0),
  taxable_amount_minor bigint not null default 0 check (taxable_amount_minor >= 0),
  tax_amount_minor bigint not null default 0 check (tax_amount_minor >= 0),
  grand_total_minor bigint not null default 0 check (grand_total_minor >= 0),
  required_advance_minor bigint not null default 0 check (required_advance_minor >= 0),
  currency char(3) not null default 'INR' check (currency = 'INR'),
  payment_terms text not null default 'Payment terms as agreed.' check (char_length(payment_terms) <= 2000),
  notes text check (notes is null or char_length(notes) <= 2000),
  expiry_date date not null,
  public_token text unique check (public_token is null or public_token ~ '^[0-9a-f]{64}$'),
  published_snapshot jsonb check (published_snapshot is null or jsonb_typeof(published_snapshot) = 'object'),
  published_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'claude_mcp')),
  accepted_at timestamptz,
  accepted_by_name text check (accepted_by_name is null or char_length(btrim(accepted_by_name)) between 1 and 120),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quotations_owner_id_id_key unique (id, owner_id),
  constraint quotations_snapshot_has_token check (
    (status = 'DRAFT' and public_token is null and published_snapshot is null and published_at is null)
    or (status = 'PUBLISHED' and public_token is not null and published_snapshot is not null and published_at is not null and accepted_at is null)
    or (status = 'ACCEPTED' and public_token is not null and published_snapshot is not null and published_at is not null and accepted_at is not null and accepted_by_name is not null)
    or (status = 'EXPIRED' and public_token is not null and published_snapshot is not null and published_at is not null and accepted_at is null)
    or (status = 'CANCELLED' and public_token is null and published_snapshot is null and published_at is null and accepted_at is null and accepted_by_name is null)
    or (status = 'CANCELLED' and public_token is not null and published_snapshot is not null and published_at is not null)
  )
);

create index quotations_owner_created_idx on public.quotations (owner_id, created_at desc);
create index quotations_owner_status_idx on public.quotations (owner_id, status);
create index quotations_owner_event_date_idx on public.quotations (owner_id, event_date);

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  description text not null check (char_length(btrim(description)) between 1 and 300),
  quantity numeric(12, 2) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index quotation_items_quotation_idx on public.quotation_items (quotation_id, sort_order);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  quotation_id uuid not null references public.quotations (id) on delete restrict,
  event_date date not null,
  event_name text not null,
  status public.booking_status not null default 'CONFIRMED',
  confirmed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_quotation_id_key unique (quotation_id),
  constraint bookings_owner_quotation_fk foreign key (quotation_id, owner_id)
    references public.quotations (id, owner_id) on delete restrict,
  constraint bookings_cancelled_consistency check (
    (status = 'CONFIRMED' and cancelled_at is null)
    or (status = 'CANCELLED' and cancelled_at is not null)
  )
);

-- The database is the final authority for the one-confirmed-event-per-date rule.
create unique index bookings_owner_event_date_confirmed_unique
  on public.bookings (owner_id, event_date)
  where status = 'CONFIRMED';

create index bookings_owner_date_idx on public.bookings (owner_id, event_date);
create index bookings_owner_status_idx on public.bookings (owner_id, status);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  quotation_id uuid not null references public.quotations (id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  payment_date date not null default public.india_today(),
  payment_method text not null check (payment_method in ('UPI', 'BANK_TRANSFER', 'CASH', 'CARD', 'CHEQUE', 'OTHER')),
  reference_note text check (reference_note is null or char_length(reference_note) <= 300),
  created_at timestamptz not null default now(),
  constraint payments_owner_quotation_fk foreign key (quotation_id, owner_id)
    references public.quotations (id, owner_id) on delete restrict
);

create index payments_quotation_idx on public.payments (quotation_id, payment_date desc);
create index payments_owner_idx on public.payments (owner_id, created_at desc);

create table public.rate_limits (
  bucket_key text not null,
  window_start timestamptz not null,
  count integer not null check (count >= 0),
  primary key (bucket_key, window_start)
);

create index rate_limits_window_idx on public.rate_limits (window_start);

-- ---------------------------------------------------------------------------
-- Updated-at triggers
-- ---------------------------------------------------------------------------

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Quotation lifecycle and immutability
-- ---------------------------------------------------------------------------

create or replace function public.enforce_quotation_lifecycle()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Allowed status transitions. Same-status updates are not transitions.
  if new.status is distinct from old.status then
    if not (
      (old.status = 'DRAFT' and new.status in ('PUBLISHED', 'CANCELLED'))
      or (old.status = 'PUBLISHED' and new.status in ('DRAFT', 'ACCEPTED', 'EXPIRED', 'CANCELLED'))
      or (old.status = 'ACCEPTED' and new.status = 'CANCELLED')
    ) then
      raise exception 'INVALID_STATUS_TRANSITION:%->%', old.status, new.status using errcode = 'P0001';
    end if;
  end if;

  if old.status = 'DRAFT' then
    if new.status = 'DRAFT' then
      if new.public_token is not null or new.published_snapshot is not null or new.published_at is not null
         or new.accepted_at is not null or new.accepted_by_name is not null or new.cancelled_at is not null then
        raise exception 'QUOTATION_STATE_INVALID' using errcode = 'P0001';
      end if;
    elsif new.status = 'PUBLISHED' then
      if new.public_token is null or new.published_snapshot is null or new.published_at is null
         or new.accepted_at is not null or new.accepted_by_name is not null or new.cancelled_at is not null then
        raise exception 'QUOTATION_PUBLISH_FIELDS_MISSING' using errcode = 'P0001';
      end if;
    elsif new.status = 'CANCELLED' then
      if new.cancelled_at is null or new.public_token is not null or new.published_snapshot is not null then
        raise exception 'QUOTATION_CANCEL_FIELDS_INVALID' using errcode = 'P0001';
      end if;
    end if;

  elsif old.status = 'PUBLISHED' then
    -- Published content is frozen. Only lifecycle fields may move.
    if new.owner_id is distinct from old.owner_id
       or new.quote_number is distinct from old.quote_number
       or new.client_name is distinct from old.client_name
       or new.client_contact is distinct from old.client_contact
       or new.event_name is distinct from old.event_name
       or new.event_date is distinct from old.event_date
       or new.event_venue is distinct from old.event_venue
       or new.discount_percentage is distinct from old.discount_percentage
       or new.tax_rate is distinct from old.tax_rate
       or new.advance_percentage is distinct from old.advance_percentage
       or new.subtotal_minor is distinct from old.subtotal_minor
       or new.discount_amount_minor is distinct from old.discount_amount_minor
       or new.taxable_amount_minor is distinct from old.taxable_amount_minor
       or new.tax_amount_minor is distinct from old.tax_amount_minor
       or new.grand_total_minor is distinct from old.grand_total_minor
       or new.required_advance_minor is distinct from old.required_advance_minor
       or new.currency is distinct from old.currency
       or new.payment_terms is distinct from old.payment_terms
       or new.notes is distinct from old.notes
       or new.expiry_date is distinct from old.expiry_date
       or new.source is distinct from old.source then
      raise exception 'QUOTATION_LOCKED' using errcode = 'P0001';
    end if;

    if new.status = 'DRAFT' then
      -- Revoking a published link. The old link and snapshot are discarded.
      if new.public_token is not null or new.published_snapshot is not null or new.published_at is not null
         or new.accepted_at is not null or new.accepted_by_name is not null or new.cancelled_at is not null then
        raise exception 'QUOTATION_REVOKE_FIELDS_INVALID' using errcode = 'P0001';
      end if;
    else
      -- Snapshot and token cannot be swapped while live, accepted, expired or cancelled.
      if new.public_token is distinct from old.public_token
         or new.published_snapshot is distinct from old.published_snapshot
         or new.published_at is distinct from old.published_at then
        raise exception 'QUOTATION_SNAPSHOT_IMMUTABLE' using errcode = 'P0001';
      end if;

      if new.status = 'ACCEPTED' then
        if new.accepted_at is null or new.accepted_by_name is null or new.cancelled_at is not null then
          raise exception 'QUOTATION_ACCEPT_FIELDS_INVALID' using errcode = 'P0001';
        end if;
      elsif new.status = 'EXPIRED' then
        if new.accepted_at is not null or new.accepted_by_name is not null or new.cancelled_at is not null then
          raise exception 'QUOTATION_EXPIRE_FIELDS_INVALID' using errcode = 'P0001';
        end if;
      elsif new.status = 'CANCELLED' then
        if new.cancelled_at is null or new.accepted_at is not null or new.accepted_by_name is not null then
          raise exception 'QUOTATION_CANCEL_FIELDS_INVALID' using errcode = 'P0001';
        end if;
      end if;
    end if;

  elsif old.status = 'ACCEPTED' then
    -- Accepted content, snapshot, acceptance record and token are read-only.
    if new.owner_id is distinct from old.owner_id
       or new.quote_number is distinct from old.quote_number
       or new.client_name is distinct from old.client_name
       or new.client_contact is distinct from old.client_contact
       or new.event_name is distinct from old.event_name
       or new.event_date is distinct from old.event_date
       or new.event_venue is distinct from old.event_venue
       or new.discount_percentage is distinct from old.discount_percentage
       or new.tax_rate is distinct from old.tax_rate
       or new.advance_percentage is distinct from old.advance_percentage
       or new.subtotal_minor is distinct from old.subtotal_minor
       or new.discount_amount_minor is distinct from old.discount_amount_minor
       or new.taxable_amount_minor is distinct from old.taxable_amount_minor
       or new.tax_amount_minor is distinct from old.tax_amount_minor
       or new.grand_total_minor is distinct from old.grand_total_minor
       or new.required_advance_minor is distinct from old.required_advance_minor
       or new.currency is distinct from old.currency
       or new.payment_terms is distinct from old.payment_terms
       or new.notes is distinct from old.notes
       or new.expiry_date is distinct from old.expiry_date
       or new.source is distinct from old.source
       or new.public_token is distinct from old.public_token
       or new.published_snapshot is distinct from old.published_snapshot
       or new.published_at is distinct from old.published_at
       or new.accepted_at is distinct from old.accepted_at
       or new.accepted_by_name is distinct from old.accepted_by_name then
      raise exception 'ACCEPTED_QUOTATION_READ_ONLY' using errcode = 'P0001';
    end if;
    if new.status = 'CANCELLED' and new.cancelled_at is null then
      raise exception 'QUOTATION_CANCEL_FIELDS_INVALID' using errcode = 'P0001';
    end if;

  else
    -- EXPIRED and CANCELLED quotations are terminal and read-only.
    if new.owner_id is distinct from old.owner_id
       or new.quote_number is distinct from old.quote_number
       or new.client_name is distinct from old.client_name
       or new.client_contact is distinct from old.client_contact
       or new.event_name is distinct from old.event_name
       or new.event_date is distinct from old.event_date
       or new.event_venue is distinct from old.event_venue
       or new.discount_percentage is distinct from old.discount_percentage
       or new.tax_rate is distinct from old.tax_rate
       or new.advance_percentage is distinct from old.advance_percentage
       or new.subtotal_minor is distinct from old.subtotal_minor
       or new.discount_amount_minor is distinct from old.discount_amount_minor
       or new.taxable_amount_minor is distinct from old.taxable_amount_minor
       or new.tax_amount_minor is distinct from old.tax_amount_minor
       or new.grand_total_minor is distinct from old.grand_total_minor
       or new.required_advance_minor is distinct from old.required_advance_minor
       or new.currency is distinct from old.currency
       or new.payment_terms is distinct from old.payment_terms
       or new.notes is distinct from old.notes
       or new.expiry_date is distinct from old.expiry_date
       or new.source is distinct from old.source
       or new.public_token is distinct from old.public_token
       or new.published_snapshot is distinct from old.published_snapshot
       or new.published_at is distinct from old.published_at
       or new.accepted_at is distinct from old.accepted_at
       or new.accepted_by_name is distinct from old.accepted_by_name
       or new.cancelled_at is distinct from old.cancelled_at then
      raise exception 'QUOTATION_READ_ONLY' using errcode = 'P0001';
    end if;
  end if;

  new.updated_at = now();
  return new;
end;
$$;

create trigger quotations_lifecycle
  before update on public.quotations
  for each row execute function public.enforce_quotation_lifecycle();

create or replace function public.protect_quotation_items()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_quotation_id uuid;
  v_status public.quotation_status;
begin
  if tg_op = 'DELETE' then
    v_quotation_id := old.quotation_id;
  else
    v_quotation_id := new.quotation_id;
  end if;

  select status into v_status
  from public.quotations
  where id = v_quotation_id
  for update;

  if v_status is null then
    raise exception 'QUOTATION_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_status <> 'DRAFT' then
    raise exception 'QUOTATION_LOCKED' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' and new.quotation_id is distinct from old.quotation_id then
    raise exception 'ITEM_QUOTATION_IMMUTABLE' using errcode = 'P0001';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger quotation_items_protect
  before insert or update or delete on public.quotation_items
  for each row execute function public.protect_quotation_items();

-- ---------------------------------------------------------------------------
-- Auth: create a profile for each new auth user (idempotent)
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name, business_name, email)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Business owner'
    ),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'business_name'), ''), 'My Business'),
    coalesce(new.email, new.id::text || '@users.local')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security: owners can read only their own rows.
-- All writes happen through server-authorized, security-definer functions.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_items enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.rate_limits enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy quotations_select_own on public.quotations
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy quotation_items_select_own on public.quotation_items
  for select to authenticated
  using (
    exists (
      select 1 from public.quotations q
      where q.id = quotation_items.quotation_id
        and q.owner_id = (select auth.uid())
    )
  );

create policy bookings_select_own on public.bookings
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy payments_select_own on public.payments
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- Remove default table privileges and grant read-only access to owners.
revoke all on public.profiles, public.quotations, public.quotation_items, public.bookings, public.payments, public.rate_limits from anon, authenticated;
grant select (id, business_name, full_name, email, mcp_token_last4, mcp_token_created_at, mcp_last_used_at, mcp_last_tool, created_at, updated_at) on public.profiles to authenticated;
grant select on public.quotations, public.quotation_items, public.bookings, public.payments to authenticated;

revoke all on sequence public.quote_number_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: create draft quotation + items (service_role only; called after server auth)
-- ---------------------------------------------------------------------------

create or replace function public.create_quotation_for_owner(p_owner_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid;
  v_number text;
  v_item jsonb;
  v_pos integer := 0;
begin
  if p_owner_id is null then
    raise exception 'OWNER_REQUIRED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_owner_id) then
    raise exception 'OWNER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'items') < 1 then
    raise exception 'ITEMS_REQUIRED' using errcode = 'P0001';
  end if;
  if (p_payload ->> 'event_date')::date < public.india_today() then
    raise exception 'INVALID_EVENT_DATE' using errcode = 'P0001';
  end if;
  if (p_payload ->> 'expiry_date')::date < public.india_today() then
    raise exception 'INVALID_EXPIRY_DATE' using errcode = 'P0001';
  end if;

  insert into public.quotations (
    owner_id, client_name, client_contact, event_name, event_date, event_venue,
    discount_percentage, tax_rate, advance_percentage,
    subtotal_minor, discount_amount_minor, taxable_amount_minor, tax_amount_minor,
    grand_total_minor, required_advance_minor,
    payment_terms, notes, expiry_date, source
  ) values (
    p_owner_id,
    p_payload ->> 'client_name',
    nullif(btrim(coalesce(p_payload ->> 'client_contact', '')), ''),
    p_payload ->> 'event_name',
    (p_payload ->> 'event_date')::date,
    p_payload ->> 'event_venue',
    (p_payload ->> 'discount_percentage')::numeric,
    (p_payload ->> 'tax_rate')::numeric,
    (p_payload ->> 'advance_percentage')::numeric,
    (p_payload ->> 'subtotal_minor')::bigint,
    (p_payload ->> 'discount_amount_minor')::bigint,
    (p_payload ->> 'taxable_amount_minor')::bigint,
    (p_payload ->> 'tax_amount_minor')::bigint,
    (p_payload ->> 'grand_total_minor')::bigint,
    (p_payload ->> 'required_advance_minor')::bigint,
    p_payload ->> 'payment_terms',
    nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
    (p_payload ->> 'expiry_date')::date,
    coalesce(p_payload ->> 'source', 'manual')
  )
  returning id, quote_number into v_id, v_number;

  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    insert into public.quotation_items (quotation_id, description, quantity, unit_price_minor, sort_order)
    values (
      v_id,
      v_item ->> 'description',
      (v_item ->> 'quantity')::numeric,
      (v_item ->> 'unit_price_minor')::bigint,
      v_pos
    );
    v_pos := v_pos + 1;
  end loop;

  return jsonb_build_object('id', v_id, 'quote_number', v_number);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: replace a draft quotation and its items atomically
-- ---------------------------------------------------------------------------

create or replace function public.update_quotation_draft(p_owner_id uuid, p_quotation_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_item jsonb;
  v_pos integer := 0;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'QUOTATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'DRAFT' then
    raise exception 'QUOTATION_LOCKED' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array'
     or jsonb_array_length(p_payload -> 'items') < 1 then
    raise exception 'ITEMS_REQUIRED' using errcode = 'P0001';
  end if;
  if (p_payload ->> 'event_date')::date < public.india_today() then
    raise exception 'INVALID_EVENT_DATE' using errcode = 'P0001';
  end if;
  if (p_payload ->> 'expiry_date')::date < public.india_today() then
    raise exception 'INVALID_EXPIRY_DATE' using errcode = 'P0001';
  end if;

  update public.quotations set
    client_name = p_payload ->> 'client_name',
    client_contact = nullif(btrim(coalesce(p_payload ->> 'client_contact', '')), ''),
    event_name = p_payload ->> 'event_name',
    event_date = (p_payload ->> 'event_date')::date,
    event_venue = p_payload ->> 'event_venue',
    discount_percentage = (p_payload ->> 'discount_percentage')::numeric,
    tax_rate = (p_payload ->> 'tax_rate')::numeric,
    advance_percentage = (p_payload ->> 'advance_percentage')::numeric,
    subtotal_minor = (p_payload ->> 'subtotal_minor')::bigint,
    discount_amount_minor = (p_payload ->> 'discount_amount_minor')::bigint,
    taxable_amount_minor = (p_payload ->> 'taxable_amount_minor')::bigint,
    tax_amount_minor = (p_payload ->> 'tax_amount_minor')::bigint,
    grand_total_minor = (p_payload ->> 'grand_total_minor')::bigint,
    required_advance_minor = (p_payload ->> 'required_advance_minor')::bigint,
    payment_terms = p_payload ->> 'payment_terms',
    notes = nullif(btrim(coalesce(p_payload ->> 'notes', '')), ''),
    expiry_date = (p_payload ->> 'expiry_date')::date
  where id = v_q.id and owner_id = p_owner_id;

  delete from public.quotation_items where quotation_id = v_q.id;

  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    insert into public.quotation_items (quotation_id, description, quantity, unit_price_minor, sort_order)
    values (
      v_q.id,
      v_item ->> 'description',
      (v_item ->> 'quantity')::numeric,
      (v_item ->> 'unit_price_minor')::bigint,
      v_pos
    );
    v_pos := v_pos + 1;
  end loop;

  return jsonb_build_object('id', v_q.id, 'quote_number', v_q.quote_number);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: publish draft -> PUBLISHED with a fresh token and immutable snapshot
-- ---------------------------------------------------------------------------

create or replace function public.publish_quotation(p_owner_id uuid, p_quotation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_token text;
  v_snapshot jsonb;
  v_items jsonb;
  v_business text;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'QUOTATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'DRAFT' then
    raise exception 'ONLY_DRAFTS_CAN_BE_PUBLISHED' using errcode = 'P0001';
  end if;
  if v_q.expiry_date < public.india_today() then
    raise exception 'QUOTATION_EXPIRED_CANNOT_PUBLISH' using errcode = 'P0001';
  end if;
  if v_q.event_date < public.india_today() then
    raise exception 'EVENT_DATE_PASSED' using errcode = 'P0001';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'description', i.description,
        'quantity', i.quantity,
        'unit_price_minor', i.unit_price_minor
      ) order by i.sort_order, i.id
    ),
    '[]'::jsonb
  ) into v_items
  from public.quotation_items i
  where i.quotation_id = v_q.id;

  if jsonb_array_length(v_items) = 0 then
    raise exception 'QUOTATION_HAS_NO_ITEMS' using errcode = 'P0001';
  end if;

  select business_name into v_business from public.profiles where id = p_owner_id;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_snapshot := jsonb_build_object(
    'quote_number', v_q.quote_number,
    'business_name', v_business,
    'client_name', v_q.client_name,
    'client_contact', v_q.client_contact,
    'event_name', v_q.event_name,
    'event_date', v_q.event_date,
    'event_venue', v_q.event_venue,
    'currency', 'INR',
    'items', v_items,
    'discount_percentage', v_q.discount_percentage,
    'tax_rate', v_q.tax_rate,
    'advance_percentage', v_q.advance_percentage,
    'subtotal_minor', v_q.subtotal_minor,
    'discount_amount_minor', v_q.discount_amount_minor,
    'taxable_amount_minor', v_q.taxable_amount_minor,
    'tax_amount_minor', v_q.tax_amount_minor,
    'grand_total_minor', v_q.grand_total_minor,
    'required_advance_minor', v_q.required_advance_minor,
    'payment_terms', v_q.payment_terms,
    'notes', v_q.notes,
    'expiry_date', v_q.expiry_date
  );

  update public.quotations set
    status = 'PUBLISHED',
    public_token = v_token,
    published_snapshot = v_snapshot,
    published_at = now()
  where id = v_q.id;

  return jsonb_build_object('id', v_q.id, 'quote_number', v_q.quote_number, 'public_token', v_token);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: revoke a published link -> DRAFT (next publish generates a new token)
-- ---------------------------------------------------------------------------

create or replace function public.revoke_published_quotation(p_owner_id uuid, p_quotation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'QUOTATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status <> 'PUBLISHED' then
    raise exception 'ONLY_PUBLISHED_QUOTATIONS_CAN_BE_REVOKED' using errcode = 'P0001';
  end if;

  update public.quotations set
    status = 'DRAFT',
    public_token = null,
    published_snapshot = null,
    published_at = null
  where id = v_q.id;

  return jsonb_build_object('id', v_q.id, 'status', 'DRAFT');
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: cancel quotation. Cancelling an accepted quotation also cancels its booking.
-- Payments are preserved.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_quotation(p_owner_id uuid, p_quotation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_booking public.bookings%rowtype;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'QUOTATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_q.status not in ('DRAFT', 'PUBLISHED', 'ACCEPTED') then
    raise exception 'QUOTATION_CANNOT_BE_CANCELLED' using errcode = 'P0001';
  end if;

  update public.quotations set
    status = 'CANCELLED',
    cancelled_at = now()
  where id = v_q.id;

  if v_q.status = 'ACCEPTED' then
    select * into v_booking
    from public.bookings
    where quotation_id = v_q.id and owner_id = p_owner_id
    for update;

    if found and v_booking.status = 'CONFIRMED' then
      update public.bookings set
        status = 'CANCELLED',
        cancelled_at = now()
      where id = v_booking.id;
    end if;
  end if;

  return jsonb_build_object('id', v_q.id, 'status', 'CANCELLED');
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: public quotation read (by unguessable token). Lazily expires old quotes.
-- Returns ONLY customer-safe snapshot data.
-- ---------------------------------------------------------------------------

create or replace function public.get_public_quotation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('found', false);
  end if;

  select * into v_q
  from public.quotations
  where public_token = p_token
  for update;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  if v_q.status = 'PUBLISHED' and v_q.expiry_date < public.india_today() then
    update public.quotations set status = 'EXPIRED' where id = v_q.id;
    v_q.status := 'EXPIRED';
  end if;

  return jsonb_build_object(
    'found', true,
    'status', v_q.status,
    'snapshot', v_q.published_snapshot,
    'accepted_at', v_q.accepted_at,
    'accepted_by_name', v_q.accepted_by_name,
    'expiry_date', v_q.expiry_date
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: public customer acceptance. Atomic, token-scoped, expiry-aware.
-- ---------------------------------------------------------------------------

create or replace function public.accept_quotation_public(p_token text, p_customer_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_name text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;

  v_name := btrim(coalesce(p_customer_name, ''));
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_NAME');
  end if;

  select * into v_q
  from public.quotations
  where public_token = p_token
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;

  if v_q.status = 'ACCEPTED' then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_ACCEPTED');
  elsif v_q.status = 'EXPIRED' then
    return jsonb_build_object('ok', false, 'error', 'QUOTATION_EXPIRED');
  elsif v_q.status = 'CANCELLED' then
    return jsonb_build_object('ok', false, 'error', 'QUOTATION_CANCELLED');
  elsif v_q.status <> 'PUBLISHED' then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;

  if v_q.expiry_date < public.india_today() then
    update public.quotations set status = 'EXPIRED' where id = v_q.id;
    return jsonb_build_object('ok', false, 'error', 'QUOTATION_EXPIRED');
  end if;

  update public.quotations set
    status = 'ACCEPTED',
    accepted_at = now(),
    accepted_by_name = v_name
  where id = v_q.id
  returning * into v_q;

  return jsonb_build_object(
    'ok', true,
    'status', 'ACCEPTED',
    'accepted_at', v_q.accepted_at,
    'accepted_by_name', v_q.accepted_by_name
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: confirm booking. Checks availability and relies on the partial unique index.
-- ---------------------------------------------------------------------------

create or replace function public.confirm_booking(p_owner_id uuid, p_quotation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_b public.bookings%rowtype;
  v_existing public.bookings%rowtype;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  if v_q.status <> 'ACCEPTED' then
    return jsonb_build_object('ok', false, 'error', 'QUOTATION_NOT_ACCEPTED');
  end if;
  if v_q.event_date < public.india_today() then
    return jsonb_build_object(
      'ok', false,
      'error', 'EVENT_DATE_PASSED',
      'message', 'The event date has already passed and cannot be confirmed as an upcoming booking.'
    );
  end if;

  select * into v_b
  from public.bookings
  where quotation_id = v_q.id and owner_id = p_owner_id
  for update;

  if found and v_b.status = 'CONFIRMED' then
    return jsonb_build_object(
      'ok', true,
      'already_confirmed', true,
      'booking_id', v_b.id,
      'event_date', v_b.event_date,
      'status', v_b.status
    );
  end if;

  -- Friendly pre-check. The partial unique index below is the final authority.
  select * into v_existing
  from public.bookings
  where owner_id = p_owner_id
    and event_date = v_q.event_date
    and status = 'CONFIRMED'
    and quotation_id <> v_q.id
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', false,
      'error', 'DATE_CONFLICT',
      'message', 'Another confirmed booking already exists on this event date.'
    );
  end if;

  begin
    if v_b.id is not null then
      update public.bookings set
        status = 'CONFIRMED',
        event_date = v_q.event_date,
        event_name = v_q.event_name,
        confirmed_at = now(),
        cancelled_at = null
      where id = v_b.id
      returning * into v_b;
    else
      insert into public.bookings (owner_id, quotation_id, event_date, event_name, status, confirmed_at)
      values (p_owner_id, v_q.id, v_q.event_date, v_q.event_name, 'CONFIRMED', now())
      returning * into v_b;
    end if;
  exception when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'error', 'DATE_CONFLICT',
      'message', 'Another confirmed booking already exists on this event date.'
    );
  end;

  return jsonb_build_object(
    'ok', true,
    'already_confirmed', false,
    'booking_id', v_b.id,
    'event_date', v_b.event_date,
    'status', v_b.status
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: cancel a confirmed booking. Quotation stays ACCEPTED so it may be
-- re-confirmed later if the date is free. A cancelled booking does not block dates.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_booking(p_owner_id uuid, p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_b public.bookings%rowtype;
begin
  select * into v_b
  from public.bookings
  where id = p_booking_id and owner_id = p_owner_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;

  if v_b.status = 'CANCELLED' then
    return jsonb_build_object('ok', true, 'already_cancelled', true, 'booking_id', v_b.id);
  end if;

  update public.bookings set
    status = 'CANCELLED',
    cancelled_at = now()
  where id = v_b.id
  returning * into v_b;

  return jsonb_build_object('ok', true, 'already_cancelled', false, 'booking_id', v_b.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: record payment atomically. Locks the quotation row to prevent concurrent
-- overpayments. Only ACCEPTED quotations can receive new payments.
-- ---------------------------------------------------------------------------

create or replace function public.record_payment(
  p_owner_id uuid,
  p_quotation_id uuid,
  p_amount_minor bigint,
  p_payment_date date,
  p_payment_method text,
  p_reference_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_q public.quotations%rowtype;
  v_paid bigint;
  v_p public.payments%rowtype;
begin
  select * into v_q
  from public.quotations
  where id = p_quotation_id and owner_id = p_owner_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NOT_FOUND');
  end if;
  if v_q.status <> 'ACCEPTED' then
    return jsonb_build_object('ok', false, 'error', 'PAYMENT_NOT_ALLOWED', 'message', 'Payments can only be recorded against accepted quotations.');
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_AMOUNT');
  end if;
  if p_payment_method is null or p_payment_method not in ('UPI', 'BANK_TRANSFER', 'CASH', 'CARD', 'CHEQUE', 'OTHER') then
    return jsonb_build_object('ok', false, 'error', 'INVALID_METHOD');
  end if;
  if p_payment_date is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_DATE');
  end if;
  if char_length(coalesce(p_reference_note, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'REFERENCE_TOO_LONG');
  end if;

  select coalesce(sum(amount_minor), 0) into v_paid
  from public.payments
  where quotation_id = v_q.id;

  if v_paid + p_amount_minor > v_q.grand_total_minor then
    return jsonb_build_object(
      'ok', false,
      'error', 'PAYMENT_EXCEEDS_OUTSTANDING',
      'outstanding_minor', v_q.grand_total_minor - v_paid,
      'message', 'Payment exceeds the outstanding balance.'
    );
  end if;

  insert into public.payments (owner_id, quotation_id, amount_minor, payment_date, payment_method, reference_note)
  values (
    p_owner_id,
    v_q.id,
    p_amount_minor,
    p_payment_date,
    p_payment_method,
    nullif(btrim(coalesce(p_reference_note, '')), '')
  )
  returning * into v_p;

  return jsonb_build_object(
    'ok', true,
    'payment_id', v_p.id,
    'recorded_payments_minor', v_paid + p_amount_minor,
    'outstanding_minor', v_q.grand_total_minor - v_paid - p_amount_minor
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: lazily expire a business's stale published quotations
-- ---------------------------------------------------------------------------

create or replace function public.expire_owner_quotations(p_owner_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_count integer;
begin
  update public.quotations
  set status = 'EXPIRED'
  where owner_id = p_owner_id
    and status = 'PUBLISHED'
    and expiry_date < public.india_today();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: durable, database-backed rate limiting for serverless deployments
-- ---------------------------------------------------------------------------

create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer,
  p_cost integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
begin
  if p_key is null or char_length(p_key) < 8 or char_length(p_key) > 200 then
    raise exception 'INVALID_RATE_LIMIT_KEY' using errcode = 'P0001';
  end if;
  if p_limit is null or p_limit < 1 or p_window_seconds is null or p_window_seconds < 1 or p_cost is null or p_cost < 1 or p_cost > p_limit then
    raise exception 'INVALID_RATE_LIMIT_CONFIG' using errcode = 'P0001';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits (bucket_key, window_start, count)
  values (p_key, v_window_start, p_cost)
  on conflict (bucket_key, window_start) do update
    set count = public.rate_limits.count + p_cost
    where public.rate_limits.count + p_cost <= p_limit
  returning count into v_count;

  if v_count is null then
    select count into v_count
    from public.rate_limits
    where bucket_key = p_key and window_start = v_window_start;

    v_retry_after := greatest(1, ceil(p_window_seconds - extract(epoch from (clock_timestamp() - v_window_start)))::integer);
    return jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after_seconds', v_retry_after
    );
  end if;

  -- Opportunistic cleanup of old windows.
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, p_limit - v_count),
    'retry_after_seconds', 0
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: only service_role may execute internal RPCs.
-- ---------------------------------------------------------------------------

revoke all on function public.india_today() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.enforce_quotation_lifecycle() from public, anon, authenticated;
revoke all on function public.protect_quotation_items() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.create_quotation_for_owner(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.update_quotation_draft(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.publish_quotation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.revoke_published_quotation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancel_quotation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_public_quotation(text) from public, anon, authenticated;
revoke all on function public.accept_quotation_public(text, text) from public, anon, authenticated;
revoke all on function public.confirm_booking(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancel_booking(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_payment(uuid, uuid, bigint, date, text, text) from public, anon, authenticated;
revoke all on function public.expire_owner_quotations(uuid) from public, anon, authenticated;
revoke all on function public.consume_rate_limit(text, integer, integer, integer) from public, anon, authenticated;

grant execute on function public.create_quotation_for_owner(uuid, jsonb) to service_role;
grant execute on function public.update_quotation_draft(uuid, uuid, jsonb) to service_role;
grant execute on function public.publish_quotation(uuid, uuid) to service_role;
grant execute on function public.revoke_published_quotation(uuid, uuid) to service_role;
grant execute on function public.cancel_quotation(uuid, uuid) to service_role;
grant execute on function public.get_public_quotation(text) to service_role;
grant execute on function public.accept_quotation_public(text, text) to service_role;
grant execute on function public.confirm_booking(uuid, uuid) to service_role;
grant execute on function public.cancel_booking(uuid, uuid) to service_role;
grant execute on function public.record_payment(uuid, uuid, bigint, date, text, text) to service_role;
grant execute on function public.expire_owner_quotations(uuid) to service_role;
grant execute on function public.consume_rate_limit(text, integer, integer, integer) to service_role;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema extensions to service_role;
