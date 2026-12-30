-- StudyNexus Initial Schema for Supabase Free Tier (PostgreSQL + pgvector)
-- Run this in Supabase Dashboard -> SQL Editor -> New Query

create extension if not exists vector;
create extension if not exists pgcrypto;

-- 1. Subjects (~10 govt job subjects, color-coded for Graph & Revision tags)
create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  name_bn text,
  color text not null default '#3b82f6',
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 2. Books (e.g., "MP3 Bangladesh Affairs", "Bangla Sahitya")
create table if not exists books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  title text not null,
  author text,
  edition text,
  created_at timestamptz not null default now(),
  unique (user_id, title)
);

-- 3. Uploaded Pages (one row per screenshot or PDF page -> exact citation & resume state)
create table if not exists source_pages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  page_number int not null,
  storage_path text not null,
  mime_type text not null,
  raw_text text,
  status text not null default 'pending' check (status in ('pending','processing','done','failed')),
  error_message text,
  created_at timestamptz not null default now(),
  unique (book_id, page_number)
);

-- 4. Canonical Concepts (entities unified across subjects & Bangla/English aliases)
create table if not exists concepts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  canonical_key text not null,
  name_en text not null,
  name_bn text,
  aliases text[] not null default '{}',
  category text not null default 'concept' check (category in ('dynasty','person','text','place','event','date','concept','law')),
  embedding vector(768),
  cached_summary text,
  summary_updated_at timestamptz,
  last_revised_at timestamptz,
  confidence text not null default 'unseen' check (confidence in ('unseen','learning','mastered')),
  created_at timestamptz not null default now(),
  unique (user_id, canonical_key)
);

-- 5. Atomic Facts (exam-ready bullets tied to exact book + page)
create table if not exists facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  page_id uuid not null references source_pages(id) on delete cascade,
  page_number int not null,
  statement text not null,
  excerpt text,
  language text not null default 'mixed' check (language in ('bn','en','mixed')),
  importance int not null default 3 check (importance between 1 and 5),
  embedding vector(768),
  created_at timestamptz not null default now()
);

-- 6. Fact <-> Concept join (many-to-many)
create table if not exists fact_concepts (
  fact_id uuid not null references facts(id) on delete cascade,
  concept_id uuid not null references concepts(id) on delete cascade,
  role text not null default 'mentioned' check (role in ('primary','mentioned')),
  primary key (fact_id, concept_id)
);

-- 7. Concept <-> Concept edges (typed relations for Knowledge Graph & 1-2 hop Revision)
create table if not exists concept_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_concept_id uuid not null references concepts(id) on delete cascade,
  target_concept_id uuid not null references concepts(id) on delete cascade,
  relation_label text not null,
  status text not null default 'confirmed' check (status in ('confirmed','suggested','dismissed')),
  evidence_fact_id uuid references facts(id) on delete set null,
  weight real not null default 1.0,
  created_at timestamptz not null default now(),
  unique (user_id, source_concept_id, target_concept_id, relation_label)
);

-- 8. Suggested Concept Merges (cosine 0.78 - 0.86 awaiting 1-click user confirmation)
create table if not exists merge_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  concept_a_id uuid not null references concepts(id) on delete cascade,
  concept_b_id uuid not null references concepts(id) on delete cascade,
  similarity real not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, concept_a_id, concept_b_id)
);

-- Indexes for fast retrieval & vector search
create index if not exists idx_subjects_user on subjects(user_id, sort_order);
create index if not exists idx_books_subject on books(user_id, subject_id);
create index if not exists idx_source_pages_book on source_pages(book_id, page_number);
create index if not exists idx_source_pages_status on source_pages(user_id, status);
create index if not exists idx_facts_subject on facts(user_id, subject_id);
create index if not exists idx_facts_book_page on facts(book_id, page_number);
create index if not exists idx_fact_concepts_concept on fact_concepts(concept_id);
create index if not exists idx_concepts_aliases on concepts using gin(aliases);
create index if not exists idx_concept_links_source on concept_links(user_id, source_concept_id);
create index if not exists idx_concept_links_target on concept_links(user_id, target_concept_id);
create index if not exists idx_concepts_embedding on concepts using hnsw (embedding vector_cosine_ops);
create index if not exists idx_facts_embedding on facts using hnsw (embedding vector_cosine_ops);

-- RPC: Vector search for matching concepts (cross-lingual!)
create or replace function match_concepts(
  p_user_id uuid,
  p_embedding vector(768),
  p_threshold float default 0.78,
  p_limit int default 5
)
returns table (
  id uuid,
  canonical_key text,
  name_en text,
  name_bn text,
  aliases text[],
  similarity float
)
language sql stable as $$
  select
    c.id,
    c.canonical_key,
    c.name_en,
    c.name_bn,
    c.aliases,
    (1 - (c.embedding <=> p_embedding))::float as similarity
  from concepts c
  where c.user_id = p_user_id
    and c.embedding is not null
    and 1 - (c.embedding <=> p_embedding) >= p_threshold
  order by c.embedding <=> p_embedding
  limit p_limit;
$$;

-- RPC: Vector search for related facts across subjects
create or replace function match_facts(
  p_user_id uuid,
  p_embedding vector(768),
  p_threshold float default 0.70,
  p_limit int default 15
)
returns table (
  id uuid,
  statement text,
  book_id uuid,
  subject_id uuid,
  page_number int,
  similarity float
)
language sql stable as $$
  select
    f.id,
    f.statement,
    f.book_id,
    f.subject_id,
    f.page_number,
    (1 - (f.embedding <=> p_embedding))::float as similarity
  from facts f
  where f.user_id = p_user_id
    and f.embedding is not null
    and 1 - (f.embedding <=> p_embedding) >= p_threshold
  order by f.embedding <=> p_embedding
  limit p_limit;
$$;

-- RLS Policies (every table scoped to auth.uid())
alter table subjects enable row level security;
alter table books enable row level security;
alter table source_pages enable row level security;
alter table concepts enable row level security;
alter table facts enable row level security;
alter table fact_concepts enable row level security;
alter table concept_links enable row level security;
alter table merge_suggestions enable row level security;

drop policy if exists "owner_all_subjects" on subjects;
create policy "owner_all_subjects" on subjects for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_books" on books;
create policy "owner_all_books" on books for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_source_pages" on source_pages;
create policy "owner_all_source_pages" on source_pages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_concepts" on concepts;
create policy "owner_all_concepts" on concepts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_facts" on facts;
create policy "owner_all_facts" on facts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_concept_links" on concept_links;
create policy "owner_all_concept_links" on concept_links for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_merge_suggestions" on merge_suggestions;
create policy "owner_all_merge_suggestions" on merge_suggestions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "owner_all_fact_concepts" on fact_concepts;
create policy "owner_all_fact_concepts" on fact_concepts for all
  using (exists (select 1 from facts f where f.id = fact_concepts.fact_id and f.user_id = auth.uid()))
  with check (exists (select 1 from facts f where f.id = fact_concepts.fact_id and f.user_id = auth.uid()));

-- Storage bucket: study-sources (private, 50 MB max per file)
insert into storage.buckets (id, name, public)
values ('study-sources', 'study-sources', false)
on conflict (id) do nothing;

drop policy if exists "study_sources_select_own" on storage.objects;
create policy "study_sources_select_own" on storage.objects
  for select using (bucket_id = 'study-sources' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "study_sources_insert_own" on storage.objects;
create policy "study_sources_insert_own" on storage.objects
  for insert with check (bucket_id = 'study-sources' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "study_sources_update_own" on storage.objects;
create policy "study_sources_update_own" on storage.objects
  for update using (bucket_id = 'study-sources' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "study_sources_delete_own" on storage.objects;
create policy "study_sources_delete_own" on storage.objects
  for delete using (bucket_id = 'study-sources' and (storage.foldername(name))[1] = auth.uid()::text);

-- Explicit SQL grants for `authenticated` role (RLS still restricts every row to auth.uid())
grant usage on schema public to authenticated;

grant select, insert, update, delete on table
  public.subjects,
  public.books,
  public.source_pages,
  public.concepts,
  public.facts,
  public.fact_concepts,
  public.concept_links,
  public.merge_suggestions
to authenticated;

grant execute on function public.match_concepts(uuid, vector(768), float, int) to authenticated;
grant execute on function public.match_facts(uuid, vector(768), float, int) to authenticated;

notify pgrst, 'reload schema';
