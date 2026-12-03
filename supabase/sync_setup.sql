-- Bảng đồng bộ đa thiết bị cho CASE STUDIO / Cái tiệm lộn xộn
-- Dán toàn bộ đoạn này vào Supabase -> SQL Editor -> Run

create table if not exists public.sync_store_state (
  id text primary key default 'main',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists public.sync_orders (
  id text primary key,
  order_code text unique not null,
  customer_name text,
  customer_phone text,
  status text not null default 'Chờ xác nhận',
  total integer not null default 0,
  payload jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.sync_admin_chats (
  id text primary key,
  customer_name text not null default 'Khách truy cập',
  unread_by_admin integer not null default 0,
  unread_by_customer integer not null default 0,
  messages jsonb not null default '[]'::jsonb,
  last_updated bigint not null default 0,
  updated_at timestamptz default now()
);

alter table public.sync_store_state enable row level security;
alter table public.sync_orders enable row level security;
alter table public.sync_admin_chats enable row level security;
