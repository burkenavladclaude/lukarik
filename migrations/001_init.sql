create table users (
  token text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table stories (
  id uuid primary key default gen_random_uuid(),
  user_token text not null references users(token) on delete cascade,
  title text not null,
  world text not null default '',
  rules text not null default '',
  style jsonb not null default '{}'::jsonb,
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table characters (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  owner text not null check (owner in ('player','ai')),
  name text not null,
  role text not null default '',
  appearance text not null default '',
  personality text not null default '',
  speech text not null default '',
  secrets text not null default '',
  public_facts text not null default ''
);

create table arcs (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  title text not null default '',
  summary text not null default '',
  created_at timestamptz not null default now()
);

create table scenes (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  arc_id uuid references arcs(id) on delete set null,
  title text not null,
  place text not null default '',
  summary text not null default '',
  created_at timestamptz not null default now()
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references scenes(id) on delete cascade,
  author text not null check (author in ('player','ai')),
  text text not null,
  position int not null,
  status text not null default 'final' check (status in ('draft','final')),
  created_at timestamptz not null default now()
);

create table calls (
  id uuid primary key default gen_random_uuid(),
  story_id uuid references stories(id) on delete set null,
  model text,
  provider text,
  tokens_in int,
  tokens_out int,
  ms int,
  ok boolean not null default true,
  error text
);

create table limits (
  user_token text not null references users(token) on delete cascade,
  day date not null,
  posts int not null default 0,
  turns int not null default 0,
  primary key (user_token, day)
);
