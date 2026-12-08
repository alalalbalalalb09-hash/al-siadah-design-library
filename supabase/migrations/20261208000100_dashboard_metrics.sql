-- SMH marketing dashboard: aggregate metrics only.
-- Never store patient identifiers, medical details, staff HR records, or credentials here.
create table if not exists public.smh_department_status (
  department_key text primary key check (department_key in (
    'competitors','research_development','quality_management','video_studio',
    'global_hospitals','audience_growth','human_resources','free_tools'
  )),
  status text not null default 'not_started'
    check (status in ('not_started','in_progress','completed','blocked')),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id)
);

create table if not exists public.smh_marketing_reports (
  id bigint generated always as identity primary key,
  period_label text not null check (char_length(period_label) between 1 and 80),
  views bigint check (views is null or views >= 0),
  reach bigint check (reach is null or reach >= 0),
  engagements bigint check (engagements is null or engagements >= 0),
  inquiries bigint check (inquiries is null or inquiries >= 0),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id)
);

create index if not exists smh_marketing_reports_created_at_idx
  on public.smh_marketing_reports (created_at desc);

alter table public.smh_department_status enable row level security;
alter table public.smh_marketing_reports enable row level security;

revoke all on public.smh_department_status from anon, authenticated;
revoke all on public.smh_marketing_reports from anon, authenticated;

grant select, insert, update, delete on public.smh_department_status to authenticated;
grant select, insert, update, delete on public.smh_marketing_reports to authenticated;
grant usage, select on sequence public.smh_marketing_reports_id_seq to authenticated;

-- Roles are stored in trusted app_metadata, never user-editable user_metadata.
-- Assign role values (admin/editor/viewer) only from the Supabase dashboard/admin API.
create policy "SMH signed-in team can read department status"
on public.smh_department_status for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor','viewer'));

create policy "SMH editors can add department status"
on public.smh_department_status for insert to authenticated
with check (
  (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor')
  and updated_by = (select auth.uid())
);

create policy "SMH editors can update department status"
on public.smh_department_status for update to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor'))
with check (
  (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor')
  and updated_by = (select auth.uid())
);

create policy "SMH admins can delete department status"
on public.smh_department_status for delete to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "SMH signed-in team can read marketing reports"
on public.smh_marketing_reports for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor','viewer'));

create policy "SMH editors can add marketing reports"
on public.smh_marketing_reports for insert to authenticated
with check (
  (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor')
  and created_by = (select auth.uid())
);

create policy "SMH editors can update marketing reports"
on public.smh_marketing_reports for update to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor'))
with check (
  (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin','editor')
  and created_by = (select auth.uid())
);

create policy "SMH admins can delete marketing reports"
on public.smh_marketing_reports for delete to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
