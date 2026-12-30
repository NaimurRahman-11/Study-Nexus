import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { getFlatTopicLabelsForSubject } from "./bcs-syllabus";
import { EMBEDDING_DIMENSIONS } from "./constants";
import { withBackoff } from "./backoff";
import { l2Normalize } from "./normalize";
import { PageExtractionSchema, type PageExtraction } from "./schemas";
import type { Concept, FactWithSource } from "./types";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment variables.");
  }
  return new GoogleGenAI({ apiKey });
}

function getFlashModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

function getEmbedModel(): string {
  return process.env.GEMINI_EMBED_MODEL?.trim() || "gemini-embedding-001";
}

const EXTRACTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    raw_text: {
      type: Type.STRING,
      description: "Clean OCR transcript of the study page in its original language(s).",
    },
    concepts: {
      type: Type.ARRAY,
      description: "Key named entities and exam-relevant concepts found on the page.",
      items: {
        type: Type.OBJECT,
        properties: {
          name_en: {
            type: Type.STRING,
            description: "Canonical English spelling (e.g., 'Pala Dynasty', 'Charyapad', 'Nepal').",
          },
          name_bn: {
            type: Type.STRING,
            nullable: true,
            description: "Standard Bengali spelling if applicable (e.g., 'পাল বংশ', 'চর্যাপদ', 'নেপাল').",
          },
          aliases: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Common alternate spellings or Bangla/English transliterations (e.g., 'Paul Dynasty', 'Pala Empire').",
          },
          category: {
            type: Type.STRING,
            enum: ["dynasty", "person", "text", "place", "event", "date", "concept", "law"],
          },
        },
        required: ["name_en", "aliases", "category"],
      },
    },
    facts: {
      type: Type.ARRAY,
      description: "Atomic, exam-ready facts extracted from the page.",
      items: {
        type: Type.OBJECT,
        properties: {
          statement: {
            type: Type.STRING,
            description: "Concise, self-contained exam-ready fact written in the SAME language as the book page (Bangla stays Bangla, English stays English).",
          },
          excerpt: {
            type: Type.STRING,
            nullable: true,
            description: "Short verbatim snippet from the page supporting this fact.",
          },
          language: {
            type: Type.STRING,
            enum: ["bn", "en", "mixed"],
          },
          importance: {
            type: Type.INTEGER,
            description: "Exam importance rating from 1 (minor) to 5 (very high yield for govt job exams).",
          },
          primary_concept_en: {
            type: Type.STRING,
            description: "Must match one of concepts[].name_en.",
          },
          related_concepts_en: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Other concepts[].name_en connected to this fact.",
          },
          syllabus_section: {
            type: Type.STRING,
            nullable: true,
            description: "Best matching BCS syllabus section for this fact from the provided list.",
          },
          syllabus_topic: {
            type: Type.STRING,
            nullable: true,
            description: "Best matching BCS syllabus topic for this fact from the provided list.",
          },
          bbox: {
            type: Type.ARRAY,
            nullable: true,
            items: { type: Type.INTEGER },
            description: "Bounding box [ymin, xmin, ymax, xmax] normalized 0-1000 locating the exact sentence/region on the page image where this fact appears.",
          },
        },
        required: ["statement", "language", "importance", "primary_concept_en", "related_concepts_en"],
      },
    },
    relations: {
      type: Type.ARRAY,
      description: "Directed relationships between concepts suitable for a cross-subject knowledge graph.",
      items: {
        type: Type.OBJECT,
        properties: {
          source_en: { type: Type.STRING },
          target_en: { type: Type.STRING },
          relation_label: {
            type: Type.STRING,
            description: "Short snake_case verb phrase like 'discovered_in', 'written_during', 'founded_by', 'capital_of', 'ruled_by'.",
          },
        },
        required: ["source_en", "target_en", "relation_label"],
      },
    },
  },
  required: ["raw_text", "concepts", "facts", "relations"],
};

export async function extractPageKnowledge(
  fileBuffer: Buffer,
  mimeType: string,
  context: { subjectName: string; bookTitle: string; pageNumber: number }
): Promise<PageExtraction> {
  const ai = getGeminiClient();
  const base64Data = fileBuffer.toString("base64");

  const syllabusHints = getFlatTopicLabelsForSubject(context.subjectName);

  const prompt = [
    `You are an expert study assistant for Bangladesh government job exams (BCS, Bank, Primary).`,
    `Read this uploaded book page carefully (it may be Bengali, English, or mixed script; handle scanned text, tables, footnotes, and Bengali numerals ০-৯).`,
    `Context: Subject="${context.subjectName}", Book="${context.bookTitle}", Printed Page=${context.pageNumber}.`,
    syllabusHints.length > 0
      ? `Official BCS Syllabus Topics for this subject (pick the BEST matching "syllabus_section" and "syllabus_topic" for each fact):\n- ${syllabusHints.join("\n- ")}`
      : "",
    `Extraction Rules (the user ONLY uploads pages they already studied and want to remember — capture ALL of their knowledge faithfully!):`,
    `1. Keep every fact's "statement" crisp, accurate, and in the ORIGINAL language of the book page (Bangla stays Bangla, English stays English).`,
    `2. Capture EVERY substantive fact from the uploaded page (dates, rules, examples, definitions, authors, discoveries, places, contributions, numbers, comparisons, exceptions) — do NOT drop facts the user intentionally uploaded to remember! Just skip pure headers, footers, page numbers, or watermarks.`,
    `3. **DIGIT & NUMBER ACCURACY (ZERO GUESSING — CRITICAL FOR EXAMS!):** Double-check EVERY digit, year, date, article number, count, and number character-by-character against the image before outputting. Pay extreme attention to similar-looking shapes:`,
    `   - Bengali digits: ৪ (4) vs ৮ (8), ১ (1) vs ৯ (9), ৩ (3) vs ৬ (6), ৭ (7) vs ২ (2), ০ (0) vs ৬ (6).`,
    `   - English digits: 3 vs 8, 4 vs 9, 1 vs 7, 5 vs 6, 0 vs 8.`,
    `   NEVER guess a digit — transcribe the exact visible shape (e.g., ২৪ stays ২৪, NEVER ২৮) and copy the exact original line into "excerpt".`,
    `4. SELECTIVE Concept Linking: ONLY create concepts[] for specific, reusable, examinable entities worth connecting across books/subjects (People like "Haraprasad Shastri", Dynasties/Eras like "Pala Dynasty", Texts like "Charyapad", Places like "Nepal", Events/Movements, or core named Syllabus Topics like "Shondhi", "Sadhu Riti"). DO NOT create concepts for generic words like "Bangla", "Literature", "Grammar", "Rule", "Example", "Importance", "Language", or "Society".`,
    `5. Always give every concept a canonical English "name_en", a Bengali "name_bn" (when relevant), and common alternate spellings/transliterations in "aliases" (e.g., for পাল বংশ include "Pala Dynasty", "Paul Dynasty", "Pala Empire").`,
    `6. For each fact, provide "bbox": [ymin, xmin, ymax, xmax] (integers 0-1000) tightly boxing the EXACT sentence or line on the image where the fact comes from, so we can highlight it in yellow.`,
    `7. Emit meaningful cross-subject relations[] (e.g., Charyapad -> discovered_by -> Haraprasad Shastri, Charyapad -> discovered_in -> Nepal, Charyapad -> written_during -> Pala Dynasty).`,
    `8. Every primary_concept_en, related_concepts_en, source_en, and target_en must match a name_en listed in concepts[].`,
    `9. Return ONLY valid JSON matching the schema.`,
  ]
    .filter(Boolean)
    .join("\n");

  let text = "";
  let lastFinishReason = "";

  // Retry once automatically if Gemini returns an empty body on a transient hiccup
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await withBackoff(() =>
      ai.models.generateContent({
        model: getFlashModel(),
        contents: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          prompt,
        ],
        config: {
          temperature: attempt === 0 ? 0 : 0.1,
          responseMimeType: "application/json",
          responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        },
      })
    );

    const directText = response.text?.trim() ?? "";
    const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
    const fallbackText = candidateParts
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim();

    text = directText || fallbackText;
    lastFinishReason = String(response.candidates?.[0]?.finishReason ?? "");

    if (text) break;
  }

  if (!text) {
    throw new Error(
      `Gemini returned an empty extraction response${
        lastFinishReason ? ` (reason: ${lastFinishReason})` : ""
      }. Click Retry to try again.`
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    throw new Error("Failed to parse JSON output from Gemini.");
  }

  return PageExtractionSchema.parse(parsedJson);
}

/**
 * Embeds one or more strings using gemini-embedding-001 at 768 dimensions with L2 normalization.
 * Supports multilingual Bengali <-> English semantic matching.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getGeminiClient();
  const model = getEmbedModel();

  const results: number[][] = [];
  // Batch in small chunks to stay gentle on free-tier RPM/TPM
  const batchSize = 20;
  for (let i = 0; i < texts.length; i += batchSize) {
    const chunk = texts.slice(i, i + batchSize);
    const response = await withBackoff(() =>
      ai.models.embedContent({
        model,
        contents: chunk,
        config: {
          outputDimensionality: EMBEDDING_DIMENSIONS,
          taskType: "SEMANTIC_SIMILARITY",
        },
      })
    );

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== chunk.length) {
      throw new Error(`Expected ${chunk.length} embeddings, received ${embeddings.length}.`);
    }
    for (const emb of embeddings) {
      results.push(l2Normalize(emb.values ?? []));
    }
  }
  return results;
}

/**
 * Synthesizes a clean verbatim book-style revision chapter with inline [^N] footnote citations.
 * Preserves exact wording & digits from uploaded book excerpts in flowing paragraphs (no bullet spam),
 * deduplicates repeated lines, and only adds connected cross-subject context in a brief separate paragraph.
 */
export async function synthesizeRevisionNote(
  concept: Concept,
  directFacts: FactWithSource[],
  connectedSummary: Array<{ name: string; relation: string; topFacts: FactWithSource[] }>,
  existingNote?: string | null
): Promise<string> {
  const ai = getGeminiClient();

  // Deduplicated source legend placed ONLY at the bottom so prose has zero inline clutter
  const sourceIndexMap = new Map<string, number>();
  const sourceLegend: string[] = [];
  const registerSource = (f: FactWithSource) => {
    const key = `${f.book_title}|${f.page_number}`;
    if (!sourceIndexMap.has(key)) {
      const idx = sourceLegend.length + 1;
      sourceIndexMap.set(key, idx);
      sourceLegend.push(`[${idx}] ${f.book_title}, p. ${f.page_number}`);
    }
  };

  // Prefer verbatim excerpt from the uploaded book image when available, falling back to statement
  const seenText = new Set<string>();
  const factLines: string[] = [];
  for (const f of directFacts) {
    const exact = (f.excerpt?.trim() || f.statement.trim()).replace(/\s+/g, " ");
    const norm = exact.toLowerCase();
    if (!exact || seenText.has(norm)) continue;
    seenText.add(norm);
    registerSource(f);
    factLines.push(exact);
  }

  const connectedLines: string[] = [];
  for (const c of connectedSummary) {
    for (const f of c.topFacts) {
      const exact = (f.excerpt?.trim() || f.statement.trim()).replace(/\s+/g, " ");
      const norm = exact.toLowerCase();
      if (!exact || seenText.has(norm)) continue;
      seenText.add(norm);
      registerSource(f);
      connectedLines.push(`[${c.name}] ${exact}`);
    }
  }

  const prompt = [
    existingNote
      ? `You are UPDATING an existing book-style revision chapter. Keep all previously captured unique sentences, REMOVE any duplicates or choppy bullets, rewrite into smooth book paragraphs using the exact wording below, and add ONLY genuinely new unique sentences.`
      : `You are assembling a clean, **book-style revision chapter** directly from the user's uploaded book pages.`,
    `Topic: ${concept.name_bn ? `${concept.name_bn} (${concept.name_en})` : concept.name_en}`,
    existingNote ? `\nExisting Chapter (preserve unique exact sentences; remove any repetition):\n${existingNote}\n` : "",
    ``,
    `Exact Verbatim Passages From Uploaded Books (use these word-for-word, preserving exact digits & spelling):`,
    factLines.length ? factLines.join("\n") : "(none)",
    ``,
    `Connected Passages From Other Topics / Subjects (put ONLY in ## Connected Notes if present):`,
    connectedLines.length ? connectedLines.join("\n") : "(none)",
    ``,
    `STRICT Verbatim Book-Style Rules:`,
    `1. **COPY EXACT CONTENT — DO NOT PARAPHRASE:** Keep the exact original sentences, wording, spelling, and especially EVERY digit/year/date/number (both Bengali ০-৯ and English 0-9) exactly as shown in the passages above. Never alter, guess, or translate words.`,
    `2. **NO BULLET LISTS — FLOWING PARAGRAPHS ONLY:** Write like a crisp printed textbook chapter using cohesive, natural paragraphs (2–5 sentences per paragraph). Do NOT use bullet points ("- ", "* ") or numbered lists in the body.`,
    `3. **ZERO REPETITION:** If two passages state the same sentence or fact (even with slightly different phrasing), include the clearest/most complete exact version ONCE.`,
    `4. **LIGHT BOLD EMPHASIS:** Bold ONLY the key exam answers inside the sentences (years, dates, founders, discoverers, counts, rules, technical terms) so the eye catches them fast while reading.`,
    `5. **OPTIONAL CONNECTED NOTES:** Only if "Connected Passages" above is non-empty, add a short final section titled \`## Connected Notes\` containing one compact cohesive paragraph weaving in those exact cross-subject passages (no duplicates, no bullets). Omit this section completely if none exist.`,
    `6. **NO INLINE CITATIONS OR FOOTNOTE NUMBERS:** Do NOT put \`[^1]\`, \`[^3, ^4]\`, \`[Book, p. 1]\`, or ANY reference markers inside the paragraphs! Keep reading completely uninterrupted. At the very bottom ONLY, include \`SOURCES:\` followed verbatim by the numbered legend below:`,
    sourceLegend.join("\n"),
    `7. **NO INVENTED FACTS & NO FILLER:** Do NOT add AI commentary, intro fluff ("Here is your summary"), "Study Coach" lists, or anything absent from the passages above.`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const response = await withBackoff(() =>
    ai.models.generateContent({
      model: getFlashModel(),
      contents: prompt,
      config: {
        temperature: 0.05,
      },
    })
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty revision summary.");
  }
  return text;
}

export interface AuditCorrection {
  factId: string;
  originalStatement: string;
  correctedStatement: string;
  correctedExcerpt: string | null;
  reason: string;
}

const AUDIT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    corrections: {
      type: Type.ARRAY,
      description: "Only facts that contain a genuine digit misread, spelling error, or factual mismatch vs the image. Empty array if all facts match the image.",
      items: {
        type: Type.OBJECT,
        properties: {
          factId: { type: Type.STRING },
          correctedStatement: {
            type: Type.STRING,
            description: "Corrected verbatim statement matching the exact text and digits visible on the image.",
          },
          correctedExcerpt: {
            type: Type.STRING,
            nullable: true,
            description: "Corrected exact verbatim line/snippet from the image.",
          },
          reason: {
            type: Type.STRING,
            description: "Short explanation of the exact mismatch (e.g., 'Digit misread: ২৮ should be ২৪').",
          },
        },
        required: ["factId", "correctedStatement", "reason"],
      },
    },
  },
  required: ["corrections"],
};

/**
 * Compares saved facts for a single uploaded book page against the ORIGINAL page image
 * to catch misread digits (e.g. ২৪ vs ২৮), typos, or factual mismatches.
 */
export async function auditPageFactsAgainstImage(
  fileBuffer: Buffer,
  mimeType: string,
  facts: Array<{ id: string; statement: string; excerpt: string | null }>
): Promise<AuditCorrection[]> {
  if (facts.length === 0) return [];
  const ai = getGeminiClient();
  const base64Data = fileBuffer.toString("base64");

  const payload = facts.map((f) => ({
    factId: f.id,
    statement: f.statement,
    excerpt: f.excerpt ?? "",
  }));

  const prompt = [
    `You are a strict proofreader verifying OCR-extracted study facts against the ORIGINAL uploaded book page image.`,
    `IMPORTANT: Read the numbers and text directly from the IMAGE FIRST without trusting the JSON below. Then compare every fact character-by-character:`,
    `- **DIGITS & NUMBERS (HIGHEST PRIORITY):** Inspect every single digit carefully for look-alike OCR errors:`,
    `  - Bengali numerals: ৪ (4, closed loop) vs ৮ (8, open right stroke), ১ (1) vs ৯ (9), ৩ (3) vs ৬ (6), ৭ (7) vs ২ (2), ০ (0) vs ৬ (6), ৫ (5) vs ৬ (6). Pay special attention to common Bengali study-book errors like ২৪ (24) misread as ২৮ (28) or vice versa.`,
    `  - English numerals: 3 vs 8, 4 vs 9, 1 vs 7, 5 vs 6, 0 vs 8.`,
    `- **NAMES, SPELLINGS & DATES:** Check author names, years, dynasty names, article numbers, counts, and Bengali conjuncts/vowel signs.`,
    `- **EXACTNESS:** If a fact accurately matches the image (even with harmless spacing differences), DO NOT report it. ONLY report genuine mismatches, misread digits, or inaccurate wording.`,
    `- Copy corrected text in the EXACT original language of the image.`,
    ``,
    `Facts to verify (JSON):`,
    JSON.stringify(payload, null, 2),
    ``,
    `Return ONLY valid JSON matching the schema with "corrections" (empty array if everything matches).`,
  ].join("\n");

  const response = await withBackoff(() =>
    ai.models.generateContent({
      model: getFlashModel(),
      contents: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        prompt,
      ],
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: AUDIT_RESPONSE_SCHEMA,
      },
    })
  );

  const directText = response.text?.trim() ?? "";
  const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
  const fallbackText = candidateParts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();
  const text = directText || fallbackText;

  if (!text) return [];

  let parsed: {
    corrections?: Array<{
      factId?: string;
      correctedStatement?: string;
      correctedExcerpt?: string | null;
      reason?: string;
    }>;
  };
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }

  const factMap = new Map(facts.map((f) => [f.id, f]));
  const results: AuditCorrection[] = [];
  for (const item of parsed.corrections ?? []) {
    if (!item.factId || !item.correctedStatement || !item.reason) continue;
    const orig = factMap.get(item.factId);
    if (!orig) continue;
    if (item.correctedStatement.trim() === orig.statement.trim()) continue;
    results.push({
      factId: item.factId,
      originalStatement: orig.statement,
      correctedStatement: item.correctedStatement.trim(),
      correctedExcerpt: item.correctedExcerpt?.trim() || orig.excerpt,
      reason: item.reason.trim(),
    });
  }
  return results;
}
