create schema smart_attendance;
revoke all on schema smart_attendance from public, anon, authenticated;
create table public.smart_attendance_memberships (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (char_length(trim(display_name)) between 1 and 120),
 requested_role text check (requested_role in ('student','teacher')),
 role text check (role in ('student','teacher','admin')),
 active boolean not null default false,
 created_at timestamptz not null default now(),
 check (not active or role is not null)
);
alter table public.smart_attendance_memberships enable row level security;
revoke all on public.smart_attendance_memberships from public, anon, authenticated;
grant select on public.smart_attendance_memberships to authenticated;
grant insert (user_id, display_name, requested_role) on public.smart_attendance_memberships to authenticated;
create policy "attendance members read own membership" on public.smart_attendance_memberships for select to authenticated using ((select auth.uid())=user_id);
create policy "attendance users request own membership" on public.smart_attendance_memberships for insert to authenticated with check ((select auth.uid())=user_id and role is null and not active and requested_role in ('student','teacher'));
comment on table public.smart_attendance_memberships is 'Smart Attendance only: users request access; trusted project administrators assign and activate roles. Never infer attendance roles from user metadata.';