"use client";

import React from "react";
import { FileText } from "lucide-react";

/**
 * Safe book-style Markdown renderer for synthesized revision chapters (no dangerouslySetInnerHTML).
 * Supports clickable inline [Book Title, p. X] citations that open the yellow-highlighted source image!
 */
function renderInline(
  text: string,
  onCitationClick?: (bookTitle: string, pageNumber: number) => void
): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+,\s*p\.\s*\d+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong
          key={idx}
          className="font-bold text-slate-950 dark:text-white bg-yellow-200/50 dark:bg-yellow-500/20 px-1 rounded"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    const citMatch = part.match(/^\[([^\]]+),\s*p\.\s*(\d+)\]$/);
    if (citMatch) {
      const bookTitle = citMatch[1].trim();
      const pageNum = Number(citMatch[2]);
      if (onCitationClick) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onCitationClick(bookTitle, pageNum)}
            title={`View original page (${bookTitle}, p. ${pageNum})`}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/70 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 mx-0.5 align-baseline active:scale-95 transition-all cursor-pointer"
          >
            <FileText className="h-2.5 w-2.5" />
            {bookTitle}, p. {pageNum}
          </button>
        );
      }
      return (
        <span
          key={idx}
          className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 mx-0.5"
        >
          {bookTitle}, p. {pageNum}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownNote({
  content,
  onCitationClick,
}: {
  content: string;
  onCitationClick?: (bookTitle: string, pageNumber: number) => void;
}) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul
        key={`${keyPrefix}-ul`}
        className="list-disc pl-5 space-y-2 my-3 text-[15px] text-slate-800 dark:text-slate-200 leading-[1.8]"
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item, onCitationClick)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`b-${idx}`);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(`h3-${idx}`);
      elements.push(
        <h4 key={idx} className="text-[15px] font-bold text-slate-900 dark:text-white mt-5 mb-1.5">
          {renderInline(line.slice(4), onCitationClick)}
        </h4>
      );
      return;
    }
    if (line.startsWith("## ")) {
      flushList(`h2-${idx}`);
      elements.push(
        <h3
          key={idx}
          className="text-lg font-bold text-emerald-800 dark:text-emerald-300 mt-6 mb-2 pb-1.5 border-b border-emerald-200/70 dark:border-emerald-900/60"
        >
          {renderInline(line.slice(3), onCitationClick)}
        </h3>
      );
      return;
    }
    if (line.startsWith("# ")) {
      flushList(`h1-${idx}`);
      elements.push(
        <h2 key={idx} className="text-xl font-bold text-slate-900 dark:text-white mt-4 mb-2">
          {renderInline(line.slice(2), onCitationClick)}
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
        className="text-[15px] text-slate-800 dark:text-slate-200 leading-[1.85] my-2.5"
      >
        {renderInline(line, onCitationClick)}
      </p>
    );
  });

  flushList("end");
  return <article className="space-y-0.5">{elements}</article>;
}
