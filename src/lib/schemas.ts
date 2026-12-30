import { z } from "zod";
import { CONCEPT_CATEGORIES, CONFIDENCE_LEVELS } from "./constants.ts";

export const ExtractedConceptSchema = z.object({
  name_en: z.string().min(1).max(160),
  name_bn: z.string().max(160).nullable().optional(),
  aliases: z.array(z.string().max(160)).default([]),
  category: z.enum(CONCEPT_CATEGORIES).default("concept"),
});

export const ExtractedFactSchema = z.object({
  statement: z.string().min(1).max(1000),
  excerpt: z.string().max(1000).nullable().optional(),
  language: z.enum(["bn", "en", "mixed"]).default("mixed"),
  importance: z.number().int().min(1).max(5).default(3),
  primary_concept_en: z.string().min(1).max(160),
  related_concepts_en: z.array(z.string().max(160)).default([]),
  syllabus_section: z.string().max(180).nullable().optional(),
  syllabus_topic: z.string().max(180).nullable().optional(),
  bbox: z
    .array(z.number().min(0).max(1000))
    .length(4)
    .nullable()
    .optional(),
});

export const ExtractedRelationSchema = z.object({
  source_en: z.string().min(1).max(160),
  target_en: z.string().min(1).max(160),
  relation_label: z.string().min(1).max(80),
});

export const PageExtractionSchema = z.object({
  raw_text: z.string().default(""),
  concepts: z.array(ExtractedConceptSchema).default([]),
  facts: z.array(ExtractedFactSchema).default([]),
  relations: z.array(ExtractedRelationSchema).default([]),
});

export type PageExtraction = z.infer<typeof PageExtractionSchema>;

export const UploadUrlRequestSchema = z.object({
  subjectId: z.string().uuid(),
  bookTitle: z.string().min(1).max(200),
  bookAuthor: z.string().max(160).optional(),
  pageNumber: z.number().int().min(1).max(10000),
  mimeType: z.string().min(3).max(100),
  fileExtension: z.string().min(2).max(10).regex(/^[a-z0-9]+$/i),
});

export const IngestRequestSchema = z.object({
  pageId: z.string().uuid(),
});

export const ConceptPatchSchema = z.object({
  confidence: z.enum(CONFIDENCE_LEVELS).optional(),
  markRevised: z.boolean().optional(),
  name_en: z.string().min(1).max(160).optional(),
  name_bn: z.string().max(160).nullable().optional(),
  aliases: z.array(z.string().max(160)).optional(),
});

export const MergeActionSchema = z.object({
  suggestionId: z.string().uuid().optional(),
  action: z.enum(["accept", "reject", "reject_all"]),
});

export const CreateSubjectSchema = z.object({
  name: z.string().min(1).max(120),
  name_bn: z.string().max(120).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3b82f6"),
});
