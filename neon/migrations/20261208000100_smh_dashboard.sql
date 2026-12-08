-- SMH dashboard schema for Neon + Managed Better Auth.
-- Aggregate marketing data only. Never store patient or clinical information.
create schema if not exists smh;

create table if not exists smh.department_status (
  department_key text primary key check (department_key in (
    'competitors','research_development','quality_management','video_studio',
    'global_hospitals','audience_growth','human_resources','free_tools'
  )),
  status text not null default 'not_started'
    check (status in ('not_started','in_progress','completed','blocked')),
  updated_at timestamptz not null default now(),
  updated_by uuid references neon_auth."user"(id)
);

create table if not exists smh.marketing_reports (
  id bigint generated always as identity primary key,
  period_label text not null check (char_length(period_label) between 1 and 80),
  views bigint check (views is null or views >= 0),
  reach bigint check (reach is null or reach >= 0),
  engagements bigint check (engagements is null or engagements >= 0),
  inquiries bigint check (inquiries is null or inquiries >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references neon_auth."user"(id)
);

create index if not exists marketing_reports_created_at_idx
  on smh.marketing_reports (created_at desc);

create table if not exists smh.team_members (
  auth_user_id uuid primary key references neon_auth."user"(id) on delete cascade,
  role text not null check (role in ('admin','editor','viewer')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table smh.department_status enable row level security;
alter table smh.department_status force row level security;
alter table smh.marketing_reports enable row level security;
alter table smh.marketing_reports force row level security;
alter table smh.team_members enable row level security;
alter table smh.team_members force row level security;

-- No client grants or permissive RLS policies. Access must go through a
-- server-side API that verifies Neon Auth and enforces smh.team_members roles.
revoke all on schema smh from public;
revoke all on all tables in schema smh from public;
revoke all on all sequences in schema smh from public;
