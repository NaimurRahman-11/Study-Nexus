-- Migration 003: BCS Syllabus Topic Tree & Yellow Image Highlight Bounding Boxes
-- Run once in Supabase Dashboard -> SQL Editor -> New Query

alter table public.facts
  add column if not exists syllabus_section text,
  add column if not exists syllabus_topic text,
  add column if not exists highlight_bbox real[]; -- [ymin, xmin, ymax, xmax] normalized 0-1000

alter table public.concepts
  add column if not exists syllabus_section text,
  add column if not exists syllabus_topic text;

create index if not exists idx_facts_syllabus_topic
  on public.facts(user_id, subject_id, syllabus_topic);

create index if not exists idx_concepts_syllabus_topic
  on public.concepts(user_id, syllabus_topic);

notify pgrst, 'reload schema';
