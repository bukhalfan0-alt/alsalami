create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  title text not null default '',
  body text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notes_owner_idx on notes (owner_id, updated_at desc);

create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  title text not null,
  details text not null default '',
  starts_at timestamptz not null,
  remind_minutes int not null default 15,
  notified boolean not null default false,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists appointments_owner_idx on appointments (owner_id, starts_at);
create index if not exists appointments_due_idx on appointments (owner_id, starts_at)
  where done = false;

create table if not exists user_settings (
  owner_id text primary key,
  siri_token text not null,
  display_name text not null default '',
  timezone text not null default 'Asia/Dubai',
  created_at timestamptz not null default now()
);

create unique index if not exists user_settings_token_idx on user_settings (siri_token);
