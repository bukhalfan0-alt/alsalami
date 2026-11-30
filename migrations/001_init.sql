create table if not exists patients (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  name text not null,
  birth_year int,
  relation text not null default 'مصاب',
  mode text not null default 'adult',
  avatar text not null default 'child',
  target_low int not null default 70,
  target_high int not null default 180,
  created_at timestamptz not null default now()
);

create index if not exists patients_owner_idx on patients (owner_id);

create table if not exists readings (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  value_mgdl int not null,
  source text not null default 'manual',
  note text,
  recorded_at timestamptz not null default now()
);

create index if not exists readings_patient_idx on readings (patient_id, recorded_at desc);
create index if not exists readings_owner_idx on readings (owner_id);

create table if not exists meals (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  title text not null,
  carbs_g numeric(8,1),
  calories int,
  note text,
  recorded_at timestamptz not null default now()
);

create index if not exists meals_patient_idx on meals (patient_id, recorded_at desc);

create table if not exists activities (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null,
  value numeric(10,2),
  unit text,
  note text,
  recorded_at timestamptz not null default now()
);

create index if not exists activities_patient_idx on activities (patient_id, recorded_at desc);

create table if not exists labs (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  test_name text not null,
  value text not null,
  unit text,
  recorded_at timestamptz not null default now()
);

create index if not exists labs_patient_idx on labs (patient_id, test_name, recorded_at desc);
