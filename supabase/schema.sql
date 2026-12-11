-- Geteilte Ordner mit Code (Nspire Datei-Manager)
-- Alles hier ist nur für die Server-Funktion „ordner“ (Service-Rolle) zugänglich: RLS an, keine Regeln,
-- und die öffentlichen Rollen haben keine Rechte. Die App spricht nie direkt mit der Datenbank.

create table if not exists public.ordner (
  id        text primary key check (id ~ '^[0-9a-f]{64}$'),      -- SHA-256 des Codes, nie der Code selbst
  name      text not null check (char_length(name) between 1 and 60),
  erstellt  timestamptz not null default now(),
  benutzt   timestamptz not null default now()
);

create table if not exists public.dateien (
  ordner      text not null references public.ordner(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  objekt      text not null unique,                               -- Schlüssel im Speicher: <ordner>/<zufall>
  groesse     bigint not null check (groesse >= 0),
  sha256      text not null,
  hochgeladen timestamptz not null default now(),
  loesch_hash text not null,                                      -- SHA-256 des Lösch-Schlüssels der hochladenden App
  primary key (ordner, name)
);
create index if not exists dateien_zeit on public.dateien (hochgeladen);

create table if not exists public.wach (
  id       int primary key default 1 check (id = 1),
  zuletzt  timestamptz not null default now(),
  anzahl   bigint not null default 0
);

alter table public.ordner  enable row level security;
alter table public.dateien enable row level security;
alter table public.wach    enable row level security;
revoke all on public.ordner, public.dateien, public.wach from anon, authenticated;

-- Privater Speicher, höchstens 10 MB pro Datei
insert into storage.buckets (id, name, public, file_size_limit)
values ('geteilt', 'geteilt', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;
