-- Smart Attendance. Run once in an empty project's SQL Editor.
begin;
create table public.todos(title text not null);
alter table public.todos enable row level security;
revoke all on public.todos from public,anon,authenticated;
grant select on public.todos to anon,authenticated;
create policy connection_test on public.todos for select using(true);
insert into public.todos values ('Attendance connection ready');
create table public.sections(id text primary key,name text not null,year text not null);
insert into public.sections values ('s1','Section A','4'),('s2','Section B','4'),('s3','Section C','3');
create table public.subjects(id text primary key,name text not null,code text unique not null);
insert into public.subjects values ('sub1','Blockchain Technology & Cryptography','CS801'),('sub2','Distributed Cloud Architecture','CS802'),('sub3','Machine Learning & Neural Nets','CS803');
create table public.students(
 id uuid primary key references auth.users on delete cascade,
 name text not null,email text not null,usn text unique not null check(length(trim(usn))>0),
 section_id text not null references public.sections,parent_name text,parent_phone text);
create table public.teachers(
 id uuid primary key references auth.users on delete cascade,
 name text not null,email text not null,department text,
 is_verified boolean not null default false,
 assigned_sections text[] not null default '{s1}',assigned_subjects text[] not null default '{sub1}');
create table public.face_enrollments(student_id uuid primary key references public.students on delete cascade,
 face_image text not null check(face_image like 'data:image/jpeg;base64,%' and length(face_image)<500000),created_at timestamptz default now());
create table public.active_sessions(
 id text primary key,teacher_id uuid not null references public.teachers,
 subject_id text not null references public.subjects,section_id text not null references public.sections,
 started_at timestamptz not null default now(),timer_minutes int not null check(timer_minutes between 1 and 60),
 teacher_lat double precision not null check(teacher_lat between -90 and 90),
 teacher_lng double precision not null check(teacher_lng between -180 and 180),
 hash text,present_students uuid[] not null default '{}');
create table public.attendance_records(id text primary key,student_id uuid references public.students not null,
 teacher_id uuid references public.teachers not null,subject_id text references public.subjects not null,
 date date not null,time time not null,status text not null check(status in ('Present','Absent')),verified boolean not null);
-- 8. NON-COMPLIANCE (NC) RECORDS TABLE
CREATE TABLE IF NOT EXISTS public.nc_records (
    id TEXT PRIMARY KEY,
    teacher_id uuid not null references public.teachers,
    student_id uuid not null references public.students,
    subject_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    date TEXT NOT NULL,
    hash TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. MARKS TABLE (CIE 1, CIE 2, SEE)
CREATE TABLE IF NOT EXISTS public.marks (
    id TEXT PRIMARY KEY,
    student_id uuid not null references public.students,
    student_name TEXT NOT NULL,
    usn TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    section_id TEXT NOT NULL,
    cie1 DOUBLE PRECISION,
    cie2 DOUBLE PRECISION,
    see DOUBLE PRECISION,
    max_cie1 DOUBLE PRECISION DEFAULT 50.0,
    max_cie2 DOUBLE PRECISION DEFAULT 50.0,
    max_see DOUBLE PRECISION DEFAULT 100.0,
    updated_by TEXT DEFAULT '',
    updated_at TEXT DEFAULT '',
    locked BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. MARKS CONFIG TABLE (Subject Locking)
CREATE TABLE IF NOT EXISTS public.marks_config (
    subject_id TEXT PRIMARY KEY,
    locked BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
-- Keep account passwords in Supabase Auth. User metadata cannot grant staff access.
create function public.attendance_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare m jsonb:=new.raw_user_meta_data;
begin
 if m->>'attendance_role'='student' then
 insert into public.students values(new.id,m->>'name',new.email,upper(trim(m->>'usn')),m->>'sectionId',m->>'parentName',m->>'parentPhone');
 elsif m->>'attendance_role'='teacher' then
 insert into public.teachers(id,name,email,department) values(new.id,m->>'name',new.email,m->>'department');
 end if;
 return new;
end $$;
revoke all on function public.attendance_profile() from public,anon,authenticated;
create trigger attendance_signup after insert on auth.users for each row execute function public.attendance_profile();

do $$
declare t text;
begin
 foreach t in array array['sections','subjects','students','teachers','face_enrollments','active_sessions','attendance_records','marks','marks_config','nc_records'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
grant select on public.sections,public.subjects to anon;
create policy catalog on public.sections for select using(true);
create policy catalog on public.subjects for select using(true);
create policy self on public.teachers for select using(id=auth.uid());
create policy roster on public.students for select using(id=auth.uid() or exists(select 1 from public.teachers t where t.id=auth.uid() and t.is_verified and section_id=any(t.assigned_sections)));
grant insert on public.face_enrollments to authenticated;
create policy own_face on public.face_enrollments for select using(student_id=auth.uid());
create policy first_face on public.face_enrollments for insert with check(student_id=auth.uid());
grant insert(id,teacher_id,subject_id,section_id,timer_minutes,teacher_lat,teacher_lng,hash) on public.active_sessions to authenticated;
create policy read_sessions on public.active_sessions for select using(teacher_id=auth.uid());
create policy start_session on public.active_sessions for insert with check(teacher_id=auth.uid() and exists(select 1 from public.teachers t where t.id=auth.uid() and t.is_verified and section_id=any(t.assigned_sections) and subject_id=any(t.assigned_subjects)));
create policy own_history on public.attendance_records for select using(student_id=auth.uid() or teacher_id=auth.uid());
create policy own_marks on public.marks for select using(student_id=auth.uid());
grant insert,update,delete on public.marks to authenticated;
create policy grade on public.marks for all using(exists(select 1 from public.teachers t join public.students s on s.id=marks.student_id where t.id=auth.uid() and t.is_verified and s.section_id=marks.section_id and s.section_id=any(t.assigned_sections) and marks.subject_id=any(t.assigned_subjects)));
create policy locks on public.marks_config for select using(auth.uid() is not null);
grant insert on public.nc_records to authenticated;
create policy read_nc on public.nc_records for select using(student_id=auth.uid() or teacher_id=auth.uid());
create policy write_nc on public.nc_records for insert with check(teacher_id=auth.uid() and exists(select 1 from public.students s join public.teachers t on t.id=auth.uid() where s.id=student_id and t.is_verified and subject_id=any(t.assigned_subjects)));

-- Students can only look up the session encoded in a scanned QR.
create function public.scan_session(sid text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.active_sessions;
begin
 select a.* into s from public.active_sessions a join public.students u on u.section_id=a.section_id
 join public.teachers t on t.id=a.teacher_id and t.is_verified
 where a.id=sid and u.id=auth.uid() and clock_timestamp() between a.started_at and a.started_at+make_interval(mins=>a.timer_minutes);
 if not found then raise exception 'Expired session or wrong section'; end if;
 if auth.uid()=any(s.present_students) then raise exception 'Already checked in'; end if;
 return to_jsonb(s)-'present_students';
end $$;

create function public.check_in(sid text,lat float8,lng float8,accuracy float8) returns boolean language plpgsql security definer set search_path='' as $$
declare s public.active_sessions; a float8;
begin
 select * into s from public.active_sessions where id=sid for update;
 perform public.scan_session(sid);
 if not exists(select 1 from public.face_enrollments where student_id=auth.uid()) then raise exception 'Face enrollment required'; end if;
 if (lat between -90 and 90 and lng between -180 and 180 and accuracy>0 and accuracy<=20) is not true then raise exception 'Invalid GPS'; end if;
 a:=sin(radians(lat-s.teacher_lat)/2)^2+cos(radians(lat))*cos(radians(s.teacher_lat))*sin(radians(lng-s.teacher_lng)/2)^2;
 if a>=sin(10.0/6371000)^2 then raise exception 'Outside 20 m radius'; end if;
 update public.active_sessions set present_students=array_append(present_students,auth.uid()) where id=sid;
 return true;
end $$;
create function public.close_session(sid text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.active_sessions;
begin
 delete from public.active_sessions where id=sid and teacher_id=auth.uid() and exists(select 1 from public.teachers t where t.id=auth.uid() and t.is_verified) returning * into s;
 if not found then raise exception 'Session unavailable'; end if;
 insert into public.attendance_records
 select sid||'_'||id,id,s.teacher_id,s.subject_id,current_date,localtime,
 case when id=any(s.present_students) then 'Present' else 'Absent' end,id=any(s.present_students)
 from public.students where section_id=s.section_id;
 return to_jsonb(s);
end $$;
revoke all on function public.scan_session(text),public.check_in(text,float8,float8,float8),public.close_session(text) from public,anon;
grant execute on function public.scan_session(text),public.check_in(text,float8,float8,float8),public.close_session(text) to authenticated;
create table public.admins(id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from public,anon,authenticated;
grant select on public.admins to authenticated;
create policy own_admin on public.admins for select using(id=auth.uid());
create policy staff_list on public.teachers for select using(exists(select 1 from public.admins where id=auth.uid()));
grant update(is_verified) on public.teachers to authenticated;
create policy approve on public.teachers for update using(exists(select 1 from public.admins where id=auth.uid()));
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
 alter publication supabase_realtime add table public.active_sessions;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
