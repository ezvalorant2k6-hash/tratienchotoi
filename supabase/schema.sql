-- Schema cho ứng dụng Trả Tiền Cho Tôi (tratienchotoi)
-- Chạy file này trong Supabase SQL Editor khi khởi tạo project mới.

create extension if not exists pgcrypto;

create table if not exists public.funds (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  admin_token text not null,
  title text not null,
  description text,
  mode text not null default 'fixed' check (mode in ('fixed', 'capital')),
  amount_per_person integer not null check (amount_per_person >= 0),
  target_people integer not null check (target_people >= 0),
  qr_image_url text not null,
  qr_recipient_name text,
  qr_account_number text,
  qr_bank_name text,
  expected_members text[] not null default '{}',
  quick_amount_slots integer[] not null default '{}',
  sheet_url text,
  sheet_config jsonb,
  sheet_last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.capital_members (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id) on delete cascade,
  name text not null,
  email text,
  total_debt integer not null default 0 check (total_debt >= 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id) on delete cascade,
  member_id uuid references public.capital_members(id) on delete set null,
  payer_name text not null,
  amount_paid integer not null check (amount_paid > 0),
  proof_image_path text,
  ai_status text not null default 'pending' check (ai_status in ('pending', 'verified', 'needs_review', 'manual_verified')),
  ai_note text,
  ai_extracted_amount integer,
  ai_extracted_recipient text,
  payer_note text,
  debt_log_ids uuid[] not null default '{}',
  submitted_after_seconds integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.capital_debt_logs (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id) on delete cascade,
  member_id uuid not null references public.capital_members(id) on delete cascade,
  delta_amount integer not null check (delta_amount <> 0),
  note text,
  batch_date text,
  sheet_row_key text,
  paid_submission_id uuid references public.submissions(id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.fund_audit_logs (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id) on delete cascade,
  action text not null,
  target_name text,
  amount integer,
  detail text,
  actor_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.fund_admins (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id) on delete cascade,
  email text not null,
  role text not null default 'admin',
  added_by text,
  created_at timestamptz not null default now(),
  unique(fund_id, email)
);

create index if not exists idx_funds_slug on public.funds(slug);
create unique index if not exists idx_capital_members_active_name on public.capital_members(fund_id, name) where deleted_at is null;
create index if not exists idx_capital_members_fund_id on public.capital_members(fund_id);
create index if not exists idx_capital_members_deleted_at on public.capital_members(fund_id, deleted_at);
create index if not exists idx_capital_debt_logs_fund_id on public.capital_debt_logs(fund_id, created_at desc);
create index if not exists idx_capital_debt_logs_member_id on public.capital_debt_logs(member_id, created_at desc);
create index if not exists idx_capital_debt_logs_sheet_key on public.capital_debt_logs(fund_id, sheet_row_key) where sheet_row_key is not null;
create index if not exists idx_capital_debt_logs_paid_sub on public.capital_debt_logs(paid_submission_id) where paid_submission_id is not null;
create index if not exists idx_submissions_fund_id on public.submissions(fund_id, created_at desc);
create index if not exists idx_submissions_member_id on public.submissions(member_id);
create index if not exists idx_submissions_deleted_at on public.submissions(fund_id, deleted_at);
create index if not exists idx_fund_audit_logs_fund_id on public.fund_audit_logs(fund_id, created_at desc);
create index if not exists idx_fund_admins_fund_id on public.fund_admins(fund_id);
create index if not exists idx_fund_admins_email on public.fund_admins(email);

-- Bật RLS để khóa truy cập trực tiếp từ anon/public; server dùng service_role key để đọc/ghi có kiểm soát.
alter table public.funds enable row level security;
alter table public.capital_members enable row level security;
alter table public.capital_debt_logs enable row level security;
alter table public.submissions enable row level security;
alter table public.fund_audit_logs enable row level security;
alter table public.fund_admins enable row level security;

grant all privileges on table public.funds, public.capital_members, public.capital_debt_logs, public.submissions, public.fund_audit_logs, public.fund_admins to service_role;

-- Storage buckets (qr-codes: public read, payment-proofs: private, chỉ đọc qua signed URL ở trang Admin)
insert into storage.buckets (id, name, public)
values ('qr-codes', 'qr-codes', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;
