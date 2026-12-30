/**
 * Pure normalization & vector helpers (unit-testable with zero external deps).
 */

const PUNCT_REGEX = /[^\p{L}\p{M}\p{N}\s]+/gu;
const MULTI_SPACE = /\s+/g;

/**
 * Produces a stable canonical lookup key for English or Bengali concept names.
 * Applies Unicode NFC so decomposed/composed Bangla characters match identically.
 */
export function normalizeCanonicalKey(input: string): string {
  return input
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(PUNCT_REGEX, " ")
    .replace(MULTI_SPACE, " ")
    .trim();
}

/**
 * Deduplicates and trims concept aliases, excluding blank strings and exact duplicate
 * entries when compared via `normalizeCanonicalKey`.
 */
export function mergeUniqueAliases(
  existing: string[],
  additions: Array<string | null | undefined>,
  excludeKey?: string
): string[] {
  const seen = new Set<string>();
  if (excludeKey) seen.add(normalizeCanonicalKey(excludeKey));

  const out: string[] = [];
  for (const raw of [...existing, ...additions]) {
    if (!raw) continue;
    const cleaned = raw.normalize("NFC").trim();
    if (!cleaned) continue;
    const key = normalizeCanonicalKey(cleaned);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * L2-normalizes an embedding vector so cosine similarity (`<=>`) in pgvector
 * stays accurate after Matryoshka truncation (e.g. gemini-embedding-001 @ 768 dims).
 */
export function l2Normalize(values: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    sumSq += values[i] * values[i];
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) {
    return values.slice();
  }
  return values.map((v) => v / norm);
}

/**
 * Cosine similarity between two equal-length vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Formats an embedding vector as a pgvector literal string: "[0.1,0.2,...]".
 */
export function toPgVectorLiteral(values: number[]): string {
  return `[${values.map((n) => Number(n.toFixed(7))).join(",")}]`;
}

/**
 * Formats a friendly bilingual concept label, e.g. "পাল বংশ · Pala Dynasty".
 */
export function formatBilingualLabel(nameEn: string, nameBn?: string | null): string {
  const en = nameEn.trim();
  const bn = nameBn?.trim();
  if (!bn || normalizeCanonicalKey(bn) === normalizeCanonicalKey(en)) return en;
  return `${bn} · ${en}`;
}

/**
 * Human-readable relation label, e.g. "discovered_in" -> "discovered in".
 */
export function formatRelationLabel(label: string): string {
  return label.replace(/[_-]+/g, " ").trim();
}

const HIGH_VALUE_CATEGORIES = new Set(["dynasty", "person", "text", "place", "event"]);

const GENERIC_NOISE_TERMS = new Set([
  "concept",
  "topic",
  "language",
  "grammar",
  "literature",
  "history",
  "period",
  "rule",
  "example",
  "definition",
  "feature",
  "importance",
  "system",
  "society",
  "culture",
  "education",
  "bengali",
  "bangla",
  "english",
  "bangladesh",
  "বাংলা",
  "ইংরেজি",
  "বাংলাদেশ",
  "ভাষা",
  "সাহিত্য",
  "ব্যাকরণ",
  "ইতিহাস",
  "যুগ",
  "নিয়ম",
  "বৈশিষ্ট্য",
  "উদাহরণ",
  "গুরুত্ব",
  "সংজ্ঞা",
]);

/**
 * Keeps only meaningful, examinable entities worth turning into interactive clickable links
 * (e.g., Haraprasad Shastri, Pala Dynasty, Charyapad, Nepal) — never generic filler words.
 */
export function isHighValueLinkEntity(
  category: string,
  nameEn: string,
  nameBn?: string | null,
  isCrossSubject = false
): boolean {
  const enKey = normalizeCanonicalKey(nameEn);
  const bnKey = nameBn ? normalizeCanonicalKey(nameBn) : "";
  if (GENERIC_NOISE_TERMS.has(enKey) || (bnKey && GENERIC_NOISE_TERMS.has(bnKey))) {
    return false;
  }
  if (enKey.length < 3 && bnKey.length < 3) return false;
  return HIGH_VALUE_CATEGORIES.has(category) || isCrossSubject;
}

/**
 * Cleans individual alias/name terms before prose linking so short fragments
 * (like "পাল" matching inside "পালন" or "নেপাল") never create noisy false links.
 */
export function filterLinkTerms(terms: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of terms) {
    if (!raw) continue;
    const t = raw.normalize("NFC").trim();
    const key = normalizeCanonicalKey(t);
    if (!key || key.length < 3 || GENERIC_NOISE_TERMS.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}
