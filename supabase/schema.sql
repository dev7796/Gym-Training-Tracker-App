-- =====================================================================
-- FitCoach — Supabase PostgreSQL schema
--
-- Run once on a fresh Supabase project (SQL Editor -> paste -> Run),
-- then run supabase/seed.sql to load the exercise library.
--
-- CONTENTS
--   1. Types
--   2. Tables
--   3. Helper functions used by the security policies
--   4. Triggers: profiles, links, plans, sessions, notifications
--   5. Automated badges (PR, weight loss / body fat, streak)
--   6. Public trainer directory + reminder job (RPC functions)
--   7. Row-Level Security policies and grants
--   8. Realtime
--
-- SECURITY MODEL (short version)
--   * Every table has RLS on. Nothing is readable by the anon role.
--   * A trainer can only touch rows of trainees with an ACTIVE link to them.
--   * A trainee can only SELECT their own rows. They have no INSERT,
--     UPDATE or DELETE policy on workouts, logs, measurements or badges.
--   * Notifications and badges are written by SECURITY DEFINER triggers,
--     so a client can never forge one.
--   * All units are metric in the database (kg, cm). The app converts.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. TYPES
-- ---------------------------------------------------------------------
create type public.user_role as enum ('trainer', 'trainee');
create type public.link_status as enum ('pending', 'active', 'declined', 'archived');
create type public.plan_status as enum ('draft', 'published');
create type public.muscle_category as enum ('chest', 'arms', 'legs', 'back', 'shoulders', 'core', 'cardio');
create type public.badge_type as enum ('personal_record', 'weight_loss', 'body_fat', 'streak');
create type public.notification_type as enum (
  'trainee_signup', 'link_approved', 'link_declined',
  'plan_published', 'measurement_due', 'badge_awarded'
);


-- ---------------------------------------------------------------------
-- 2. TABLES
-- ---------------------------------------------------------------------

-- One row per auth user. Created by a trigger on auth.users (section 4).
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null,
  full_name   text not null check (char_length(full_name) between 1 and 80),
  username    text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
  invite_code text unique,                       -- trainers only
  bio         text check (char_length(bio) <= 500),
  specialties text check (char_length(specialties) <= 200),
  avatar_url  text check (avatar_url is null or avatar_url ~ '^https://'),
  is_public   boolean not null default true,     -- listed in the trainer directory
  unit_system text not null default 'metric' check (unit_system in ('metric', 'imperial')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Which trainer a trainee belongs to. One trainer per trainee.
create table public.trainer_trainee_links (
  id           uuid primary key default gen_random_uuid(),
  trainer_id   uuid not null references public.profiles (id) on delete cascade,
  trainee_id   uuid not null unique references public.profiles (id) on delete cascade,
  status       public.link_status not null default 'pending',
  requested_at timestamptz not null default now(),
  responded_at timestamptz,
  check (trainer_id <> trainee_id)
);
create index trainer_trainee_links_trainer_idx on public.trainer_trainee_links (trainer_id, status);

-- Baseline facts about a trainee that do not change every two weeks.
create table public.trainee_details (
  trainee_id       uuid primary key references public.profiles (id) on delete cascade,
  height_cm        numeric(5,1) check (height_cm between 50 and 260),
  target_weight_kg numeric(5,2) check (target_weight_kg between 20 and 400),
  fitness_goals    text check (char_length(fitness_goals) <= 2000),
  injury_notes     text check (char_length(injury_notes) <= 2000),
  equipment_notes  text check (char_length(equipment_notes) <= 2000),
  updated_by       uuid references public.profiles (id) on delete set null,
  updated_at       timestamptz not null default now()
);

-- One row per weigh-in. Never overwritten, so the charts have history.
create table public.measurements (
  id           uuid primary key default gen_random_uuid(),
  trainee_id   uuid not null references public.profiles (id) on delete cascade,
  recorded_by  uuid references public.profiles (id) on delete set null,
  measured_at  timestamptz not null default now(),
  weight_kg    numeric(5,2) check (weight_kg between 20 and 400),
  body_fat_pct numeric(4,1) check (body_fat_pct between 2 and 70),
  chest_cm     numeric(5,1) check (chest_cm between 10 and 300),
  waist_cm     numeric(5,1) check (waist_cm between 10 and 300),
  hips_cm      numeric(5,1) check (hips_cm between 10 and 300),
  arms_cm      numeric(5,1) check (arms_cm between 10 and 300),
  thighs_cm    numeric(5,1) check (thighs_cm between 10 and 300),
  notes        text check (char_length(notes) <= 1000),
  created_at   timestamptz not null default now()
);
create index measurements_trainee_idx on public.measurements (trainee_id, measured_at desc);

-- Exercise library. Global rows come from seed.sql; trainers add their own.
create table public.exercises (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 2 and 80),
  category       public.muscle_category not null,
  target_muscles text[] not null default '{}',
  equipment      text check (char_length(equipment) <= 60),
  form_cues      text[] not null default '{}',
  image_url      text check (image_url is null or image_url ~ '^https://'),
  is_global      boolean not null default false,
  created_by     uuid references public.profiles (id) on delete cascade,
  created_at     timestamptz not null default now(),
  check ((is_global and created_by is null) or (not is_global and created_by is not null))
);
create unique index exercises_global_name_idx on public.exercises (lower(name)) where is_global;
create unique index exercises_custom_name_idx on public.exercises (created_by, lower(name)) where not is_global;
create index exercises_category_idx on public.exercises (category);

-- A plan is a draft until the trainer shares it.
create table public.workout_plans (
  id           uuid primary key default gen_random_uuid(),
  trainer_id   uuid not null references public.profiles (id) on delete cascade,
  trainee_id   uuid not null references public.profiles (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  notes        text check (char_length(notes) <= 2000),
  status       public.plan_status not null default 'draft',
  source       text not null default 'manual' check (source in ('manual', 'ai')),
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index workout_plans_trainee_idx on public.workout_plans (trainee_id, status);
create index workout_plans_trainer_idx on public.workout_plans (trainer_id);

create table public.workout_days (
  id         uuid primary key default gen_random_uuid(),
  plan_id    uuid not null references public.workout_plans (id) on delete cascade,
  day_number smallint not null check (day_number between 1 and 14),
  title      text not null check (char_length(title) between 1 and 80),   -- e.g. "Day 1 / Monday"
  weekday    smallint check (weekday between 0 and 6),                      -- 0 = Sunday
  focus      text check (char_length(focus) <= 120),
  notes      text check (char_length(notes) <= 1000),
  unique (plan_id, day_number)
);

create table public.workout_exercises (
  id           uuid primary key default gen_random_uuid(),
  day_id       uuid not null references public.workout_days (id) on delete cascade,
  exercise_id  uuid not null references public.exercises (id) on delete restrict,
  position     smallint not null default 0 check (position between 0 and 100),
  target_sets  smallint not null default 3 check (target_sets between 1 and 20),
  target_reps  text not null default '10' check (char_length(target_reps) between 1 and 20),
  rest_seconds smallint not null default 60 check (rest_seconds between 0 and 900),
  notes        text check (char_length(notes) <= 500)
);
create index workout_exercises_day_idx on public.workout_exercises (day_id, position);

-- One live training session (the header). Its sets live in session_logs.
create table public.workout_sessions (
  id           uuid primary key default gen_random_uuid(),
  trainee_id   uuid not null references public.profiles (id) on delete cascade,
  trainer_id   uuid not null references public.profiles (id) on delete cascade,
  plan_id      uuid references public.workout_plans (id) on delete set null,
  day_id       uuid references public.workout_days (id) on delete set null,
  started_at   timestamptz not null default now(),
  completed_at timestamptz,
  notes        text check (char_length(notes) <= 1000)
);
create index workout_sessions_trainee_idx on public.workout_sessions (trainee_id, started_at desc);

-- One row per set actually lifted.
create table public.session_logs (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.workout_sessions (id) on delete cascade,
  trainee_id          uuid not null references public.profiles (id) on delete cascade,
  exercise_id         uuid not null references public.exercises (id) on delete restrict,
  workout_exercise_id uuid references public.workout_exercises (id) on delete set null,
  set_number          smallint not null default 1 check (set_number between 1 and 50),
  weight_kg           numeric(6,2) not null default 0 check (weight_kg between 0 and 1000),
  reps                smallint not null check (reps between 0 and 500),
  notes               text check (char_length(notes) <= 500),
  logged_by           uuid references public.profiles (id) on delete set null,
  logged_at           timestamptz not null default now()
);
create index session_logs_history_idx on public.session_logs (trainee_id, exercise_id, logged_at desc);
create index session_logs_session_idx on public.session_logs (session_id);

-- dedupe_key stops the same badge being awarded twice.
create table public.badges (
  id          uuid primary key default gen_random_uuid(),
  trainee_id  uuid not null references public.profiles (id) on delete cascade,
  type        public.badge_type not null,
  title       text not null check (char_length(title) <= 120),
  description text check (char_length(description) <= 500),
  metadata    jsonb not null default '{}'::jsonb,
  dedupe_key  text not null,
  awarded_at  timestamptz not null default now(),
  unique (trainee_id, dedupe_key)
);
create index badges_trainee_idx on public.badges (trainee_id, awarded_at desc);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       public.notification_type not null,
  title      text not null check (char_length(title) <= 160),
  body       text check (char_length(body) <= 500),
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;


-- ---------------------------------------------------------------------
-- 3. HELPER FUNCTIONS FOR THE POLICIES
-- SECURITY DEFINER so a policy can look at the link table without
-- recursing into that table's own policies. Each one only answers a
-- yes/no question about the CALLER (auth.uid()), never about anyone else.
-- ---------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

create or replace function public.is_trainer()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select p.role = 'trainer' from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

-- True when the caller is a trainer with an ACTIVE link to this trainee.
create or replace function public.is_active_trainer_of(p_trainee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.trainer_trainee_links l
    join public.profiles p on p.id = l.trainer_id
    where l.trainer_id = (select auth.uid())
      and l.trainee_id = p_trainee
      and l.status = 'active'
      and p.role = 'trainer'
  );
$$;

-- True when the caller is the trainer on a pending OR active link
-- (lets a trainer see who is asking to join before approving).
create or replace function public.is_linked_trainer_of(p_trainee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trainer_trainee_links l
    where l.trainer_id = (select auth.uid())
      and l.trainee_id = p_trainee
      and l.status in ('pending', 'active')
  );
$$;

-- True when the caller is a trainee linked to this trainer.
create or replace function public.is_my_trainer(p_trainer uuid, p_active_only boolean default false)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trainer_trainee_links l
    where l.trainee_id = (select auth.uid())
      and l.trainer_id = p_trainer
      and (l.status = 'active' or (not p_active_only and l.status = 'pending'))
  );
$$;

create or replace function public.owns_plan(p_plan uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workout_plans wp
    where wp.id = p_plan
      and wp.trainer_id = (select auth.uid())
      and public.is_active_trainer_of(wp.trainee_id)
  );
$$;

-- Trainer who owns it, or the trainee once it is published.
create or replace function public.can_view_plan(p_plan uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workout_plans wp
    where wp.id = p_plan
      and (
        wp.trainer_id = (select auth.uid())
        or (wp.trainee_id = (select auth.uid()) and wp.status = 'published')
      )
  );
$$;

create or replace function public.owns_day(p_day uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workout_days d
    where d.id = p_day and public.owns_plan(d.plan_id)
  );
$$;

create or replace function public.can_view_day(p_day uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workout_days d
    where d.id = p_day and public.can_view_plan(d.plan_id)
  );
$$;

create or replace function public.owns_session(p_session uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.workout_sessions s
    where s.id = p_session
      and s.trainer_id = (select auth.uid())
      and public.is_active_trainer_of(s.trainee_id)
  );
$$;


-- ---------------------------------------------------------------------
-- 4. TRIGGERS
-- ---------------------------------------------------------------------

-- Keeps updated_at fresh.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger trainee_details_touch before update on public.trainee_details
  for each row execute function public.touch_updated_at();

-- Internal: write one notification. Only called from trigger functions.
create or replace function public.notify(
  p_user uuid, p_type public.notification_type, p_title text, p_body text, p_data jsonb
)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, p_type, left(p_title, 160), left(p_body, 500), coalesce(p_data, '{}'::jsonb));
$$;

-- New auth user -> profile row (+ trainer link request for trainees).
-- Everything in raw_user_meta_data is typed by the person signing up,
-- so every field is validated here and nothing is trusted.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta     jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role     public.user_role;
  v_name     text;
  v_username text;
  v_code     text;
  v_ref      text;
  v_trainer  uuid;
begin
  -- Anything that is not exactly 'trainer' becomes a trainee (least access).
  v_role := case when v_meta ->> 'role' = 'trainer' then 'trainer' else 'trainee' end;

  v_name := left(coalesce(nullif(btrim(v_meta ->> 'full_name'), ''), 'New member'), 80);

  v_username := lower(btrim(coalesce(v_meta ->> 'username', '')));
  if v_username !~ '^[a-z0-9_]{3,30}$' then
    v_username := 'user_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  end if;

  if v_role = 'trainer' then
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end if;

  begin
    insert into public.profiles (id, role, full_name, username, invite_code)
    values (new.id, v_role, v_name, v_username, v_code);
  exception when unique_violation then
    -- Username (or, very rarely, invite code) already taken: add a suffix.
    insert into public.profiles (id, role, full_name, username, invite_code)
    values (
      new.id, v_role, v_name,
      left(v_username, 22) || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
      case when v_role = 'trainer'
        then upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) end
    );
  end;

  -- Trainee picked a trainer at sign-up: by id (directory) or by code/username.
  if v_role = 'trainee' then
    v_ref := btrim(coalesce(v_meta ->> 'trainer_id', ''));
    if v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select p.id into v_trainer from public.profiles p
      where p.id = v_ref::uuid and p.role = 'trainer';
    end if;

    if v_trainer is null then
      v_ref := btrim(coalesce(v_meta ->> 'trainer_code', ''));
      if v_ref <> '' then
        select p.id into v_trainer from public.profiles p
        where p.role = 'trainer'
          and (p.invite_code = upper(v_ref) or p.username = lower(v_ref))
        limit 1;
      end if;
    end if;

    if v_trainer is not null then
      insert into public.trainer_trainee_links (trainer_id, trainee_id, status)
      values (v_trainer, new.id, 'pending');
    end if;
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Links: check roles, lock the two ids, stamp responded_at.
create or replace function public.guard_link()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.profiles p where p.id = new.trainer_id and p.role = 'trainer') then
      raise exception 'trainer_id must belong to a trainer' using errcode = '23514';
    end if;
    if not exists (select 1 from public.profiles p where p.id = new.trainee_id and p.role = 'trainee') then
      raise exception 'trainee_id must belong to a trainee' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.trainer_id <> old.trainer_id or new.trainee_id <> old.trainee_id then
    raise exception 'a link cannot be moved to another trainer or trainee' using errcode = '23514';
  end if;
  if new.status = 'pending' and old.status <> 'pending' then
    raise exception 'a link cannot go back to pending' using errcode = '23514';
  end if;
  if new.status <> old.status then
    new.responded_at := now();
  end if;
  return new;
end;
$$;

create trigger links_guard before insert or update on public.trainer_trainee_links
  for each row execute function public.guard_link();

-- Links: tell the trainer about a new request, tell the trainee the answer.
create or replace function public.notify_link_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_trainee_name text;
  v_trainer_name text;
begin
  if tg_op = 'INSERT' then
    select p.full_name into v_trainee_name from public.profiles p where p.id = new.trainee_id;
    perform public.notify(
      new.trainer_id, 'trainee_signup',
      'New trainee request',
      'New trainee ' || v_trainee_name || ' has signed up and requested to join your roster.',
      jsonb_build_object('link_id', new.id, 'trainee_id', new.trainee_id, 'trainee_name', v_trainee_name)
    );
  elsif new.status <> old.status and new.status in ('active', 'declined') then
    select p.full_name into v_trainer_name from public.profiles p where p.id = new.trainer_id;
    if new.status = 'active' then
      perform public.notify(
        new.trainee_id, 'link_approved', 'You are on the roster',
        v_trainer_name || ' approved your request. Your plans will show up here.',
        jsonb_build_object('link_id', new.id, 'trainer_id', new.trainer_id)
      );
    else
      perform public.notify(
        new.trainee_id, 'link_declined', 'Request not accepted',
        v_trainer_name || ' could not take you on right now. You can pick another trainer.',
        jsonb_build_object('link_id', new.id, 'trainer_id', new.trainer_id)
      );
    end if;
  end if;
  return null;
end;
$$;

create trigger links_notify after insert or update on public.trainer_trainee_links
  for each row execute function public.notify_link_change();

-- Plans: lock owner ids, stamp published_at, notify the trainee on share.
create or replace function public.guard_plan()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.trainer_id <> old.trainer_id or new.trainee_id <> old.trainee_id then
      raise exception 'a plan cannot be moved to another trainer or trainee' using errcode = '23514';
    end if;
    new.updated_at := now();
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
  elsif new.status = 'draft' then
    new.published_at := null;
  end if;
  return new;
end;
$$;

create trigger plans_guard before insert or update on public.workout_plans
  for each row execute function public.guard_plan();

create or replace function public.notify_plan_published()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    perform public.notify(
      new.trainee_id, 'plan_published', 'New workout plan',
      'Your trainer shared "' || new.title || '" with you.',
      jsonb_build_object('plan_id', new.id)
    );
  end if;
  return null;
end;
$$;

create trigger plans_notify after insert or update on public.workout_plans
  for each row execute function public.notify_plan_published();

-- Sessions and logs: the server fills in who did it. Client values are ignored.
create or replace function public.stamp_session()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.trainer_id := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger sessions_stamp before insert on public.workout_sessions
  for each row execute function public.stamp_session();

create or replace function public.stamp_session_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_trainee uuid;
begin
  -- The trainee always comes from the session row, never from the request.
  select s.trainee_id into v_trainee from public.workout_sessions s where s.id = new.session_id;
  if v_trainee is null then
    raise exception 'session not found' using errcode = '23503';
  end if;
  new.trainee_id := v_trainee;
  if (select auth.uid()) is not null then
    new.logged_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger session_logs_stamp before insert or update on public.session_logs
  for each row execute function public.stamp_session_log();

create or replace function public.stamp_measurement()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.recorded_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger measurements_stamp before insert on public.measurements
  for each row execute function public.stamp_measurement();


-- ---------------------------------------------------------------------
-- 5. AUTOMATED BADGES
-- Run inside the database, so a badge is awarded no matter which client
-- wrote the log, and a client can never award one to itself.
-- ---------------------------------------------------------------------

-- Every new badge tells the trainee and their active trainer.
create or replace function public.notify_badge()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name    text;
  v_trainer uuid;
begin
  select p.full_name into v_name from public.profiles p where p.id = new.trainee_id;

  perform public.notify(
    new.trainee_id, 'badge_awarded', 'Badge unlocked: ' || new.title, new.description,
    jsonb_build_object('badge_id', new.id, 'badge_type', new.type, 'trainee_id', new.trainee_id)
  );

  select l.trainer_id into v_trainer from public.trainer_trainee_links l
  where l.trainee_id = new.trainee_id and l.status = 'active';

  if v_trainer is not null then
    perform public.notify(
      v_trainer, 'badge_awarded', v_name || ' unlocked: ' || new.title, new.description,
      jsonb_build_object('badge_id', new.id, 'badge_type', new.type, 'trainee_id', new.trainee_id)
    );
  end if;
  return null;
end;
$$;

create trigger badges_notify after insert on public.badges
  for each row execute function public.notify_badge();

-- PERSONAL RECORD: a set heavier than the best from every EARLIER session.
-- The first time an exercise is logged sets the baseline (no badge).
-- At most one PR badge per exercise per session.
create or replace function public.award_pr_badge()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_prev_max numeric;
  v_exercise text;
begin
  if new.weight_kg <= 0 or new.reps <= 0 then
    return null;
  end if;

  select max(sl.weight_kg) into v_prev_max
  from public.session_logs sl
  where sl.trainee_id = new.trainee_id
    and sl.exercise_id = new.exercise_id
    and sl.session_id <> new.session_id
    and sl.reps > 0;

  if v_prev_max is null or new.weight_kg <= v_prev_max then
    return null;
  end if;

  select e.name into v_exercise from public.exercises e where e.id = new.exercise_id;

  insert into public.badges (trainee_id, type, title, description, metadata, dedupe_key)
  values (
    new.trainee_id, 'personal_record',
    'New PR: ' || v_exercise,
    'Lifted ' || trim(to_char(new.weight_kg, 'FM9990.##')) || ' kg, up from '
      || trim(to_char(v_prev_max, 'FM9990.##')) || ' kg.',
    jsonb_build_object(
      'exercise_id', new.exercise_id, 'exercise_name', v_exercise,
      'weight_kg', new.weight_kg, 'previous_kg', v_prev_max, 'session_id', new.session_id
    ),
    'pr:' || new.exercise_id || ':' || new.session_id
  )
  on conflict (trainee_id, dedupe_key) do update
    set description = excluded.description, metadata = excluded.metadata
    where (public.badges.metadata ->> 'weight_kg')::numeric < (excluded.metadata ->> 'weight_kg')::numeric;

  return null;
end;
$$;

create trigger session_logs_pr after insert or update of weight_kg, reps on public.session_logs
  for each row execute function public.award_pr_badge();

-- WEIGHT LOSS / BODY FAT: compared with the trainee's FIRST measurement.
--   one badge per 2 kg lost      (2 kg, 4 kg, 6 kg ...)
--   one badge per 1 point of body fat dropped
-- Only the newest weigh-in counts, so back-filling old data awards nothing.
create or replace function public.award_measurement_badges()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_base_weight numeric;
  v_base_fat    numeric;
  v_steps       int;
  k             int;
begin
  if exists (
    select 1 from public.measurements m
    where m.trainee_id = new.trainee_id and m.id <> new.id and m.measured_at > new.measured_at
  ) then
    return null;
  end if;

  if new.weight_kg is not null then
    select m.weight_kg into v_base_weight from public.measurements m
    where m.trainee_id = new.trainee_id and m.weight_kg is not null and m.id <> new.id
    order by m.measured_at asc limit 1;

    if v_base_weight is not null and v_base_weight > new.weight_kg then
      v_steps := least(floor((v_base_weight - new.weight_kg) / 2.0)::int, 100);
      for k in 1..v_steps loop
        insert into public.badges (trainee_id, type, title, description, metadata, dedupe_key)
        values (
          new.trainee_id, 'weight_loss',
          (k * 2) || ' kg down',
          'Lost ' || (k * 2) || ' kg since the first weigh-in.',
          jsonb_build_object('milestone_kg', k * 2, 'start_kg', v_base_weight, 'current_kg', new.weight_kg),
          'weight_loss:' || k
        )
        on conflict (trainee_id, dedupe_key) do nothing;
      end loop;
    end if;
  end if;

  if new.body_fat_pct is not null then
    select m.body_fat_pct into v_base_fat from public.measurements m
    where m.trainee_id = new.trainee_id and m.body_fat_pct is not null and m.id <> new.id
    order by m.measured_at asc limit 1;

    if v_base_fat is not null and v_base_fat > new.body_fat_pct then
      v_steps := least(floor(v_base_fat - new.body_fat_pct)::int, 60);
      for k in 1..v_steps loop
        insert into public.badges (trainee_id, type, title, description, metadata, dedupe_key)
        values (
          new.trainee_id, 'body_fat',
          'Body fat down ' || k || '%',
          'Body fat dropped ' || k || ' point' || case when k > 1 then 's' else '' end || ' since the first check-in.',
          jsonb_build_object('milestone_pct', k, 'start_pct', v_base_fat, 'current_pct', new.body_fat_pct),
          'body_fat:' || k
        )
        on conflict (trainee_id, dedupe_key) do nothing;
      end loop;
    end if;
  end if;

  return null;
end;
$$;

create trigger measurements_badges after insert on public.measurements
  for each row execute function public.award_measurement_badges();

-- CONSISTENCY STREAK: completed sessions in a row with no gap longer
-- than 7 days. Badges at 3, 5, 10, 20, 30, 50 and 100 sessions.
create or replace function public.award_streak_badge()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_streak int := 0;
  v_prev   timestamptz;
  r        record;
  t        int;
begin
  if new.completed_at is null or (tg_op = 'UPDATE' and old.completed_at is not null) then
    return null;
  end if;

  for r in
    select s.completed_at from public.workout_sessions s
    where s.trainee_id = new.trainee_id and s.completed_at is not null
    order by s.completed_at desc
    limit 200
  loop
    exit when v_prev is not null and v_prev - r.completed_at > interval '7 days';
    v_streak := v_streak + 1;
    v_prev := r.completed_at;
  end loop;

  foreach t in array array[3, 5, 10, 20, 30, 50, 100] loop
    if v_streak >= t then
      insert into public.badges (trainee_id, type, title, description, metadata, dedupe_key)
      values (
        new.trainee_id, 'streak',
        t || '-session streak',
        'Completed ' || t || ' sessions in a row without missing a week.',
        jsonb_build_object('streak', t),
        'streak:' || t
      )
      on conflict (trainee_id, dedupe_key) do nothing;
    end if;
  end loop;

  return null;
end;
$$;

create trigger sessions_streak after insert or update of completed_at on public.workout_sessions
  for each row execute function public.award_streak_badge();


-- ---------------------------------------------------------------------
-- 6. RPC FUNCTIONS
-- ---------------------------------------------------------------------

-- Public trainer directory for the sign-up page. Returns safe columns only
-- (no email, no invite code) and only trainers who chose to be listed.
create or replace function public.search_trainers(p_query text default '', p_limit int default 20)
returns table (id uuid, full_name text, username text, bio text, specialties text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, p.username, p.bio, p.specialties, p.avatar_url
  from public.profiles p
  where p.role = 'trainer'
    and p.is_public
    and (
      coalesce(btrim(p_query), '') = ''
      or p.full_name ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or p.username  ilike '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  order by p.full_name
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- Exact match on invite code or username. Works for unlisted trainers too.
create or replace function public.find_trainer_by_code(p_code text)
returns table (id uuid, full_name text, username text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, p.username
  from public.profiles p
  where p.role = 'trainer'
    and btrim(coalesce(p_code, '')) <> ''
    and (p.invite_code = upper(btrim(p_code)) or p.username = lower(btrim(p_code)))
  limit 1;
$$;

create or replace function public.username_available(p_username text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p where p.username = lower(btrim(coalesce(p_username, '')))
  );
$$;

-- Best and most recent lift per exercise for one trainee.
-- Pass p_exclude_session to get the numbers from BEFORE the live session.
-- SECURITY INVOKER: the caller's own RLS decides which logs they can see.
create or replace function public.exercise_history(
  p_trainee uuid, p_exercises uuid[], p_exclude_session uuid default null
)
returns table (
  exercise_id uuid, best_weight_kg numeric, last_weight_kg numeric,
  last_reps smallint, last_logged_at timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  select
    sl.exercise_id,
    max(sl.weight_kg) as best_weight_kg,
    (array_agg(sl.weight_kg order by sl.logged_at desc, sl.set_number desc))[1] as last_weight_kg,
    (array_agg(sl.reps order by sl.logged_at desc, sl.set_number desc))[1] as last_reps,
    max(sl.logged_at) as last_logged_at
  from public.session_logs sl
  where sl.trainee_id = p_trainee
    and sl.exercise_id = any (p_exercises)
    and sl.reps > 0
    and (p_exclude_session is null or sl.session_id <> p_exclude_session)
  group by sl.exercise_id;
$$;

-- The newest measurement date for each trainee in the list: exactly one row
-- per trainee, however long anyone's history is. Used by the roster.
-- SECURITY INVOKER: the caller's own RLS decides which trainees they can see.
create or replace function public.latest_measurements(p_trainees uuid[])
returns table (trainee_id uuid, measured_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select distinct on (m.trainee_id) m.trainee_id, m.measured_at
  from public.measurements m
  where m.trainee_id = any (p_trainees)
  order by m.trainee_id, m.measured_at desc;
$$;

-- Daily job (Vercel Cron or pg_cron). Creates one "measurement due"
-- notification per overdue trainee, at most once every 14 days, for the
-- trainer and the trainee. Returns the rows so the caller can email them.
-- Only the service role may run it.
create or replace function public.create_measurement_reminders()
returns table (trainer_id uuid, trainee_id uuid, trainee_name text, days_since int)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with due as (
    select
      l.trainer_id as t_id,
      l.trainee_id as e_id,
      p.full_name  as e_name,
      coalesce(
        (select max(m.measured_at) from public.measurements m where m.trainee_id = l.trainee_id),
        l.responded_at,
        l.requested_at
      ) as last_at
    from public.trainer_trainee_links l
    join public.profiles p on p.id = l.trainee_id
    where l.status = 'active'
  ),
  todo as (
    select d.* from due d
    where d.last_at <= now() - interval '14 days'
      and not exists (
        select 1 from public.notifications n
        where n.user_id = d.t_id
          and n.type = 'measurement_due'
          and n.data ->> 'trainee_id' = d.e_id::text
          and n.created_at > d.last_at
          and n.created_at > now() - interval '14 days'
      )
  ),
  to_trainer as (
    insert into public.notifications (user_id, type, title, body, data)
    select
      t.t_id, 'measurement_due', 'Measurements due: ' || t.e_name,
      'It has been ' || floor(extract(epoch from now() - t.last_at) / 86400)::int
        || ' days since the last check-in for ' || t.e_name || '.',
      jsonb_build_object('trainee_id', t.e_id, 'trainee_name', t.e_name)
    from todo t
    returning 1
  ),
  to_trainee as (
    insert into public.notifications (user_id, type, title, body, data)
    select
      t.e_id, 'measurement_due', 'Check-in time',
      'Your bi-weekly measurements are due. Ask your trainer to record them.',
      jsonb_build_object('trainee_id', t.e_id)
    from todo t
    returning 1
  )
  select t.t_id, t.e_id, t.e_name,
         floor(extract(epoch from now() - t.last_at) / 86400)::int
  from todo t;
end;
$$;

-- Optional: run the reminder job inside Postgres instead of Vercel Cron.
-- Enable the pg_cron extension in Supabase first, then run:
--   select cron.schedule('measurement-reminders', '0 13 * * *',
--     $$select public.create_measurement_reminders()$$);


-- ---------------------------------------------------------------------
-- 7. ROW-LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles              enable row level security;
alter table public.trainer_trainee_links enable row level security;
alter table public.trainee_details       enable row level security;
alter table public.measurements          enable row level security;
alter table public.exercises             enable row level security;
alter table public.workout_plans         enable row level security;
alter table public.workout_days          enable row level security;
alter table public.workout_exercises     enable row level security;
alter table public.workout_sessions      enable row level security;
alter table public.session_logs          enable row level security;
alter table public.badges                enable row level security;
alter table public.notifications         enable row level security;

-- The anon role (not signed in) gets nothing on any table.
revoke all on
  public.profiles, public.trainer_trainee_links, public.trainee_details,
  public.measurements, public.exercises, public.workout_plans,
  public.workout_days, public.workout_exercises, public.workout_sessions,
  public.session_logs, public.badges, public.notifications
from anon;

-- ---- profiles -------------------------------------------------------
-- See yourself, your trainees (pending or active), and your own trainer.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_linked_trainer_of(id)
    or public.is_my_trainer(id)
  );

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Rows are created by the sign-up trigger only. role, username and
-- invite_code can never be changed by the user (no column grant).
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, bio, specialties, avatar_url, is_public, unit_system)
  on public.profiles to authenticated;

-- ---- trainer_trainee_links -----------------------------------------
create policy links_select on public.trainer_trainee_links
  for select to authenticated
  using (trainer_id = (select auth.uid()) or trainee_id = (select auth.uid()));

-- A trainee may ask ONE trainer to take them on. Always starts as pending.
create policy links_insert_trainee on public.trainer_trainee_links
  for insert to authenticated
  with check (
    trainee_id = (select auth.uid())
    and status = 'pending'
    and public.current_user_role() = 'trainee'
  );

-- Only the trainer answers the request (approve / decline / archive).
create policy links_update_trainer on public.trainer_trainee_links
  for update to authenticated
  using (trainer_id = (select auth.uid()) and public.is_trainer())
  with check (trainer_id = (select auth.uid()));

create policy links_delete on public.trainer_trainee_links
  for delete to authenticated
  using (
    (trainer_id = (select auth.uid()) and public.is_trainer())
    or (trainee_id = (select auth.uid()) and status in ('pending', 'declined'))
  );

revoke update on public.trainer_trainee_links from authenticated;
grant update (status) on public.trainer_trainee_links to authenticated;

-- ---- trainee_details ------------------------------------------------
create policy trainee_details_select on public.trainee_details
  for select to authenticated
  using (trainee_id = (select auth.uid()) or public.is_active_trainer_of(trainee_id));

create policy trainee_details_insert on public.trainee_details
  for insert to authenticated
  with check (public.is_active_trainer_of(trainee_id));

create policy trainee_details_update on public.trainee_details
  for update to authenticated
  using (public.is_active_trainer_of(trainee_id))
  with check (public.is_active_trainer_of(trainee_id));

create policy trainee_details_delete on public.trainee_details
  for delete to authenticated
  using (public.is_active_trainer_of(trainee_id));

-- ---- measurements ---------------------------------------------------
create policy measurements_select on public.measurements
  for select to authenticated
  using (trainee_id = (select auth.uid()) or public.is_active_trainer_of(trainee_id));

create policy measurements_insert on public.measurements
  for insert to authenticated
  with check (public.is_active_trainer_of(trainee_id));

create policy measurements_update on public.measurements
  for update to authenticated
  using (public.is_active_trainer_of(trainee_id))
  with check (public.is_active_trainer_of(trainee_id));

create policy measurements_delete on public.measurements
  for delete to authenticated
  using (public.is_active_trainer_of(trainee_id));

-- ---- exercises ------------------------------------------------------
-- Everyone signed in reads the global library. Custom exercises are seen
-- by the trainer who made them and by that trainer's active trainees.
create policy exercises_select on public.exercises
  for select to authenticated
  using (
    is_global
    or created_by = (select auth.uid())
    or public.is_my_trainer(created_by, true)
  );

create policy exercises_insert on public.exercises
  for insert to authenticated
  with check (not is_global and created_by = (select auth.uid()) and public.is_trainer());

create policy exercises_update on public.exercises
  for update to authenticated
  using (not is_global and created_by = (select auth.uid()) and public.is_trainer())
  with check (not is_global and created_by = (select auth.uid()) and public.is_trainer());

create policy exercises_delete on public.exercises
  for delete to authenticated
  using (not is_global and created_by = (select auth.uid()) and public.is_trainer());

-- ---- workout_plans --------------------------------------------------
-- A trainee sees a plan only after it is published.
create policy plans_select on public.workout_plans
  for select to authenticated
  using (
    trainer_id = (select auth.uid())
    or (trainee_id = (select auth.uid()) and status = 'published')
  );

create policy plans_insert on public.workout_plans
  for insert to authenticated
  with check (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id));

create policy plans_update on public.workout_plans
  for update to authenticated
  using (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id))
  with check (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id));

create policy plans_delete on public.workout_plans
  for delete to authenticated
  using (trainer_id = (select auth.uid()) and public.is_trainer());

-- ---- workout_days ---------------------------------------------------
create policy days_select on public.workout_days
  for select to authenticated using (public.can_view_plan(plan_id));
create policy days_insert on public.workout_days
  for insert to authenticated with check (public.owns_plan(plan_id));
create policy days_update on public.workout_days
  for update to authenticated
  using (public.owns_plan(plan_id)) with check (public.owns_plan(plan_id));
create policy days_delete on public.workout_days
  for delete to authenticated using (public.owns_plan(plan_id));

-- ---- workout_exercises ----------------------------------------------
create policy workout_exercises_select on public.workout_exercises
  for select to authenticated using (public.can_view_day(day_id));
create policy workout_exercises_insert on public.workout_exercises
  for insert to authenticated with check (public.owns_day(day_id));
create policy workout_exercises_update on public.workout_exercises
  for update to authenticated
  using (public.owns_day(day_id)) with check (public.owns_day(day_id));
create policy workout_exercises_delete on public.workout_exercises
  for delete to authenticated using (public.owns_day(day_id));

-- ---- workout_sessions -----------------------------------------------
create policy sessions_select on public.workout_sessions
  for select to authenticated
  using (trainee_id = (select auth.uid()) or trainer_id = (select auth.uid()));

create policy sessions_insert on public.workout_sessions
  for insert to authenticated
  with check (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id));

create policy sessions_update on public.workout_sessions
  for update to authenticated
  using (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id))
  with check (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id));

create policy sessions_delete on public.workout_sessions
  for delete to authenticated
  using (trainer_id = (select auth.uid()) and public.is_active_trainer_of(trainee_id));

-- ---- session_logs ---------------------------------------------------
create policy session_logs_select on public.session_logs
  for select to authenticated
  using (trainee_id = (select auth.uid()) or public.owns_session(session_id));

create policy session_logs_insert on public.session_logs
  for insert to authenticated with check (public.owns_session(session_id));

create policy session_logs_update on public.session_logs
  for update to authenticated
  using (public.owns_session(session_id)) with check (public.owns_session(session_id));

create policy session_logs_delete on public.session_logs
  for delete to authenticated using (public.owns_session(session_id));

-- ---- badges ---------------------------------------------------------
create policy badges_select on public.badges
  for select to authenticated
  using (trainee_id = (select auth.uid()) or public.is_active_trainer_of(trainee_id));

create policy badges_insert on public.badges
  for insert to authenticated with check (public.is_active_trainer_of(trainee_id));

create policy badges_update on public.badges
  for update to authenticated
  using (public.is_active_trainer_of(trainee_id))
  with check (public.is_active_trainer_of(trainee_id));

create policy badges_delete on public.badges
  for delete to authenticated using (public.is_active_trainer_of(trainee_id));

-- ---- notifications --------------------------------------------------
-- Read and dismiss your own. There is NO insert policy: only the
-- triggers above and the service role can create a notification.
create policy notifications_select on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy notifications_delete on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---- function grants ------------------------------------------------
-- Postgres lets everyone run a new function by default. Lock that down.
revoke execute on all functions in schema public from public, anon;

grant execute on function
  public.current_user_role(), public.is_trainer(),
  public.is_active_trainer_of(uuid), public.is_linked_trainer_of(uuid),
  public.is_my_trainer(uuid, boolean),
  public.owns_plan(uuid), public.can_view_plan(uuid),
  public.owns_day(uuid), public.can_view_day(uuid), public.owns_session(uuid),
  public.exercise_history(uuid, uuid[], uuid),
  public.latest_measurements(uuid[])
to authenticated, service_role;

-- The sign-up page runs these before the person has an account.
grant execute on function
  public.search_trainers(text, int),
  public.find_trainer_by_code(text),
  public.username_available(text)
to anon, authenticated, service_role;

-- Internal helpers and the cron job: never callable from a browser.
revoke execute on function
  public.notify(uuid, public.notification_type, text, text, jsonb),
  public.create_measurement_reminders()
from authenticated;
grant execute on function public.create_measurement_reminders() to service_role;


-- ---------------------------------------------------------------------
-- 8. REALTIME — push new notifications to the signed-in user.
-- Realtime applies the SELECT policy above, so each user only ever
-- receives their own rows.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
