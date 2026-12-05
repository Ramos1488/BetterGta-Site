-- Run in Supabase -> SQL Editor. Everything starts empty.
create table users(id bigint primary key, name text, username text, photo text, created_at timestamptz default now());
create table categories(id serial primary key, name text unique not null);
create table mods(
  id uuid primary key default gen_random_uuid(),
  title text not null, description text default '', cover_url text,
  category_id int references categories on delete set null,
  author_id bigint references users, downloads int default 0,
  created_at timestamptz default now(), updated_at timestamptz default now());
create table versions(
  id uuid primary key default gen_random_uuid(),
  mod_id uuid references mods on delete cascade,
  version text not null, changelog text default '', file_url text not null,
  created_at timestamptz default now());
-- Only the server (service key) can touch the data
alter table users enable row level security;
alter table categories enable row level security;
alter table mods enable row level security;
alter table versions enable row level security;
