create table if not exists devices (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null,
  label text not null,
  status text not null default 'manual',
  last_sync_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists devices_patient_idx on devices (patient_id);
create index if not exists devices_owner_idx on devices (owner_id);

create table if not exists alert_settings (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  high_enabled boolean not null default true,
  low_enabled boolean not null default true,
  gap_enabled boolean not null default true,
  high_mgdl int not null default 180,
  low_mgdl int not null default 70,
  gap_minutes int not null default 180,
  unique (owner_id, patient_id)
);

create table if not exists alerts (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  severity text not null default 'info',
  reading_value int,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists alerts_owner_idx on alerts (owner_id, created_at desc);
create index if not exists alerts_patient_idx on alerts (patient_id, created_at desc);
