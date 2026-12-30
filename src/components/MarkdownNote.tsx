"use client";

import React from "react";

/**
 * Lightweight safe Markdown renderer for synthesized revision sheets (no dangerouslySetInnerHTML).
 * Supports headings (#, ##, ###), bullet lists, bold (**text**), and highlighted [Book, p. X] citations.
 */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+,\s*p\.\s*\d+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("[") && part.endsWith("]") && /,\s*p\.\s*\d+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="inline-flex items-center rounded-md bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 mx-0.5"
        >
          {part.slice(1, -1)}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownNote({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`${keyPrefix}-ul`} className="list-disc pl-5 space-y-1.5 my-2 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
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
        <h4 key={idx} className="text-sm font-bold text-slate-900 dark:text-white mt-4 mb-1">
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }
    if (line.startsWith("## ")) {
      flushList(`h2-${idx}`);
      elements.push(
        <h3 key={idx} className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-5 mb-1.5 border-b border-emerald-100 dark:border-emerald-900/50 pb-1">
          {renderInline(line.slice(3))}
        </h3>
      );
      return;
    }
    if (line.startsWith("# ")) {
      flushList(`h1-${idx}`);
      elements.push(
        <h2 key={idx} className="text-lg font-bold text-slate-900 dark:text-white mt-3 mb-2">
          {renderInline(line.slice(2))}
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
      <p key={idx} className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed my-2">
        {renderInline(line)}
      </p>
    );
  });

  flushList("end");
  return <div className="space-y-0.5">{elements}</div>;
}
