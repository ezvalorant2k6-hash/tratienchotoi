-- tratienchotoi.vn Supabase Schema
-- Chạy file này trong Supabase SQL Editor trước khi deploy production.

create extension if not exists "pgcrypto";

create table if not exists public.funds (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  admin_token text not null,
  title text not null,
  description text,
  amount_per_person integer not null check (amount_per_person > 0),
  target_people integer not null check (target_people > 0),
  qr_image_url text not null,
  qr_recipient_name text,
  qr_account_number text,
  qr_bank_name text,
  expected_members jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_funds_slug on public.funds (slug);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds (id) on delete cascade,
  payer_name text not null,
  amount_paid integer not null check (amount_paid >= 0),
  -- Có thể là NULL sau khi hệ thống tự động xóa ảnh bill quá 7 ngày để tiết kiệm dung lượng
  proof_image_path text,
  ai_status text not null default 'pending' check (ai_status in ('pending', 'verified', 'needs_review', 'manual_verified')),
  ai_note text,
  ai_extracted_amount integer,
  ai_extracted_recipient text,
  submitted_after_seconds integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_submissions_fund_id on public.submissions (fund_id);

-- Tạo 2 Storage buckets:
-- 1. 'qr-codes' (Public = true): lưu ảnh mã QR người thu tải lên
-- 2. 'payment-proofs' (Public = false): lưu ảnh minh chứng chuyển khoản riêng tư

insert into storage.buckets (id, name, public)
values ('qr-codes', 'qr-codes', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

-- Khóa RLS (vì Next.js Server dùng SUPABASE_SERVICE_ROLE_KEY để thao tác an toàn)
alter table public.funds enable row level security;
alter table public.submissions enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.funds, public.submissions to service_role;
grant all privileges on all sequences in schema public to service_role;
