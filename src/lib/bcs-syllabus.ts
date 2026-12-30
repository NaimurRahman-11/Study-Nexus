export interface SyllabusSection {
  id: string;
  title_en: string;
  title_bn?: string;
  topics: Array<{
    id: string;
    title_en: string;
    title_bn?: string;
  }>;
}

export interface SubjectSyllabus {
  subjectKey: string; // matches DEFAULT_SUBJECTS[].name
  sections: SyllabusSection[];
}

/**
 * Structured BPSC BCS Preliminary Syllabus Tree for all 10 official subjects.
 * Enables Subject -> Section -> Topic navigation (e.g., Bangla -> Grammar -> Shondhi).
 */
export const BCS_SYLLABUS_TREE: SubjectSyllabus[] = [
  {
    subjectKey: "Bangla Language and Literature",
    sections: [
      {
        id: "bn-grammar",
        title_en: "Bangla Language & Grammar",
        title_bn: "বাংলা ভাষা ও ব্যাকরণ",
        topics: [
          { id: "bn-origin", title_en: "Origin & History of Bangla Language", title_bn: "বাংলা ভাষার উৎপত্তি ও ক্রমবিকাশ" },
          { id: "bn-dhoni", title_en: "Phonetics & Letters", title_bn: "ধ্বনি, বর্ণ ও উচ্চারণ" },
          { id: "bn-shobdo", title_en: "Words & Parts of Speech", title_bn: "শব্দ, পদ ও শব্দভাণ্ডার" },
          { id: "bn-shondhi", title_en: "Shondhi", title_bn: "সন্ধি" },
          { id: "bn-shomash", title_en: "Shomash", title_bn: "সমাস" },
          { id: "bn-uposhargo", title_en: "Prefix, Suffix & Prottoy", title_bn: "উপসর্গ, অনুসর্গ ও প্রত্যয়" },
          { id: "bn-karok", title_en: "Karok & Bibhokti", title_bn: "কারক ও বিভক্তি" },
          { id: "bn-bakko", title_en: "Sentence & Correction", title_bn: "বাক্য প্রকরণ ও শুদ্ধ প্রয়োগ" },
          { id: "bn-synonyms", title_en: "Synonyms, Antonyms & Idioms", title_bn: "সমার্থক, বিপরীত শব্দ ও বাগধারা" },
          { id: "bn-punctuation", title_en: "Spelling & Punctuation", title_bn: "বানান ও বিরাম চিহ্ন" },
        ],
      },
      {
        id: "bn-literature",
        title_en: "Bangla Literature",
        title_bn: "বাংলা সাহিত্য",
        topics: [
          { id: "bn-ancient", title_en: "Ancient Age (Charyapad)", title_bn: "প্রাচীন যুগ (চর্যাপদ)" },
          { id: "bn-medieval", title_en: "Medieval Age (Mangalkavya, Padavali)", title_bn: "মধ্যযুগ (মঙ্গলকাব্য, বৈষ্ণব পদাবলি, পুঁথি)" },
          { id: "bn-modern-19", title_en: "Modern Age (19th Century)", title_bn: "আধুনিক যুগ (উনিশ শতক)" },
          { id: "bn-rabindranath", title_en: "Rabindranath Tagore", title_bn: "রবীন্দ্রনাথ ঠাকুর" },
          { id: "bn-nazrul", title_en: "Kazi Nazrul Islam", title_bn: "কাজী নজরুল ইসলাম" },
          { id: "bn-major-authors", title_en: "Major Authors & Poets", title_bn: "প্রধান সাহিত্যিক ও কবি (বঙ্কিম, মধুসূদন, শরৎ, জসীম, জীবনানন্দ)" },
          { id: "bn-liberation-lit", title_en: "Language Movement & Liberation War Literature", title_bn: "ভাষা আন্দোলন ও মুক্তিযুদ্ধভিত্তিক সাহিত্য" },
          { id: "bn-quotes", title_en: "Periodicals & Famous Quotes", title_bn: "পত্র-পত্রিকা ও বিখ্যাত উক্তি" },
        ],
      },
    ],
  },
  {
    subjectKey: "English Language and Literature",
    sections: [
      {
        id: "en-grammar",
        title_en: "English Language & Grammar",
        topics: [
          { id: "en-pos", title_en: "Parts of Speech & Determiners" },
          { id: "en-sva", title_en: "Tense & Subject-Verb Agreement" },
          { id: "en-clauses", title_en: "Phrases & Clauses" },
          { id: "en-correction", title_en: "Sentence Structure & Corrections" },
          { id: "en-transform", title_en: "Voice, Narration & Transformation" },
          { id: "en-preposition", title_en: "Prepositions & Phrasal Verbs" },
          { id: "en-vocab", title_en: "Synonyms, Antonyms & Spellings" },
          { id: "en-idioms", title_en: "Idioms, Phrases & Analogy" },
        ],
      },
      {
        id: "en-literature",
        title_en: "English Literature",
        topics: [
          { id: "en-elizabethan", title_en: "Renaissance & Elizabethan Period (Shakespeare)" },
          { id: "en-neoclassical", title_en: "Neoclassical & Augustan Period" },
          { id: "en-romantic", title_en: "Romantic Period" },
          { id: "en-victorian", title_en: "Victorian Period" },
          { id: "en-modern", title_en: "Modern & Post-Modern Period" },
          { id: "en-terms", title_en: "Literary Terms & Quotations" },
        ],
      },
    ],
  },
  {
    subjectKey: "Bangladesh Affairs",
    sections: [
      {
        id: "bd-history",
        title_en: "History & Heritage",
        title_bn: "ইতিহাস ও ঐতিহ্য",
        topics: [
          { id: "bd-ancient", title_en: "Ancient Bengal (Pala, Sena, Janapada)", title_bn: "প্রাচীন বাংলা (পাল, সেন, জনপদ)" },
          { id: "bd-medieval", title_en: "Muslim & Mughal Rule in Bengal", title_bn: "মধ্যযুগ ও মুঘল আমল" },
          { id: "bd-british", title_en: "British Rule & Movements", title_bn: "ব্রিটিশ শাসন ও আন্দোলন" },
          { id: "bd-1952-1970", title_en: "Language Movement to 1970 Election", title_bn: "ভাষা আন্দোলন থেকে ১৯৭০ নির্বাচন" },
          { id: "bd-1971", title_en: "War of Liberation (1971)", title_bn: "মহান মুক্তিযুদ্ধ (১৯৭১)" },
        ],
      },
      {
        id: "bd-state",
        title_en: "Constitution, Economy & Resources",
        title_bn: "সংবিধান, অর্থনীতি ও সম্পদ",
        topics: [
          { id: "bd-constitution", title_en: "Constitution & Amendments", title_bn: "বাংলাদেশের সংবিধান ও সংশোধনী" },
          { id: "bd-govt", title_en: "Government System & Administration", title_bn: "সরকার ব্যবস্থা ও প্রশাসন" },
          { id: "bd-economy", title_en: "Economy, Budget & Development", title_bn: "অর্থনীতি, বাজেট ও উন্নয়ন" },
          { id: "bd-agri-ind", title_en: "Agriculture, Industry & Trade", title_bn: "কৃষি, শিল্প ও বাণিজ্য" },
          { id: "bd-culture", title_en: "Population, Culture & Ethnic Groups", title_bn: "জনসংখ্যা, সংস্কৃতি ও ক্ষুদ্র নৃগোষ্ঠী" },
        ],
      },
    ],
  },
  {
    subjectKey: "International Affairs",
    sections: [
      {
        id: "intl-core",
        title_en: "Global Politics & Organizations",
        title_bn: "বিশ্ব রাজনীতি ও সংগঠন",
        topics: [
          { id: "intl-history", title_en: "World History, Wars & Cold War", title_bn: "বিশ্ব ইতিহাস, যুদ্ধ ও স্নায়ুযুদ্ধ" },
          { id: "intl-un", title_en: "United Nations & Specialized Agencies", title_bn: "জাতিসংঘ ও এর সংস্থা" },
          { id: "intl-regional", title_en: "Regional Blocs (EU, SAARC, ASEAN, BRICS)", title_bn: "আঞ্চলিক ও অর্থনৈতিক জোট" },
          { id: "intl-geopolitics", title_en: "Geopolitics, Conflicts & Treaties", title_bn: "ভূ-রাজনীতি, সংঘাত ও চুক্তি" },
          { id: "intl-env", title_en: "Climate Change & Global Environment", title_bn: "জলবায়ু পরিবর্তন ও পরিবেশ কূটনীতি" },
          { id: "intl-current", title_en: "Current Affairs, Awards & Summits", title_bn: "সাম্প্রতিক বিশ্ব, পুরস্কার ও সম্মেলন" },
        ],
      },
    ],
  },
  {
    subjectKey: "Geography (Bangladesh and World), Environment and Disaster Management",
    sections: [
      {
        id: "geo-core",
        title_en: "Geography & Disaster Management",
        title_bn: "ভূগোল ও দুর্যোগ ব্যবস্থাপনা",
        topics: [
          { id: "geo-bd", title_en: "Bangladesh Geography, Rivers & Boundaries", title_bn: "বাংলাদেশের ভৌগোলিক অবস্থান ও নদ-নদী" },
          { id: "geo-world", title_en: "World Geography & Landforms", title_bn: "বিশ্ব ভূগোল ও ভূমিরূপ" },
          { id: "geo-climate", title_en: "Atmosphere, Weather & Climate", title_bn: "বায়ুমণ্ডল, আবহাওয়া ও জলবায়ু" },
          { id: "geo-disaster", title_en: "Natural Disasters & Management", title_bn: "প্রাকৃতিক দুর্যোগ ও ব্যবস্থাপনা" },
        ],
      },
    ],
  },
  {
    subjectKey: "General Science",
    sections: [
      {
        id: "sci-core",
        title_en: "Physical, Biological & Modern Science",
        title_bn: "ভৌত, জীব ও আধুনিক বিজ্ঞান",
        topics: [
          { id: "sci-physics", title_en: "Physics (Light, Sound, Electricity, Heat)", title_bn: "পদার্থবিজ্ঞান" },
          { id: "sci-chemistry", title_en: "Chemistry (Atoms, Acids, Metals)", title_bn: "রসায়ন" },
          { id: "sci-biology", title_en: "Biology, Human Body & Diseases", title_bn: "জীববিজ্ঞান ও মানবদেহ" },
          { id: "sci-food", title_en: "Food, Nutrition & Vitamins", title_bn: "খাদ্য, পুষ্টি ও ভিটামিন" },
        ],
      },
    ],
  },
  {
    subjectKey: "Computer and Information Technology",
    sections: [
      {
        id: "ict-core",
        title_en: "Hardware, Software & Networking",
        title_bn: "হার্ডওয়্যার, সফটওয়্যার ও নেটওয়ার্ক",
        topics: [
          { id: "ict-basics", title_en: "Computer Fundamentals & Hardware", title_bn: "কম্পিউটার মৌলিক ও হার্ডওয়্যার" },
          { id: "ict-software", title_en: "OS, Software & Number Systems", title_bn: "অপারেটিং সিস্টেম, সফটওয়্যার ও সংখ্যা পদ্ধতি" },
          { id: "ict-network", title_en: "Networking, Internet & Cloud", title_bn: "নেটওয়ার্কিং, ইন্টারনেট ও ক্লাউড" },
          { id: "ict-security", title_en: "Cybersecurity, AI & Database", title_bn: "সাইবার নিরাপত্তা, এআই ও ডেটাবেজ" },
        ],
      },
    ],
  },
  {
    subjectKey: "Mathematical Reasoning",
    sections: [
      {
        id: "math-core",
        title_en: "Arithmetic, Algebra & Geometry",
        title_bn: "পাটিগণিত, বীজগণিত ও জ্যামিতি",
        topics: [
          { id: "math-arith", title_en: "Real Numbers, Ratio, Percentage & Profit-Loss", title_bn: "বাস্তব সংখ্যা, অনুপাত, শতকরা ও লাভ-ক্ষতি" },
          { id: "math-interest", title_en: "Simple & Compound Interest", title_bn: "সরল ও যৌগিক মুনাফা" },
          { id: "math-algebra", title_en: "Algebra, Equations & Logarithms", title_bn: "বীজগণিত, সমীকরণ ও লগারিদম" },
          { id: "math-geometry", title_en: "Geometry, Mensuration & Trigonometry", title_bn: "জ্যামিতি ও পরিমিতি" },
          { id: "math-prob", title_en: "Set, Permutation, Combination & Probability", title_bn: "সেট, বিন্যাস, সমাবেশ ও সম্ভাব্যতা" },
        ],
      },
    ],
  },
  {
    subjectKey: "Mental Ability",
    sections: [
      {
        id: "mental-core",
        title_en: "Reasoning & Aptitude",
        title_bn: "দক্ষতা ও যুক্তি",
        topics: [
          { id: "mental-verbal", title_en: "Verbal & Logical Reasoning", title_bn: "ভাষাগত ও যৌক্তিক বিচার" },
          { id: "mental-num", title_en: "Number Series & Numerical Ability", title_bn: "সংখ্যাগত ক্ষমতা ও ধারা" },
          { id: "mental-space", title_en: "Space Relations & Clock/Calendar", title_bn: "স্থানাঙ্ক, ঘড়ি ও ক্যালেন্ডার" },
        ],
      },
    ],
  },
  {
    subjectKey: "Ethics, Values and Good Governance",
    sections: [
      {
        id: "ethics-core",
        title_en: "Ethics, Values & Governance",
        title_bn: "নৈতিকতা, মূল্যবোধ ও সুশাসন",
        topics: [
          { id: "ethics-values", title_en: "Definition of Values & Ethics", title_bn: "মূল্যবোধ ও নৈতিকতার ধারণা" },
          { id: "ethics-good-gov", title_en: "Elements of Good Governance", title_bn: "সুশাসনের উপাদান ও প্রতিবন্ধকতা" },
          { id: "ethics-public", title_en: "Public Service Ethics & Accountability", title_bn: "জনপ্রশাসনে নৈতিকতা ও জবাবদিহিতা" },
        ],
      },
    ],
  },
];

const SUBJECT_KEY_ALIASES: Record<string, string> = {
  "bangla language and literature": "Bangla Language and Literature",
  "bengali language & literature": "Bangla Language and Literature",
  "bengali language and literature": "Bangla Language and Literature",
  "english language and literature": "English Language and Literature",
  "english language & literature": "English Language and Literature",
  "bangladesh affairs": "Bangladesh Affairs",
  "international affairs": "International Affairs",
  "geography (bangladesh and world), environment and disaster management":
    "Geography (Bangladesh and World), Environment and Disaster Management",
  "geography, environment & disaster":
    "Geography (Bangladesh and World), Environment and Disaster Management",
  "general science": "General Science",
  "computer and information technology": "Computer and Information Technology",
  "computer & it": "Computer and Information Technology",
  "mathematical reasoning": "Mathematical Reasoning",
  "mental ability": "Mental Ability",
  "ethics, values and good governance": "Ethics, Values and Good Governance",
  "ethics, values & good governance": "Ethics, Values and Good Governance",
};

export function resolveSyllabusSubjectKey(subjectName: string): string | null {
  const lower = subjectName.trim().toLowerCase().replace(/\s+/g, " ");
  if (SUBJECT_KEY_ALIASES[lower]) return SUBJECT_KEY_ALIASES[lower];
  const exact = BCS_SYLLABUS_TREE.find((s) => s.subjectKey.toLowerCase() === lower);
  return exact?.subjectKey ?? null;
}

export function getSyllabusForSubject(subjectName: string): SyllabusSection[] {
  const key = resolveSyllabusSubjectKey(subjectName);
  if (!key) return [];
  return BCS_SYLLABUS_TREE.find((s) => s.subjectKey === key)?.sections ?? [];
}

export function findTopicById(topicId: string): {
  subjectKey: string;
  section: SyllabusSection;
  topic: { id: string; title_en: string; title_bn?: string };
} | null {
  for (const subj of BCS_SYLLABUS_TREE) {
    for (const sec of subj.sections) {
      const hit = sec.topics.find((t) => t.id === topicId);
      if (hit) return { subjectKey: subj.subjectKey, section: sec, topic: hit };
    }
  }
  return null;
}

export function matchTopicIdForFact(
  subjectName: string,
  syllabusTopic?: string | null,
  syllabusSection?: string | null
): string | null {
  const sections = getSyllabusForSubject(subjectName);
  if (sections.length === 0) return null;
  const hay = `${syllabusTopic ?? ""} ${syllabusSection ?? ""}`.toLowerCase();
  if (!hay.trim()) return null;

  for (const sec of sections) {
    for (const t of sec.topics) {
      if (hay.includes(t.title_en.toLowerCase())) return t.id;
      if (t.title_bn && hay.includes(t.title_bn.toLowerCase())) return t.id;
    }
  }
  return null;
}

export function getFlatTopicLabelsForSubject(subjectName: string): string[] {
  const sections = getSyllabusForSubject(subjectName);
  const labels: string[] = [];
  for (const sec of sections) {
    for (const t of sec.topics) {
      labels.push(
        `${sec.title_bn ? `${sec.title_bn} (${sec.title_en})` : sec.title_en} > ${
          t.title_bn ? `${t.title_bn} (${t.title_en})` : t.title_en
        }`
      );
    }
  }
  return labels;
}
