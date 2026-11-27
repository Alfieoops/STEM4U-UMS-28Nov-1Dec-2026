create extension if not exists pgcrypto with schema extensions;

create table categories (
  code text primary key,
  name text not null,
  sport text not null check (sport in ('sumo','soccer')),
  motor text not null check (motor in ('yellow','advanced')),
  target_groups int not null default 1,
  advance_per_group int not null default 1,
  groups_drawn boolean not null default false,
  sort int not null default 0
);
insert into categories values
 ('sumo_yellow','Sumo · Yellow Motor','sumo','yellow',16,1,false,1),
 ('sumo_adv','Sumo · Advanced Motor','sumo','advanced',1,2,false,2),
 ('soccer_yellow','Soccer · Yellow Motor','soccer','yellow',1,2,false,3),
 ('soccer_adv','Soccer · Advanced Motor','soccer','advanced',1,2,false,4);

create table stations (
  id serial primary key,
  name text not null,
  sport text not null check (sport in ('sumo','soccer')),
  active boolean not null default true,
  sort int not null default 0
);
insert into stations(name,sport,sort) values
 ('Soccer Field','soccer',1),('Sumo Mat 1','sumo',2),('Sumo Mat 2','sumo',3),('Sumo Mat 3','sumo',4),('Sumo Mat 4','sumo',5);

create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create unique index schools_name_idx on schools (lower(name));

create table registrations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete cascade,
  coach_name text not null,
  coach_role text not null default 'Teacher',
  coach_phone text not null,
  created_at timestamptz not null default now()
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  category text not null references categories,
  name text not null,
  sort int not null default 0
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools on delete cascade,
  registration_id uuid references registrations on delete set null,
  name text not null,
  category text not null references categories,
  group_id uuid references groups on delete set null,
  status text not null default 'active' check (status in ('active','withdrawn')),
  created_at timestamptz not null default now()
);
create unique index teams_name_idx on teams (lower(name));

create table team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  name text not null,
  sort int not null default 0
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  category text not null references categories,
  stage text not null,
  group_id uuid references groups on delete cascade,
  round_level int not null default 0,
  slot int not null default 0,
  queue_order int not null default 0,
  team_a uuid references teams on delete set null,
  team_b uuid references teams on delete set null,
  score_a int not null default 0,
  score_b int not null default 0,
  round_results text[] not null default '{}',
  warnings_a int not null default 0,
  warnings_b int not null default 0,
  status text not null default 'pending' check (status in ('pending','called','live','done')),
  station_id int references stations on delete set null,
  winner text check (winner in ('a','b','draw')),
  walkover boolean not null default false,
  timer_running boolean not null default false,
  timer_started_at timestamptz,
  timer_elapsed_ms int not null default 0,
  timer_target_ms int not null default 0,
  timer_label text,
  next_match_id uuid references matches on delete set null,
  next_slot text check (next_slot in ('a','b')),
  loser_next_match_id uuid references matches on delete set null,
  loser_next_slot text check (loser_next_slot in ('a','b')),
  called_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now()
);
create index matches_cat_idx on matches(category);
create index matches_status_idx on matches(status);

create table app_secrets (id int primary key default 1 check (id = 1), pin_hash text not null);

-- RLS: public read on display tables, no direct writes anywhere
alter table categories enable row level security;
alter table stations enable row level security;
alter table schools enable row level security;
alter table registrations enable row level security;
alter table groups enable row level security;
alter table teams enable row level security;
alter table team_members enable row level security;
alter table matches enable row level security;
alter table app_secrets enable row level security;
create policy "public read" on categories for select using (true);
create policy "public read" on stations for select using (true);
create policy "public read" on schools for select using (true);
create policy "public read" on groups for select using (true);
create policy "public read" on teams for select using (true);
create policy "public read" on matches for select using (true);

alter publication supabase_realtime add table categories, stations, schools, groups, teams, matches;
