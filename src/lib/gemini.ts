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
    `STRICT Quality Rules (CRITICAL — avoid junk!):`,
    `1. Keep every fact's "statement" crisp, concrete, and exam-tested, in the ORIGINAL language of the book page (Bangla stays Bangla, English stays English).`,
    `2. SKIP vague filler commentary (e.g., "It is very important in Bangla literature", "Many scholars discussed it"). Extract ONLY concrete examinable facts: WHO (founder, author, discoverer, ruler), WHEN (exact year, century, period), WHERE (place, library, capital, institution), CONTRIBUTIONS/WORKS, RULES/EXCEPTIONS, NUMBERS, and ALTERNATE NAMES.`,
    `3. ONLY create concepts[] for reusable, specific, examinable NAMED ENTITIES that could realistically link to another book/subject: specific People (e.g. "Haraprasad Shastri"), Dynasties/Eras (e.g. "Pala Dynasty"), Literary Works/Texts/Documents (e.g. "Charyapad", "Constitution of Bangladesh"), Places/Institutions (e.g. "Nepal", "Somapura Mahavihara"), Events/Movements (e.g. "Language Movement 1952"), or specific Named Topics (e.g. "Shondhi", "Sadhu Riti"). DO NOT create concepts for generic words like "Bangla", "Literature", "Grammar", "Rule", "Example", "Importance", "Language", "Period", "Formal Usage", or "Society".`,
    `4. Always give every concept a canonical English "name_en", a Bengali "name_bn" (when relevant), and common alternate spellings/transliterations in "aliases" (e.g., for পাল বংশ include "Pala Dynasty", "Paul Dynasty", "Pala Empire").`,
    `5. For each fact, provide "bbox": [ymin, xmin, ymax, xmax] (integers 0-1000) tightly boxing the EXACT sentence or line on the image where the fact comes from, so we can highlight it in yellow.`,
    `6. Emit meaningful cross-subject relations[] (e.g., Charyapad -> discovered_by -> Haraprasad Shastri, Charyapad -> discovered_in -> Nepal, Charyapad -> written_during -> Pala Dynasty).`,
    `7. Every primary_concept_en, related_concepts_en, source_en, and target_en must match a name_en listed in concepts[].`,
    `8. Return ONLY valid JSON matching the schema.`,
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
          temperature: attempt === 0 ? 0.1 : 0.25,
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
 * Synthesizes a single-sitting cross-subject revision sheet with inline [Book, p. X] citations.
 */
export async function synthesizeRevisionNote(
  concept: Concept,
  directFacts: FactWithSource[],
  connectedSummary: Array<{ name: string; relation: string; topFacts: FactWithSource[] }>,
  existingNote?: string | null
): Promise<string> {
  const ai = getGeminiClient();

  // Build deduplicated compact numbered source legend so prose stays ULTRA clean!
  const sourceIndexMap = new Map<string, number>();
  const sourceLegend: string[] = [];
  const getSourceTag = (f: FactWithSource) => {
    const key = `${f.book_title}|${f.page_number}`;
    let idx = sourceIndexMap.get(key);
    if (!idx) {
      idx = sourceLegend.length + 1;
      sourceIndexMap.set(key, idx);
      sourceLegend.push(`[${idx}] ${f.book_title}, p. ${f.page_number}`);
    }
    return `[^${idx}]`;
  };

  const factLines = directFacts.map((f) => `- ${f.statement} ${getSourceTag(f)}`);

  const connectedLines = connectedSummary.flatMap((c) =>
    c.topFacts.map((f) => `- (${c.name}) ${f.statement} ${getSourceTag(f)}`)
  );

  const prompt = [
    existingNote
      ? `You are ENRICHING an existing high-yield BCS hand-note. Keep its clean structure, REMOVE any vague filler or duplicate facts, and smoothly integrate ONLY genuinely new concrete exam facts.`
      : `You are an expert BCS mentor writing a **high-yield, interactive hand-note** (NOT a generic essay!).`,
    `Topic: ${concept.name_bn ? `${concept.name_bn} (${concept.name_en})` : concept.name_en}`,
    existingNote ? `\nExisting Hand-Note (preserve & enrich — no duplicates, no fluff):\n${existingNote}\n` : "",
    ``,
    `Unique Notes Collected From Uploaded Books:`,
    factLines.length ? factLines.join("\n") : "(none)",
    ``,
    `Connected High-Value Context (only include if genuinely relevant to exams):`,
    connectedLines.length ? connectedLines.join("\n") : "(none)",
    ``,
    `STRICT Hand-Note Rules:`,
    `- **Zero fluff:** NEVER write filler sentences like "এর গুরুত্ব অপরিসীম" or "plays an important role". Every single line MUST contain a concrete exam fact.`,
    `- Structure clearly:`,
    `  1. **## Overview** — 1–2 crisp sentences capturing the core definition + why it matters for exams.`,
    `  2. **## Key Exam Facts** — short labeled bullets (e.g., **আবিষ্কার / Discovery:**, **আবিষ্কারক / Discoverer:**, **সময়কাল / Period:**, **কর্মস্থল / অবদান / Contributions:**, **বৈশিষ্ট্য / Rules:**, **ব্যতিক্রম / Exam Trap:**) depending on what facts exist in the source notes.`,
    `  3. **## Cross-Subject Connections** — ONLY if truly connected to another subject/era/person (e.g., connecting Charyapad to Pala Dynasty in Bangladesh Affairs or Haraprasad Shastri's contributions). Omit this section if none exist.`,
    `- **Bold** the exact exam-tested answers (years, founders, discoverers, alternate names, numbers, rules).`,
    `- Keep Bengali terms in Bengali and English terms in English.`,
    `- Put ONLY tiny footnote markers like [^1] or [^2] at the end of facts (never long book names inline).`,
    `- At the very bottom, include \`SOURCES:\` followed by the numbered legend:`,
    sourceLegend.join("\n"),
    `- Do NOT invent or assume facts missing from the notes above.`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const response = await withBackoff(() =>
    ai.models.generateContent({
      model: getFlashModel(),
      contents: prompt,
      config: {
        temperature: 0.15,
      },
    })
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty revision summary.");
  }
  return text;
}
