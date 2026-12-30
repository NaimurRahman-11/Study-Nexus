import type { ConceptCategory, ConfidenceLevel } from "./constants";

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  name_bn: string | null;
  color: string;
  sort_order: number;
  created_at: string;
}

export interface Book {
  id: string;
  user_id: string;
  subject_id: string;
  title: string;
  author: string | null;
  edition: string | null;
  created_at: string;
  subject?: Subject;
}

export interface SourcePage {
  id: string;
  user_id: string;
  book_id: string;
  page_number: number;
  storage_path: string;
  mime_type: string;
  raw_text: string | null;
  status: "pending" | "processing" | "done" | "failed";
  error_message: string | null;
  created_at: string;
  book?: Book;
}

export interface Concept {
  id: string;
  user_id: string;
  canonical_key: string;
  name_en: string;
  name_bn: string | null;
  aliases: string[];
  category: ConceptCategory;
  cached_summary: string | null;
  summary_updated_at: string | null;
  last_revised_at: string | null;
  confidence: ConfidenceLevel;
  created_at: string;
}

export interface ConceptSummary extends Concept {
  fact_count: number;
  subject_count: number;
  syllabus_section?: string | null;
  syllabus_topic?: string | null;
  subjects: Array<{ id: string; name: string; name_bn: string | null; color: string }>;
}

export interface FactWithSource {
  id: string;
  statement: string;
  excerpt: string | null;
  language: "bn" | "en" | "mixed";
  importance: number;
  page_number: number;
  page_id: string;
  book_id: string;
  book_title: string;
  subject_id: string;
  subject_name: string;
  subject_name_bn: string | null;
  subject_color: string;
  role: "primary" | "mentioned";
  storage_path: string;
  mime_type: string;
  syllabus_section?: string | null;
  syllabus_topic?: string | null;
  highlight_bbox?: number[] | null; // [ymin, xmin, ymax, xmax] normalized 0-1000
}

export interface ConnectedConceptItem {
  concept: Concept;
  relation_label: string;
  direction: "outgoing" | "incoming";
  source_type: "direct_link" | "semantic_match";
  is_cross_subject: boolean;
  why_related: string;
  books: Array<{ title: string; page_number: number }>;
  subjects: Array<{ id: string; name: string; name_bn?: string | null; color: string }>;
  facts: FactWithSource[];
}

export interface RevisionPayload {
  concept: Concept;
  directFacts: FactWithSource[];
  factsBySubject: Array<{
    subject: { id: string; name: string; name_bn: string | null; color: string };
    books: Array<{
      book_title: string;
      facts: FactWithSource[];
    }>;
    facts: FactWithSource[];
  }>;
  connectedConcepts: ConnectedConceptItem[];
  clusterStats: {
    totalSubjects: number;
    totalBooks: number;
    crossSubjectSuggestions: number;
    totalConnectedTopics: number;
  };
}

export interface MergeSuggestionItem {
  id: string;
  similarity: number;
  status: "pending" | "accepted" | "rejected";
  concept_a: Concept;
  concept_b: Concept;
}

export interface GraphNode {
  id: string;
  label: string;
  name_en: string;
  name_bn: string | null;
  category: ConceptCategory;
  color: string;
  subject_ids: string[];
  subject_count: number;
  fact_count: number;
  degree: number;
}

export interface GraphLink {
  id: string;
  source: string;
  target: string;
  label: string;
  is_cross_subject: boolean;
}

export interface GraphPayload {
  nodes: GraphNode[];
  links: GraphLink[];
  subjects: Subject[];
}
