import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTO_MERGE_SIMILARITY, SUGGEST_MERGE_SIMILARITY } from "./constants";
import { embedTexts } from "./gemini";
import { mergeUniqueAliases, normalizeCanonicalKey, toPgVectorLiteral } from "./normalize";
import type { PageExtraction } from "./schemas";

interface ExistingConceptRow {
  id: string;
  canonical_key: string;
  name_en: string;
  name_bn: string | null;
  aliases: string[];
  category?: string;
}

export interface LinkerSummary {
  conceptsCreated: number;
  conceptsMerged: number;
  mergeSuggestionsCreated: number;
  factsInserted: number;
  linksInserted: number;
  connectedSubjectIds: string[];
}

function buildConceptEmbeddingText(
  nameEn: string,
  nameBn?: string | null,
  aliases: string[] = []
): string {
  const parts = [nameEn, nameBn ?? "", ...aliases].map((s) => s.trim()).filter(Boolean);
  return Array.from(new Set(parts)).join(" | ");
}

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export async function persistPageExtraction(
  supabase: SupabaseClient,
  params: {
    userId: string;
    pageId: string;
    bookId: string;
    subjectId: string;
    pageNumber: number;
    extraction: PageExtraction;
  }
): Promise<LinkerSummary> {
  const { userId, pageId, bookId, subjectId, pageNumber, extraction } = params;

  const summary: LinkerSummary = {
    conceptsCreated: 0,
    conceptsMerged: 0,
    mergeSuggestionsCreated: 0,
    factsInserted: 0,
    linksInserted: 0,
    connectedSubjectIds: [],
  };

  // Clear previous extracted facts for this page if re-processing
  await supabase.from("facts").delete().eq("page_id", pageId).eq("user_id", userId);

  // Load existing user concepts once for fast exact/alias lookups
  const { data: existingData } = await supabase
    .from("concepts")
    .select("id, canonical_key, name_en, name_bn, aliases, category")
    .eq("user_id", userId);

  const existingConcepts: ExistingConceptRow[] = (existingData ?? []) as ExistingConceptRow[];
  const byKey = new Map<string, ExistingConceptRow>();

  for (const row of existingConcepts) {
    byKey.set(row.canonical_key, row);
    if (row.name_bn) byKey.set(normalizeCanonicalKey(row.name_bn), row);
    for (const alias of row.aliases ?? []) {
      const aKey = normalizeCanonicalKey(alias);
      if (aKey && !byKey.has(aKey)) byKey.set(aKey, row);
    }
  }

  // Ensure every concept referenced by facts/relations is represented
  const conceptMap = new Map(
    extraction.concepts.map((c) => [normalizeCanonicalKey(c.name_en), c])
  );
  for (const fact of extraction.facts) {
    for (const name of [fact.primary_concept_en, ...fact.related_concepts_en]) {
      const k = normalizeCanonicalKey(name);
      if (k && !conceptMap.has(k)) {
        conceptMap.set(k, { name_en: name.trim(), name_bn: null, aliases: [], category: "concept" });
      }
    }
  }
  for (const rel of extraction.relations) {
    for (const name of [rel.source_en, rel.target_en]) {
      const k = normalizeCanonicalKey(name);
      if (k && !conceptMap.has(k)) {
        conceptMap.set(k, { name_en: name.trim(), name_bn: null, aliases: [], category: "concept" });
      }
    }
  }

  const incomingConcepts = Array.from(conceptMap.values());
  const resolvedIdByKey = new Map<string, string>();
  const resolvedConceptById = new Map<string, ExistingConceptRow>();
  for (const c of existingConcepts) resolvedConceptById.set(c.id, c);

  // Batch embed all incoming concepts in a single API call
  const conceptTexts = incomingConcepts.map((c) =>
    buildConceptEmbeddingText(c.name_en, c.name_bn, c.aliases)
  );
  const conceptEmbeddings = await embedTexts(conceptTexts);

  for (let i = 0; i < incomingConcepts.length; i++) {
    const item = incomingConcepts[i];
    const emb = conceptEmbeddings[i];
    const key = normalizeCanonicalKey(item.name_en);
    if (!key) continue;

    // 1. Exact/alias match across English, Bengali, and known aliases
    const candidateKeys = [
      key,
      ...(item.name_bn ? [normalizeCanonicalKey(item.name_bn)] : []),
      ...item.aliases.map(normalizeCanonicalKey),
    ].filter(Boolean);

    let matched: ExistingConceptRow | undefined;
    for (const ck of candidateKeys) {
      const hit = byKey.get(ck);
      if (hit) {
        matched = hit;
        break;
      }
    }

    let suggestedPair: { id: string; similarity: number } | null = null;

    // 2. Semantic match via pgvector RPC if no exact match
    if (!matched && emb && emb.length > 0) {
      const { data: simRows } = await supabase.rpc("match_concepts", {
        p_user_id: userId,
        p_embedding: toPgVectorLiteral(emb),
        p_threshold: SUGGEST_MERGE_SIMILARITY,
        p_limit: 3,
      });

      const best = Array.isArray(simRows) && simRows.length > 0 ? simRows[0] : null;
      const bestExisting = best ? resolvedConceptById.get(best.id) : undefined;
      // Never merge or suggest merging concepts with DIFFERENT categories (e.g., person Dharmapala vs dynasty Pala Dynasty)
      const sameCategory =
        !bestExisting?.category || !item.category || bestExisting.category === item.category;

      if (best && sameCategory && best.similarity >= AUTO_MERGE_SIMILARITY) {
        matched = bestExisting ?? {
          id: best.id,
          canonical_key: best.canonical_key,
          name_en: best.name_en,
          name_bn: best.name_bn,
          aliases: best.aliases ?? [],
        };
      } else if (best && sameCategory && best.similarity >= SUGGEST_MERGE_SIMILARITY) {
        suggestedPair = { id: best.id, similarity: Number(best.similarity) };
      }
    }

    if (matched) {
      const updatedAliases = mergeUniqueAliases(
        matched.aliases ?? [],
        [item.name_en, item.name_bn, ...item.aliases],
        matched.name_en
      );
      const updatedNameBn = matched.name_bn || item.name_bn || null;

      await supabase
        .from("concepts")
        .update({
          aliases: updatedAliases,
          name_bn: updatedNameBn,
        })
        .eq("id", matched.id)
        .eq("user_id", userId);

      matched.aliases = updatedAliases;
      matched.name_bn = updatedNameBn;
      resolvedIdByKey.set(key, matched.id);
      byKey.set(key, matched);
      if (item.name_bn) byKey.set(normalizeCanonicalKey(item.name_bn), matched);
      summary.conceptsMerged += 1;
    } else {
      const cleanAliases = mergeUniqueAliases([], [item.name_bn, ...item.aliases], item.name_en);
      const { data: created, error } = await supabase
        .from("concepts")
        .insert({
          user_id: userId,
          canonical_key: key,
          name_en: item.name_en.trim(),
          name_bn: item.name_bn?.trim() || null,
          aliases: cleanAliases,
          category: item.category,
          embedding: emb ? toPgVectorLiteral(emb) : null,
        })
        .select("id, canonical_key, name_en, name_bn, aliases")
        .single();

      if (error) {
        // Race-safe fallback on unique constraint
        const { data: fallback } = await supabase
          .from("concepts")
          .select("id, canonical_key, name_en, name_bn, aliases")
          .eq("user_id", userId)
          .eq("canonical_key", key)
          .single();
        if (fallback) {
          resolvedIdByKey.set(key, fallback.id);
          byKey.set(key, fallback as ExistingConceptRow);
          resolvedConceptById.set(fallback.id, fallback as ExistingConceptRow);
        }
        continue;
      }

      const row = created as ExistingConceptRow;
      resolvedIdByKey.set(key, row.id);
      resolvedConceptById.set(row.id, row);
      byKey.set(key, row);
      if (row.name_bn) byKey.set(normalizeCanonicalKey(row.name_bn), row);
      summary.conceptsCreated += 1;

      if (suggestedPair && suggestedPair.id !== row.id) {
        const [a, b] = orderedPair(row.id, suggestedPair.id);
        const { error: suggErr } = await supabase.from("merge_suggestions").upsert(
          {
            user_id: userId,
            concept_a_id: a,
            concept_b_id: b,
            similarity: suggestedPair.similarity,
            status: "pending",
          },
          { onConflict: "user_id,concept_a_id,concept_b_id", ignoreDuplicates: true }
        );
        if (!suggErr) summary.mergeSuggestionsCreated += 1;
      }
    }
  }

  // Embed and insert UNIQUE atomic facts only (skip near-duplicates >= 0.90 cosine similarity)
  const factStatements = extraction.facts.map((f) => f.statement);
  const factEmbeddings = await embedTexts(factStatements);
  const insertedFactIds: string[] = [];

  for (let i = 0; i < extraction.facts.length; i++) {
    const f = extraction.facts[i];
    const emb = factEmbeddings[i];

    // Check if essentially identical fact already exists in user's library (avoid repeating info twice)
    let isDuplicate = false;
    if (emb && emb.length > 0) {
      const { data: dupRows } = await supabase.rpc("match_facts", {
        p_user_id: userId,
        p_embedding: toPgVectorLiteral(emb),
        p_threshold: 0.90,
        p_limit: 1,
      });
      if (Array.isArray(dupRows) && dupRows.length > 0) {
        isDuplicate = true;
      }
    }
    if (isDuplicate) {
      continue;
    }

    const factPayload: Record<string, unknown> = {
      user_id: userId,
      book_id: bookId,
      subject_id: subjectId,
      page_id: pageId,
      page_number: pageNumber,
      statement: f.statement.trim(),
      excerpt: f.excerpt?.trim() || null,
      language: f.language,
      importance: f.importance,
      embedding: emb ? toPgVectorLiteral(emb) : null,
      syllabus_section: f.syllabus_section?.trim() || null,
      syllabus_topic: f.syllabus_topic?.trim() || null,
      highlight_bbox: Array.isArray(f.bbox) && f.bbox.length === 4 ? f.bbox : null,
    };

    let { data: insertedFact, error: factErr } = await supabase
      .from("facts")
      .insert(factPayload)
      .select("id")
      .single();

    // Graceful fallback if migration 003 hasn't been executed in Supabase yet
    if (factErr && /syllabus_section|syllabus_topic|highlight_bbox|column/i.test(factErr.message)) {
      const fallbackPayload = {
        user_id: userId,
        book_id: bookId,
        subject_id: subjectId,
        page_id: pageId,
        page_number: pageNumber,
        statement: f.statement.trim(),
        excerpt: f.excerpt?.trim() || null,
        language: f.language,
        importance: f.importance,
        embedding: emb ? toPgVectorLiteral(emb) : null,
      };
      const retry = await supabase
        .from("facts")
        .insert(fallbackPayload)
        .select("id")
        .single();
      insertedFact = retry.data;
      factErr = retry.error;
    }

    if (factErr || !insertedFact) continue;
    insertedFactIds.push(insertedFact.id);
    summary.factsInserted += 1;

    const primaryId = resolvedIdByKey.get(normalizeCanonicalKey(f.primary_concept_en));
    // Also record syllabus section/topic on the primary concept so it sits inside the BCS tree
    if (primaryId && (f.syllabus_topic || f.syllabus_section)) {
      await supabase
        .from("concepts")
        .update({
          syllabus_section: f.syllabus_section?.trim() || null,
          syllabus_topic: f.syllabus_topic?.trim() || null,
        })
        .eq("id", primaryId)
        .eq("user_id", userId)
        .is("syllabus_topic", null);
    }
    const fcRows: Array<{ fact_id: string; concept_id: string; role: "primary" | "mentioned" }> = [];
    const usedIds = new Set<string>();

    if (primaryId) {
      fcRows.push({ fact_id: insertedFact.id, concept_id: primaryId, role: "primary" });
      usedIds.add(primaryId);
    }
    for (const relName of f.related_concepts_en) {
      const relId = resolvedIdByKey.get(normalizeCanonicalKey(relName));
      if (relId && !usedIds.has(relId)) {
        fcRows.push({ fact_id: insertedFact.id, concept_id: relId, role: "mentioned" });
        usedIds.add(relId);
      }
    }
    if (fcRows.length > 0) {
      await supabase.from("fact_concepts").insert(fcRows);
    }

    // Automatically link primary_concept <-> related_concepts mentioned in the same fact
    // so every uploaded fact enriches the topic cluster even if Gemini omits an explicit relation.
    if (primaryId) {
      for (const relName of f.related_concepts_en) {
        const relId = resolvedIdByKey.get(normalizeCanonicalKey(relName));
        if (!relId || relId === primaryId) continue;
        const { error: autoLinkErr } = await supabase.from("concept_links").upsert(
          {
            user_id: userId,
            source_concept_id: primaryId,
            target_concept_id: relId,
            relation_label: "related_to",
            status: "confirmed",
            evidence_fact_id: insertedFact.id,
          },
          { onConflict: "user_id,source_concept_id,target_concept_id,relation_label", ignoreDuplicates: true }
        );
        if (!autoLinkErr) summary.linksInserted += 1;
      }
    }
  }

  // Insert typed concept <-> concept edges
  const evidenceFallback = insertedFactIds[0] ?? null;
  for (const rel of extraction.relations) {
    const srcId = resolvedIdByKey.get(normalizeCanonicalKey(rel.source_en));
    const tgtId = resolvedIdByKey.get(normalizeCanonicalKey(rel.target_en));
    if (!srcId || !tgtId || srcId === tgtId) continue;

    const label = normalizeCanonicalKey(rel.relation_label).replace(/\s+/g, "_") || "related_to";
    const { error: linkErr } = await supabase.from("concept_links").upsert(
      {
        user_id: userId,
        source_concept_id: srcId,
        target_concept_id: tgtId,
        relation_label: label,
        status: "confirmed",
        evidence_fact_id: evidenceFallback,
      },
      { onConflict: "user_id,source_concept_id,target_concept_id,relation_label", ignoreDuplicates: true }
    );
    if (!linkErr) summary.linksInserted += 1;
  }

  // Discover which OTHER subjects are now connected through any matched concept on this page
  const pageConceptIds = Array.from(new Set(resolvedIdByKey.values()));
  if (pageConceptIds.length > 0) {
    const { data: crossRows } = await supabase
      .from("fact_concepts")
      .select("facts!inner(subject_id)")
      .in("concept_id", pageConceptIds);

    const otherSubjects = new Set<string>();
    for (const row of crossRows ?? []) {
      const factsVal = row.facts as unknown as { subject_id: string } | Array<{ subject_id: string }>;
      const sid = Array.isArray(factsVal) ? factsVal[0]?.subject_id : factsVal?.subject_id;
      if (sid && sid !== subjectId) otherSubjects.add(sid);
    }
    summary.connectedSubjectIds = Array.from(otherSubjects);
  }

  // Mark page done & save raw OCR text
  await supabase
    .from("source_pages")
    .update({
      raw_text: extraction.raw_text,
      status: "done",
      error_message: null,
    })
    .eq("id", pageId)
    .eq("user_id", userId);

  return summary;
}
