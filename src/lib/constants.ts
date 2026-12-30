export interface DefaultSubjectSeed {
  name: string;
  name_bn: string;
  color: string;
  sort_order: number;
}

// Official 10 BPSC BCS Preliminary Examination Syllabus Subjects (Bengali & English titles)
export const DEFAULT_SUBJECTS: DefaultSubjectSeed[] = [
  { name: "Bangla Language and Literature", name_bn: "বাংলা ভাষা ও সাহিত্য", color: "#e11d48", sort_order: 1 },
  { name: "English Language and Literature", name_bn: "ইংরেজি ভাষা ও সাহিত্য", color: "#2563eb", sort_order: 2 },
  { name: "Bangladesh Affairs", name_bn: "বাংলাদেশ বিষয়াবলি", color: "#059669", sort_order: 3 },
  { name: "International Affairs", name_bn: "আন্তর্জাতিক বিষয়াবলি", color: "#7c3aed", sort_order: 4 },
  {
    name: "Geography (Bangladesh and World), Environment and Disaster Management",
    name_bn: "ভূগোল (বাংলাদেশ ও বিশ্ব), পরিবেশ ও দুর্যোগ ব্যবস্থাপনা",
    color: "#0891b2",
    sort_order: 5,
  },
  { name: "General Science", name_bn: "সাধারণ বিজ্ঞান", color: "#ea580c", sort_order: 6 },
  { name: "Computer and Information Technology", name_bn: "কম্পিউটার ও তথ্য প্রযুক্তি", color: "#4f46e5", sort_order: 7 },
  { name: "Mathematical Reasoning", name_bn: "গাণিতিক যুক্তি", color: "#d97706", sort_order: 8 },
  { name: "Mental Ability", name_bn: "মানসিক দক্ষতা", color: "#db2777", sort_order: 9 },
  { name: "Ethics, Values and Good Governance", name_bn: "নৈতিকতা, মূল্যবোধ ও সুশাসন", color: "#0d9488", sort_order: 10 },
];

export const CONCEPT_CATEGORIES = [
  "dynasty",
  "person",
  "text",
  "place",
  "event",
  "date",
  "concept",
  "law",
] as const;

export type ConceptCategory = (typeof CONCEPT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ConceptCategory, string> = {
  dynasty: "Dynasty / Era",
  person: "Person",
  text: "Book / Text",
  place: "Place",
  event: "Event",
  date: "Date / Period",
  concept: "Concept",
  law: "Law / Rule",
};

export const CONFIDENCE_LEVELS = ["unseen", "learning", "mastered"] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];

// Strict vector similarity thresholds for entity deduplication (same entity/spelling only).
// Note: gemini-embedding-001 scores two DIFFERENT Bengali scholars/places at ~0.84-0.87 simply
// because they share a domain, so thresholds must stay strict to prevent false merges!
export const AUTO_MERGE_SIMILARITY = 0.96;
export const SUGGEST_MERGE_SIMILARITY = 0.91;
export const EMBEDDING_DIMENSIONS = 768;
export const STORAGE_BUCKET = "study-sources";
