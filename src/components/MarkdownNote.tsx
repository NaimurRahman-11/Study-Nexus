"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FileText } from "lucide-react";

export interface LinkableConcept {
  id: string;
  label: string;
  terms: string[]; // English, Bengali, and aliases to auto-link inside prose
}

interface ParsedSource {
  num: number;
  raw: string;
  bookTitle: string;
  pageNumber: number | null;
}

function parseSourceEntry(raw: string): { bookTitle: string; pageNumber: number | null } {
  const cleaned = raw.trim();
  const pageMatch = cleaned.match(/,\s*p\.\s*(\d+)/i);
  const pageNumber = pageMatch ? Number(pageMatch[1]) : null;
  let bookPart = cleaned.replace(/,\s*p\.\s*[\d,\s]+$/i, "").trim();
  if (bookPart.includes("|")) {
    const segs = bookPart.split("|").map((s) => s.trim());
    bookPart = segs[segs.length - 1] || bookPart;
  }
  return { bookTitle: bookPart, pageNumber };
}

const WORD_CHAR_REGEX = /[\p{L}\p{M}\p{N}]/u;

/**
 * Splits a text run to turn ONLY meaningful, high-value saved entities
 * (e.g. "হরপ্রসাদ শাস্ত্রী", "Pala Dynasty") into subtle clickable peek links.
 * - Uses Unicode word boundaries so "পাল" never matches inside "পালন" or "নেপাল".
 * - Links only the FIRST occurrence of each concept inside the chapter so prose stays calm.
 */
function linkifyConcepts(
  text: string,
  linkable: LinkableConcept[],
  onConceptClick: ((conceptId: string, label: string) => void) | undefined,
  alreadyLinkedIds: Set<string>,
  keyBase = "lc"
): React.ReactNode[] {
  if (!onConceptClick || linkable.length === 0 || !text) {
    return [text];
  }

  const termMap = new Map<string, LinkableConcept>();
  for (const c of linkable) {
    if (alreadyLinkedIds.has(c.id)) continue;
    for (const t of c.terms) {
      const trimmed = t.trim();
      if (trimmed.length >= 3) {
        termMap.set(trimmed.toLowerCase(), c);
      }
    }
  }

  const terms = Array.from(termMap.keys()).sort((a, b) => b.length - a.length);
  if (terms.length === 0) return [text];

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "giu");

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  let hitCount = 0;

  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const prevChar = start > 0 ? text[start - 1] : "";
    const nextChar = end < text.length ? text[end] : "";

    // Enforce Unicode word boundaries so short tokens never match mid-word
    if (WORD_CHAR_REGEX.test(prevChar) || WORD_CHAR_REGEX.test(nextChar)) {
      continue;
    }

    const hit = termMap.get(match[0].toLowerCase());
    if (!hit || alreadyLinkedIds.has(hit.id)) {
      continue;
    }

    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }

    alreadyLinkedIds.add(hit.id);
    nodes.push(
      <button
        key={`${keyBase}-${hitCount++}`}
        type="button"
        onClick={() => onConceptClick(hit.id, hit.label)}
        title={`Quick peek: ${hit.label}`}
        className="inline font-semibold text-emerald-700 dark:text-emerald-300 underline decoration-emerald-400/75 decoration-dotted decoration-2 underline-offset-4 hover:bg-emerald-500/15 hover:decoration-solid rounded px-0.5 transition-colors cursor-pointer"
      >
        {match[0]}
      </button>
    );
    cursor = end;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes.length > 0 ? nodes : [text];
}

/**
 * Clean, distraction-free book-style Markdown reader:
 * - Converts BOTH new `[^1]` footnotes AND legacy inline `[Book | ..., p. X]` tags
 *   into tiny superscript numbers (¹ ² ³) with a clean collapsible Sources footer.
 * - Auto-links words matching saved concepts in your library for instant quick-peek!
 */
export function MarkdownNote({
  content,
  linkableConcepts = [],
  onCitationClick,
  onConceptClick,
}: {
  content: string;
  linkableConcepts?: LinkableConcept[];
  onCitationClick?: (bookTitle: string, pageNumber: number) => void;
  onConceptClick?: (conceptId: string, label: string) => void;
}) {
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const { bodyLines, sources } = useMemo(() => {
    const legendMap = new Map<string, ParsedSource>();
    const legendList: ParsedSource[] = [];

    const registerSource = (raw: string): number => {
      const parsed = parseSourceEntry(raw);
      const key = `${parsed.bookTitle.toLowerCase()}|${parsed.pageNumber ?? ""}`;
      const existing = legendMap.get(key);
      if (existing) return existing.num;
      const entry: ParsedSource = {
        num: legendList.length + 1,
        raw: raw.trim(),
        bookTitle: parsed.bookTitle,
        pageNumber: parsed.pageNumber,
      };
      legendMap.set(key, entry);
      legendList.push(entry);
      return entry.num;
    };

    // Separate optional SOURCES: block at bottom
    const splitIdx = content.search(/\n\s*SOURCES:\s*/i);
    const bodyPart = splitIdx >= 0 ? content.slice(0, splitIdx) : content;
    const sourcesPart = splitIdx >= 0 ? content.slice(splitIdx) : "";

    // Map [^N] numbers from SOURCES: block if present
    const footnoteByDeclaredNum = new Map<number, number>();
    if (sourcesPart) {
      const lines = sourcesPart.split("\n");
      for (const l of lines) {
        const m = l.trim().match(/^\[(\d+)\]\s*(.+)$/);
        if (m) {
          const declaredNum = Number(m[1]);
          const assigned = registerSource(m[2]);
          footnoteByDeclaredNum.set(declaredNum, assigned);
        }
      }
    }

    // Rewrite inline `[^N]` and legacy `[Book ..., p. X]` into internal marker `§§FN:NUM§§`
    const normalizedBody = bodyPart
      .replace(/\[\^(\d+)\]/g, (_m, n) => {
        const mapped = footnoteByDeclaredNum.get(Number(n)) ?? Number(n);
        return `§§FN:${mapped}§§`;
      })
      .replace(/\[([^\]]+?,\s*p\.\s*\d+(?:\s*,\s*\d+)*)\]/gi, (_m, inner: string) => {
        const pageNums = inner.match(/p\.\s*([\d,\s]+)/i);
        if (pageNums && pageNums[1].includes(",")) {
          const base = inner.replace(/,\s*p\.\s*[\d,\s]+$/i, "").trim();
          return pageNums[1]
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => `§§FN:${registerSource(`${base}, p. ${p}`)}§§`)
            .join("");
        }
        return `§§FN:${registerSource(inner)}§§`;
      });

    return {
      bodyLines: normalizedBody.split("\n"),
      sources: legendList,
    };
  }, [content]);

  const sourceByNum = useMemo(
    () => new Map(sources.map((s) => [s.num, s])),
    [sources]
  );

  const alreadyLinkedIds = new Set<string>();

  const renderInline = (text: string, lineKey: string): React.ReactNode[] => {
    const tokens = text.split(/(\*\*[^*]+\*\*|§§FN:\d+§§)/g);
    return tokens.map((tok, idx) => {
      if (tok.startsWith("**") && tok.endsWith("**")) {
        const inner = tok.slice(2, -2);
        return (
          <strong
            key={`${lineKey}-${idx}`}
            className="font-bold text-slate-950 dark:text-white"
          >
            {linkifyConcepts(inner, linkableConcepts, onConceptClick, alreadyLinkedIds, `${lineKey}-b${idx}`)}
          </strong>
        );
      }
      const fnMatch = tok.match(/^§§FN:(\d+)§§$/);
      if (fnMatch) {
        const num = Number(fnMatch[1]);
        const src = sourceByNum.get(num);
        return (
          <sup key={`${lineKey}-${idx}`} className="ml-0.5 mr-0.5">
            <button
              type="button"
              onClick={() => {
                if (src && src.pageNumber !== null && onCitationClick) {
                  onCitationClick(src.bookTitle, src.pageNumber);
                } else {
                  setSourcesOpen(true);
                }
              }}
              title={src ? `Source: ${src.bookTitle}${src.pageNumber ? `, p. ${src.pageNumber}` : ""}` : `Source ${num}`}
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 hover:bg-emerald-500/30 px-1 text-[9px] font-bold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer align-super"
            >
              {num}
            </button>
          </sup>
        );
      }
      return (
        <React.Fragment key={`${lineKey}-${idx}`}>
          {linkifyConcepts(tok, linkableConcepts, onConceptClick, alreadyLinkedIds, `${lineKey}-t${idx}`)}
        </React.Fragment>
      );
    });
  };

  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul
        key={`${keyPrefix}-ul`}
        className="list-disc pl-5 space-y-2 my-3 text-[15.5px] text-slate-800 dark:text-slate-200 leading-[1.9]"
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item, `${keyPrefix}-li${i}`)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  bodyLines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${idx}`);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(`h3-${idx}`);
      elements.push(
        <h4
          key={idx}
          className="text-[15.5px] font-bold text-slate-900 dark:text-white mt-6 mb-1.5"
        >
          {renderInline(line.slice(4), `h3-${idx}`)}
        </h4>
      );
      return;
    }
    if (line.startsWith("## ")) {
      flushList(`h2-${idx}`);
      elements.push(
        <h3
          key={idx}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white mt-7 mb-2.5 pb-1.5 border-b border-slate-200/80 dark:border-slate-800"
        >
          {renderInline(line.slice(3), `h2-${idx}`)}
        </h3>
      );
      return;
    }
    if (line.startsWith("# ")) {
      flushList(`h1-${idx}`);
      elements.push(
        <h2
          key={idx}
          className="text-xl font-bold text-slate-900 dark:text-white mt-4 mb-2"
        >
          {renderInline(line.slice(2), `h1-${idx}`)}
        </h2>
      );
      return;
    }
    if (/^[-*]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*]\s+/, ""));
      return;
    }
    if (/^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^\d+\.\s+/, ""));
      return;
    }
    flushList(`p-${idx}`);
    elements.push(
      <p
        key={idx}
        className="text-[15.5px] text-slate-800 dark:text-slate-200 leading-[1.95] my-3"
      >
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  flushList("end");

  return (
    <div>
      <article className="max-w-[68ch]">{elements}</article>

      {/* Clean Collapsible Footnote Sources Footer */}
      {sources.length > 0 && (
        <div className="mt-7 pt-4 border-t border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSourcesOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 transition-colors"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Sources ({sources.length})</span>
            {sourcesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {sourcesOpen && (
            <ol className="mt-3 space-y-1.5">
              {sources.map((s) => (
                <li key={s.num} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/15 px-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    {s.num}
                  </span>
                  {s.pageNumber !== null && onCitationClick ? (
                    <button
                      type="button"
                      onClick={() => onCitationClick(s.bookTitle, s.pageNumber!)}
                      className="hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline text-left"
                    >
                      {s.bookTitle}, p. {s.pageNumber}
                    </button>
                  ) : (
                    <span>{s.raw}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
