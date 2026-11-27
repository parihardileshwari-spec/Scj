-- 1. Student aur Admin profile table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  class_name text,
  roll_no text,
  role text not null default 'student' check (role in ('student', 'admin')),
  updated_at timestamptz default now()
);

-- 2. School data table (Admin se update hone wala data/notes)
create table if not exists public.school_data (
  id uuid primary key default gen_random_uuid(),
  category text not null, -- 'info', 'teacher', 'notice', 'note'
  title text not null,
  content text not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz default now()
);

-- 3. Student uploads table (Student submit kare, Admin approve kare)
create table if not exists public.student_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null,
  class_name text not null,
  roll_no text not null,
  title text not null,
  description text,
  file_url text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz default now()
);

-- 4. Comments table (Logged-in students ke comments)
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null,
  class_name text not null,
  roll_no text not null,
  target_type text not null default 'general',
  target_id text,
  comment_text text not null,
  created_at timestamptz default now()
);

-- Row Level Security (RLS) enable karein
alter table public.profiles enable row level security;
alter table public.school_data enable row level security;
alter table public.student_uploads enable row level security;
alter table public.comments enable row level security;

-- Helper function: kya user admin hai?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- PROFILES POLICIES
create policy "Profiles readable by owner or admin"
on public.profiles for select
using (auth.uid() = id or public.is_admin());

create policy "Users can insert their own student profile"
on public.profiles for insert
with check (auth.uid() = id and role = 'student');

create policy "Users can update own non-role profile fields"
on public.profiles for update
using (auth.uid() = id)
with check (
  auth.uid() = id
  and role = (select role from public.profiles where id = auth.uid())
);

-- SCHOOL_DATA POLICIES
create policy "School data is publicly readable"
on public.school_data for select
using (true);

create policy "Only admin can insert school data"
on public.school_data for insert
with check (public.is_admin());

create policy "Only admin can update school data"
on public.school_data for update
using (public.is_admin())
with check (public.is_admin());

create policy "Only admin can delete school data"
on public.school_data for delete
using (public.is_admin());

-- STUDENT_UPLOADS POLICIES
create policy "Approved uploads visible to all, own or admin visible always"
on public.student_uploads for select
using (status = 'approved' or auth.uid() = user_id or public.is_admin());

create policy "Authenticated students with class & roll_no can upload"
on public.student_uploads for insert
with check (
  auth.uid() = user_id
  and status = 'pending'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.class_name is not null and btrim(p.class_name) <> ''
      and p.roll_no is not null and btrim(p.roll_no) <> ''
  )
);

create policy "Only admin can update upload status"
on public.student_uploads for update
using (public.is_admin())
with check (public.is_admin());

-- COMMENTS POLICIES
create policy "Comments are readable"
on public.comments for select
using (true);

create policy "Authenticated students with class & roll_no can comment"
on public.comments for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.class_name is not null and btrim(p.class_name) <> ''
      and p.roll_no is not null and btrim(p.roll_no) <> ''
  )
);

create policy "Owner or admin can delete comment"
on public.comments for delete
using (auth.uid() = user_id or public.is_admin());
