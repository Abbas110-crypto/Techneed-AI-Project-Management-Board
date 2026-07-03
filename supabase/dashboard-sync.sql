create table if not exists public.dashboard_labels (
  id text primary key,
  name text not null,
  color text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dashboard_members (
  id text primary key,
  full_name text not null,
  email text not null unique,
  role text not null default 'member' check (role in ('owner', 'admin', 'manager', 'member', 'viewer')),
  department text not null default '',
  avatar text not null default '',
  status text not null default 'active' check (status in ('active', 'invited', 'paused')),
  board_ids text[] not null default '{}',
  permissions text[] not null default '{}',
  last_active timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.dashboard_members
  drop column if exists password_hash;

create table if not exists public.dashboard_member_credentials (
  member_id text primary key references public.dashboard_members(id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dashboard_boards (
  id text primary key,
  name text not null,
  client text not null default '',
  description text not null default '',
  visibility text not null default 'team' check (visibility in ('private', 'team', 'company')),
  accent text not null default '#8C45D9',
  owner_id text not null,
  member_ids text[] not null default '{}',
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dashboard_lists (
  id text primary key,
  board_id text not null,
  title text not null,
  position integer not null default 0,
  card_limit integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dashboard_cards (
  id text primary key,
  board_id text not null,
  list_id text not null,
  title text not null,
  description text not null default '',
  label_ids text[] not null default '{}',
  assignee_ids text[] not null default '{}',
  due_date date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  checklist jsonb not null default '[]'::jsonb,
  attachments jsonb not null default '[]'::jsonb,
  activity text[] not null default '{}',
  cover text not null default '',
  estimate numeric not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dashboard_comments (
  id text primary key,
  card_id text not null references public.dashboard_cards(id) on delete cascade,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists dashboard_boards_position_idx
  on public.dashboard_boards (position);

create index if not exists dashboard_lists_board_position_idx
  on public.dashboard_lists (board_id, position);

create index if not exists dashboard_cards_board_list_position_idx
  on public.dashboard_cards (board_id, list_id, position);

create index if not exists dashboard_comments_card_created_idx
  on public.dashboard_comments (card_id, created_at);

create or replace function public.verify_dashboard_login(login_email text, login_password_hash text)
returns table (id text)
language sql
security definer
set search_path = public
as $$
  select member.id
  from public.dashboard_members member
  join public.dashboard_member_credentials credential on credential.member_id = member.id
  where lower(member.email) = lower(login_email)
    and credential.password_hash = login_password_hash
    and member.status = 'active'
  limit 1;
$$;

grant execute on function public.verify_dashboard_login(text, text) to anon, authenticated;

create or replace function public.set_dashboard_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_dashboard_labels_updated_at on public.dashboard_labels;
create trigger set_dashboard_labels_updated_at
before update on public.dashboard_labels
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_members_updated_at on public.dashboard_members;
create trigger set_dashboard_members_updated_at
before update on public.dashboard_members
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_member_credentials_updated_at on public.dashboard_member_credentials;
create trigger set_dashboard_member_credentials_updated_at
before update on public.dashboard_member_credentials
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_boards_updated_at on public.dashboard_boards;
create trigger set_dashboard_boards_updated_at
before update on public.dashboard_boards
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_lists_updated_at on public.dashboard_lists;
create trigger set_dashboard_lists_updated_at
before update on public.dashboard_lists
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_cards_updated_at on public.dashboard_cards;
create trigger set_dashboard_cards_updated_at
before update on public.dashboard_cards
for each row execute function public.set_dashboard_updated_at();

drop trigger if exists set_dashboard_comments_updated_at on public.dashboard_comments;
create trigger set_dashboard_comments_updated_at
before update on public.dashboard_comments
for each row execute function public.set_dashboard_updated_at();

alter table public.dashboard_labels enable row level security;
alter table public.dashboard_members enable row level security;
alter table public.dashboard_member_credentials enable row level security;
alter table public.dashboard_boards enable row level security;
alter table public.dashboard_lists enable row level security;
alter table public.dashboard_cards enable row level security;
alter table public.dashboard_comments enable row level security;

drop policy if exists "Dashboard labels public read" on public.dashboard_labels;
create policy "Dashboard labels public read"
on public.dashboard_labels for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard labels public write" on public.dashboard_labels;
create policy "Dashboard labels public write"
on public.dashboard_labels for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard members public read" on public.dashboard_members;
create policy "Dashboard members public read"
on public.dashboard_members for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard members public write" on public.dashboard_members;
create policy "Dashboard members public write"
on public.dashboard_members for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard credentials public insert" on public.dashboard_member_credentials;
create policy "Dashboard credentials public insert"
on public.dashboard_member_credentials for insert
to anon, authenticated
with check (true);

drop policy if exists "Dashboard credentials public update" on public.dashboard_member_credentials;
create policy "Dashboard credentials public update"
on public.dashboard_member_credentials for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard credentials public delete" on public.dashboard_member_credentials;
create policy "Dashboard credentials public delete"
on public.dashboard_member_credentials for delete
to anon, authenticated
using (true);

drop policy if exists "Dashboard boards public read" on public.dashboard_boards;
create policy "Dashboard boards public read"
on public.dashboard_boards for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard boards public write" on public.dashboard_boards;
create policy "Dashboard boards public write"
on public.dashboard_boards for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard lists public read" on public.dashboard_lists;
create policy "Dashboard lists public read"
on public.dashboard_lists for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard lists public write" on public.dashboard_lists;
create policy "Dashboard lists public write"
on public.dashboard_lists for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard cards public read" on public.dashboard_cards;
create policy "Dashboard cards public read"
on public.dashboard_cards for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard cards public write" on public.dashboard_cards;
create policy "Dashboard cards public write"
on public.dashboard_cards for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Dashboard comments public read" on public.dashboard_comments;
create policy "Dashboard comments public read"
on public.dashboard_comments for select
to anon, authenticated
using (true);

drop policy if exists "Dashboard comments public write" on public.dashboard_comments;
create policy "Dashboard comments public write"
on public.dashboard_comments for all
to anon, authenticated
using (true)
with check (true);
