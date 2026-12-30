-- Fix: Grant SQL privileges to `authenticated` role so RLS policies can run.
-- (Safe: RLS policies still restrict every row to `auth.uid() = user_id`. Nothing granted to `anon`.)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query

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

-- Notify PostgREST to reload schema cache
notify pgrst, 'reload schema';
