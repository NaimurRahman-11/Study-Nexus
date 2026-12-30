import { GoogleGenAI, Type, type Schema } from "@google/genai";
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

  const prompt = [
    `You are an expert study assistant for Bangladesh government job exams (BCS, Bank, Primary).`,
    `Read this uploaded book page carefully (it may be Bengali, English, or mixed script; handle scanned text, tables, footnotes, and Bengali numerals ০-৯).`,
    `Context: Subject="${context.subjectName}", Book="${context.bookTitle}", Printed Page=${context.pageNumber}.`,
    `Rules:`,
    `1. Keep every fact's "statement" in the ORIGINAL language of the book page (Bengali stays Bengali, English stays English).`,
    `2. Always give every concept a canonical English "name_en", a Bengali "name_bn" (when relevant), and common alternate spellings/transliterations in "aliases" (e.g., for পাল বংশ include "Pala Dynasty", "Paul Dynasty", "Pala Empire").`,
    `3. Extract atomic, exam-ready facts (dates, rulers, authors, discoveries, places, rules, key numbers). Avoid filler text or headers/footers.`,
    `4. Explicitly extract cross-subject relations (e.g., if a Bengali Literature page mentions Charyapad was discovered in Nepal during Pala Dynasty, emit Charyapad -> discovered_in -> Nepal and Charyapad -> written_during -> Pala Dynasty).`,
    `5. Every primary_concept_en, related_concepts_en, source_en, and target_en must match a name_en listed in concepts[].`,
    `6. Return ONLY valid JSON matching the schema.`,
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
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: EXTRACTION_RESPONSE_SCHEMA,
      },
    })
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty extraction response.");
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
  connectedSummary: Array<{ name: string; relation: string; topFacts: FactWithSource[] }>
): Promise<string> {
  const ai = getGeminiClient();

  const factLines = directFacts.map(
    (f, idx) =>
      `${idx + 1}. [${f.subject_name} | ${f.book_title}, p. ${f.page_number}] ${f.statement}`
  );

  const connectedLines = connectedSummary.flatMap((c) =>
    c.topFacts.map(
      (f) =>
        `- Related (${c.name}, ${c.relation}) [${f.subject_name} | ${f.book_title}, p. ${f.page_number}]: ${f.statement}`
    )
  );

  const prompt = [
    `Create a concise, high-yield, single-sitting exam revision note for the concept:`,
    `Concept: ${concept.name_bn ? `${concept.name_bn} (${concept.name_en})` : concept.name_en}`,
    ``,
    `Direct Facts Across Subjects:`,
    factLines.length ? factLines.join("\n") : "(none)",
    ``,
    `Connected Concepts & Facts (1-hop):`,
    connectedLines.length ? connectedLines.join("\n") : "(none)",
    ``,
    `Instructions:`,
    `- Write clean Markdown with short sections grouped by subject and a "Quick Memory Links" section at the bottom.`,
    `- Preserve the original terminology of each fact (keep Bengali terms in Bengali and English in English where appropriate).`,
    `- Cite EVERY fact inline strictly using the provided format: [Book Title, p. X].`,
    `- Do NOT invent outside facts that are not listed above.`,
    `- Highlight key dates, numbers, rulers, authors, and exam traps in bold.`,
  ].join("\n");

  const response = await withBackoff(() =>
    ai.models.generateContent({
      model: getFlashModel(),
      contents: prompt,
      config: {
        temperature: 0.2,
      },
    })
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty revision summary.");
  }
  return text;
}
