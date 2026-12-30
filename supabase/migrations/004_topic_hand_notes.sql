-- Migration 004: Persistent Topic-Wise Hand Notes (auto-enriched on upload)
-- Run once in Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.syllabus_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_id text not null,
  subject_id uuid references public.subjects(id) on delete set null,
  hand_note text not null,
  fact_count int not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, topic_id)
);

create index if not exists idx_syllabus_notes_user_topic
  on public.syllabus_notes(user_id, topic_id);

alter table public.syllabus_notes enable row level security;

drop policy if exists "owner_all_syllabus_notes" on public.syllabus_notes;
create policy "owner_all_syllabus_notes" on public.syllabus_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.syllabus_notes to authenticated;

notify pgrst, 'reload schema';
