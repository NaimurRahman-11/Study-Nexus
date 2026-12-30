import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withBackoff } from "../src/lib/backoff.ts";
import { getSyllabusForSubject } from "../src/lib/bcs-syllabus.ts";
import {
  cosineSimilarity,
  filterLinkTerms,
  formatBilingualLabel,
  formatRelationLabel,
  isHighValueLinkEntity,
  l2Normalize,
  mergeUniqueAliases,
  normalizeCanonicalKey,
  toPgVectorLiteral,
} from "../src/lib/normalize.ts";
import { PageExtractionSchema } from "../src/lib/schemas.ts";

describe("normalizeCanonicalKey", () => {
  it("normalizes English spacing, case, and punctuation", () => {
    assert.equal(normalizeCanonicalKey("  Pala-Dynasty!! "), "pala dynasty");
  });

  it("preserves Bengali Unicode characters identically under NFC", () => {
    const nfd = "পাল বংশ".normalize("NFD");
    const nfc = "পাল বংশ".normalize("NFC");
    assert.equal(normalizeCanonicalKey(nfd), normalizeCanonicalKey(nfc));
  });
});

describe("mergeUniqueAliases", () => {
  it("deduplicates aliases across scripts and excludes canonical name", () => {
    const merged = mergeUniqueAliases(
      ["Paul Dynasty", "পাল বংশ"],
      ["paul dynasty", "Pala Dynasty", "Pala Empire", "পাল বংশ", null, "  "],
      "Pala Dynasty"
    );
    assert.deepEqual(merged, ["Paul Dynasty", "পাল বংশ", "Pala Empire"]);
  });
});

describe("vector helpers", () => {
  it("L2-normalizes vectors to unit length", () => {
    const v = l2Normalize([3, 4]);
    assert.ok(Math.abs(v[0] - 0.6) < 1e-9);
    assert.ok(Math.abs(v[1] - 0.8) < 1e-9);
    assert.ok(Math.abs(cosineSimilarity(v, [6, 8]) - 1) < 1e-9);
  });

  it("handles zero vector safely", () => {
    assert.deepEqual(l2Normalize([0, 0, 0]), [0, 0, 0]);
  });

  it("formats pgvector literal string", () => {
    assert.equal(toPgVectorLiteral([0.12345678, -0.5]), "[0.1234568,-0.5]");
  });
});

describe("bilingual labels & relations", () => {
  it("formats Bengali + English labels cleanly", () => {
    assert.equal(formatBilingualLabel("Pala Dynasty", "পাল বংশ"), "পাল বংশ · Pala Dynasty");
    assert.equal(formatBilingualLabel("Nepal", null), "Nepal");
    assert.equal(formatBilingualLabel("BCS", "bcs"), "BCS");
  });

  it("formats snake_case relations for UI", () => {
    assert.equal(formatRelationLabel("written_during"), "written during");
  });
});

describe("PageExtractionSchema", () => {
  it("validates a realistic Charyapad -> Pala Dynasty bilingual extraction payload", () => {
    const sample = {
      raw_text: "চর্যাপদ নেপাল থেকে আবিষ্কৃত হয় পাল বংশের শাসনামলে।",
      concepts: [
        {
          name_en: "Charyapad",
          name_bn: "চর্যাপদ",
          aliases: ["Charyapada", "চর্য্যাগীতি"],
          category: "text",
        },
        {
          name_en: "Pala Dynasty",
          name_bn: "পাল বংশ",
          aliases: ["Paul Dynasty", "Pala Empire"],
          category: "dynasty",
        },
        {
          name_en: "Nepal",
          name_bn: "নেপাল",
          aliases: [],
          category: "place",
        },
      ],
      facts: [
        {
          statement: "চর্যাপদ নেপালের রাজদরবারের গ্রন্থাগার থেকে আবিষ্কৃত হয়।",
          excerpt: "চর্যাপদ নেপাল থেকে আবিষ্কৃত হয়",
          language: "bn",
          importance: 5,
          primary_concept_en: "Charyapad",
          related_concepts_en: ["Nepal", "Pala Dynasty"],
        },
      ],
      relations: [
        { source_en: "Charyapad", target_en: "Nepal", relation_label: "discovered_in" },
        { source_en: "Charyapad", target_en: "Pala Dynasty", relation_label: "written_during" },
      ],
    };

    const parsed = PageExtractionSchema.parse(sample);
    assert.equal(parsed.concepts.length, 3);
    assert.equal(parsed.facts[0].importance, 5);
    assert.equal(parsed.relations.length, 2);
  });
});

describe("withBackoff", () => {
  it("retries transient 429 rate-limit errors and succeeds", async () => {
    let attempts = 0;
    const result = await withBackoff(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw { status: 429, message: "RESOURCE_EXHAUSTED" };
        }
        return "ok";
      },
      { baseDelayMs: 1, maxDelayMs: 5, sleep: async () => {} }
    );
    assert.equal(result, "ok");
    assert.equal(attempts, 3);
  });

  it("does not retry non-retryable 400 errors", async () => {
    let attempts = 0;
    await assert.rejects(() =>
      withBackoff(
        async () => {
          attempts += 1;
          throw { status: 400, message: "Bad Request" };
        },
        { sleep: async () => {} }
      )
    );
    assert.equal(attempts, 1);
  });
});

describe("BCS syllabus matching", () => {
  it("never maps Bangladesh Affairs to Bangla Language and Literature", () => {
    const bdSections = getSyllabusForSubject("Bangladesh Affairs");
    const bdTopics = bdSections.flatMap((s) => s.topics.map((t) => t.id));
    assert.ok(bdTopics.includes("bd-1971"));
    assert.ok(bdTopics.includes("bd-ancient"));
    assert.ok(!bdTopics.includes("bn-shondhi"));
    assert.ok(!bdTopics.includes("bn-ancient"));

    const bnSections = getSyllabusForSubject("Bangla Language and Literature");
    const bnTopics = bnSections.flatMap((s) => s.topics.map((t) => t.id));
    assert.ok(bnTopics.includes("bn-shondhi"));
    assert.ok(bnTopics.includes("bn-ancient"));
    assert.ok(!bnTopics.includes("bd-1971"));
  });

  it("matches all 10 official subjects to their own non-empty syllabus", () => {
    const allNames = [
      "Bangla Language and Literature",
      "English Language and Literature",
      "Bangladesh Affairs",
      "International Affairs",
      "Geography (Bangladesh and World), Environment and Disaster Management",
      "General Science",
      "Computer and Information Technology",
      "Mathematical Reasoning",
      "Mental Ability",
      "Ethics, Values and Good Governance",
    ];
    for (const name of allNames) {
      assert.ok(getSyllabusForSubject(name).length > 0, `Missing syllabus for ${name}`);
    }
  });
});

describe("high-value entity link filtering", () => {
  it("allows Haraprasad Shastri, Pala Dynasty, Charyapad, Nepal and blocks generic noise", () => {
    assert.equal(isHighValueLinkEntity("person", "Haraprasad Shastri", "হরপ্রসাদ শাস্ত্রী"), true);
    assert.equal(isHighValueLinkEntity("dynasty", "Pala Dynasty", "পাল বংশ"), true);
    assert.equal(isHighValueLinkEntity("text", "Charyapad", "চর্যাপদ"), true);
    assert.equal(isHighValueLinkEntity("place", "Nepal", "নেপাল"), true);

    assert.equal(isHighValueLinkEntity("concept", "Grammar", "ব্যাকরণ"), false);
    assert.equal(isHighValueLinkEntity("concept", "Importance", "গুরুত্ব"), false);
    assert.equal(isHighValueLinkEntity("concept", "Bangla", "বাংলা"), false);
    assert.equal(isHighValueLinkEntity("concept", "Standard Spoken Dialect", null, false), false);
    assert.equal(isHighValueLinkEntity("concept", "Standard Spoken Dialect", null, true), true);
  });

  it("filters out short and generic terms from prose auto-linking", () => {
    assert.deepEqual(
      filterLinkTerms(["প", "বাংলা", "হরপ্রসাদ শাস্ত্রী", "Haraprasad Shastri", "rule", ""]),
      ["হরপ্রসাদ শাস্ত্রী", "Haraprasad Shastri"]
    );
  });
});
