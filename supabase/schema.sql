create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'app_role') then
    create type public.app_role as enum ('owner', 'admin', 'manager', 'member', 'viewer');
  end if;

  if not exists (select 1 from pg_type where typname = 'member_status') then
    create type public.member_status as enum ('active', 'invited', 'paused');
  end if;

  if not exists (select 1 from pg_type where typname = 'board_visibility') then
    create type public.board_visibility as enum ('private', 'team', 'company');
  end if;

  if not exists (select 1 from pg_type where typname = 'card_priority') then
    create type public.card_priority as enum ('low', 'medium', 'high', 'urgent');
  end if;
end $$;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  department text not null default 'Delivery',
  avatar text not null default 'TN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null default 'member',
  status public.member_status not null default 'invited',
  permissions text[] not null default array[]::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  client text not null default 'Internal',
  description text not null default '',
  visibility public.board_visibility not null default 'team',
  accent text not null default '#39D875',
  owner_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.board_members (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null,
  position integer not null default 0,
  card_limit integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.labels (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  color text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  list_id uuid not null references public.lists(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_date date,
  priority public.card_priority not null default 'medium',
  cover text not null default '#39D875',
  estimate numeric not null default 0,
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.card_labels (
  card_id uuid not null references public.cards(id) on delete cascade,
  label_id uuid not null references public.labels(id) on delete cascade,
  primary key (card_id, label_id)
);

create table if not exists public.card_members (
  card_id uuid not null references public.cards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (card_id, user_id)
);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  title text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.checklists(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  name text not null,
  url text not null,
  file_type text not null default 'link',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  card_id uuid references public.cards(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  trigger text not null,
  action text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_organizations_updated_at on public.organizations;
create trigger set_organizations_updated_at
before update on public.organizations
for each row execute function public.set_updated_at();

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists set_organization_members_updated_at on public.organization_members;
create trigger set_organization_members_updated_at
before update on public.organization_members
for each row execute function public.set_updated_at();

drop trigger if exists set_boards_updated_at on public.boards;
create trigger set_boards_updated_at
before update on public.boards
for each row execute function public.set_updated_at();

drop trigger if exists set_lists_updated_at on public.lists;
create trigger set_lists_updated_at
before update on public.lists
for each row execute function public.set_updated_at();

drop trigger if exists set_cards_updated_at on public.cards;
create trigger set_cards_updated_at
before update on public.cards
for each row execute function public.set_updated_at();

drop trigger if exists set_checklist_items_updated_at on public.checklist_items;
create trigger set_checklist_items_updated_at
before update on public.checklist_items
for each row execute function public.set_updated_at();

drop trigger if exists set_automation_rules_updated_at on public.automation_rules;
create trigger set_automation_rules_updated_at
before update on public.automation_rules
for each row execute function public.set_updated_at();

create or replace function public.is_org_member(target_org uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members members
    where members.organization_id = target_org
      and members.user_id = auth.uid()
      and members.status = 'active'
  );
$$;

create or replace function public.has_org_role(target_org uuid, allowed_roles public.app_role[])
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members members
    where members.organization_id = target_org
      and members.user_id = auth.uid()
      and members.status = 'active'
      and members.role = any(allowed_roles)
  );
$$;

create or replace function public.is_board_member(target_board uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.board_members members
    where members.board_id = target_board
      and members.user_id = auth.uid()
  );
$$;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.lists enable row level security;
alter table public.labels enable row level security;
alter table public.cards enable row level security;
alter table public.card_labels enable row level security;
alter table public.card_members enable row level security;
alter table public.checklists enable row level security;
alter table public.checklist_items enable row level security;
alter table public.comments enable row level security;
alter table public.attachments enable row level security;
alter table public.activity_events enable row level security;
alter table public.automation_rules enable row level security;

drop policy if exists "Members can read organizations" on public.organizations;
create policy "Members can read organizations"
on public.organizations for select
using (public.is_org_member(id));

drop policy if exists "Owners can update organizations" on public.organizations;
create policy "Owners can update organizations"
on public.organizations for update
using (public.has_org_role(id, array['owner', 'admin']::public.app_role[]));

drop policy if exists "Users can read their profile" on public.profiles;
create policy "Users can read their profile"
on public.profiles for select
using (id = auth.uid());

drop policy if exists "Users can update their profile" on public.profiles;
create policy "Users can update their profile"
on public.profiles for update
using (id = auth.uid());

drop policy if exists "Members can read organization roster" on public.organization_members;
create policy "Members can read organization roster"
on public.organization_members for select
using (public.is_org_member(organization_id));

drop policy if exists "Owners can manage organization roster" on public.organization_members;
create policy "Owners can manage organization roster"
on public.organization_members for all
using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]))
with check (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));

drop policy if exists "Members can read boards" on public.boards;
create policy "Members can read boards"
on public.boards for select
using (public.is_org_member(organization_id));

drop policy if exists "Managers can create boards" on public.boards;
create policy "Managers can create boards"
on public.boards for insert
with check (public.has_org_role(organization_id, array['owner', 'admin', 'manager']::public.app_role[]));

drop policy if exists "Managers can update boards" on public.boards;
create policy "Managers can update boards"
on public.boards for update
using (public.has_org_role(organization_id, array['owner', 'admin', 'manager']::public.app_role[]));

drop policy if exists "Board members can read board membership" on public.board_members;
create policy "Board members can read board membership"
on public.board_members for select
using (public.is_board_member(board_id));

drop policy if exists "Owners can manage board membership" on public.board_members;
create policy "Owners can manage board membership"
on public.board_members for all
using (
  exists (
    select 1
    from public.boards boards
    where boards.id = board_members.board_id
      and public.has_org_role(boards.organization_id, array['owner', 'admin', 'manager']::public.app_role[])
  )
)
with check (
  exists (
    select 1
    from public.boards boards
    where boards.id = board_members.board_id
      and public.has_org_role(boards.organization_id, array['owner', 'admin', 'manager']::public.app_role[])
  )
);

drop policy if exists "Board members can read lists" on public.lists;
create policy "Board members can read lists"
on public.lists for select
using (public.is_board_member(board_id));

drop policy if exists "Board members can manage lists" on public.lists;
create policy "Board members can manage lists"
on public.lists for all
using (public.is_board_member(board_id))
with check (public.is_board_member(board_id));

drop policy if exists "Board members can read labels" on public.labels;
create policy "Board members can read labels"
on public.labels for select
using (public.is_board_member(board_id));

drop policy if exists "Board members can manage labels" on public.labels;
create policy "Board members can manage labels"
on public.labels for all
using (public.is_board_member(board_id))
with check (public.is_board_member(board_id));

drop policy if exists "Board members can read cards" on public.cards;
create policy "Board members can read cards"
on public.cards for select
using (public.is_board_member(board_id));

drop policy if exists "Board members can manage cards" on public.cards;
create policy "Board members can manage cards"
on public.cards for all
using (public.is_board_member(board_id))
with check (public.is_board_member(board_id));

drop policy if exists "Board members can read card labels" on public.card_labels;
create policy "Board members can read card labels"
on public.card_labels for select
using (exists (select 1 from public.cards where cards.id = card_labels.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can manage card labels" on public.card_labels;
create policy "Board members can manage card labels"
on public.card_labels for all
using (exists (select 1 from public.cards where cards.id = card_labels.card_id and public.is_board_member(cards.board_id)))
with check (exists (select 1 from public.cards where cards.id = card_labels.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can read card members" on public.card_members;
create policy "Board members can read card members"
on public.card_members for select
using (exists (select 1 from public.cards where cards.id = card_members.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can manage card members" on public.card_members;
create policy "Board members can manage card members"
on public.card_members for all
using (exists (select 1 from public.cards where cards.id = card_members.card_id and public.is_board_member(cards.board_id)))
with check (exists (select 1 from public.cards where cards.id = card_members.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can read checklists" on public.checklists;
create policy "Board members can read checklists"
on public.checklists for select
using (exists (select 1 from public.cards where cards.id = checklists.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can manage checklists" on public.checklists;
create policy "Board members can manage checklists"
on public.checklists for all
using (exists (select 1 from public.cards where cards.id = checklists.card_id and public.is_board_member(cards.board_id)))
with check (exists (select 1 from public.cards where cards.id = checklists.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can read checklist items" on public.checklist_items;
create policy "Board members can read checklist items"
on public.checklist_items for select
using (
  exists (
    select 1 from public.checklists
    join public.cards on cards.id = checklists.card_id
    where checklists.id = checklist_items.checklist_id
      and public.is_board_member(cards.board_id)
  )
);

drop policy if exists "Board members can manage checklist items" on public.checklist_items;
create policy "Board members can manage checklist items"
on public.checklist_items for all
using (
  exists (
    select 1 from public.checklists
    join public.cards on cards.id = checklists.card_id
    where checklists.id = checklist_items.checklist_id
      and public.is_board_member(cards.board_id)
  )
)
with check (
  exists (
    select 1 from public.checklists
    join public.cards on cards.id = checklists.card_id
    where checklists.id = checklist_items.checklist_id
      and public.is_board_member(cards.board_id)
  )
);

drop policy if exists "Board members can read comments" on public.comments;
create policy "Board members can read comments"
on public.comments for select
using (exists (select 1 from public.cards where cards.id = comments.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can create comments" on public.comments;
create policy "Board members can create comments"
on public.comments for insert
with check (exists (select 1 from public.cards where cards.id = comments.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can read attachments" on public.attachments;
create policy "Board members can read attachments"
on public.attachments for select
using (exists (select 1 from public.cards where cards.id = attachments.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can manage attachments" on public.attachments;
create policy "Board members can manage attachments"
on public.attachments for all
using (exists (select 1 from public.cards where cards.id = attachments.card_id and public.is_board_member(cards.board_id)))
with check (exists (select 1 from public.cards where cards.id = attachments.card_id and public.is_board_member(cards.board_id)));

drop policy if exists "Board members can read activity" on public.activity_events;
create policy "Board members can read activity"
on public.activity_events for select
using (public.is_board_member(board_id));

drop policy if exists "Board members can create activity" on public.activity_events;
create policy "Board members can create activity"
on public.activity_events for insert
with check (public.is_board_member(board_id));

drop policy if exists "Board members can read automation rules" on public.automation_rules;
create policy "Board members can read automation rules"
on public.automation_rules for select
using (public.is_board_member(board_id));

drop policy if exists "Managers can manage automation rules" on public.automation_rules;
create policy "Managers can manage automation rules"
on public.automation_rules for all
using (
  exists (
    select 1 from public.boards boards
    where boards.id = automation_rules.board_id
      and public.has_org_role(boards.organization_id, array['owner', 'admin', 'manager']::public.app_role[])
  )
)
with check (
  exists (
    select 1 from public.boards boards
    where boards.id = automation_rules.board_id
      and public.has_org_role(boards.organization_id, array['owner', 'admin', 'manager']::public.app_role[])
  )
);
