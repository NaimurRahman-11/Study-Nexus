"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { Subject } from "@/lib/types";

interface AuditCorrectionUI {
  factId: string;
  bookTitle: string;
  pageNumber: number;
  originalStatement: string;
  correctedStatement: string;
  correctedExcerpt: string | null;
  reason: string;
  applied?: boolean;
}

interface LibraryBook {
  id: string;
  title: string;
  author: string | null;
  fact_count: number;
  subject: { id: string; name: string; name_bn: string | null; color: string };
  pages: Array<{
    id: string;
    page_number: number;
    status: string;
    error_message: string | null;
    fact_count: number;
  }>;
}

export default function LibraryPage() {
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjBn, setNewSubjBn] = useState("");
  const [newSubjColor, setNewSubjColor] = useState("#059669");
  const [retryingPageId, setRetryingPageId] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditProgress, setAuditProgress] = useState<{ done: number; total: number; facts: number; failed: number } | null>(null);
  const [auditIssues, setAuditIssues] = useState<AuditCorrectionUI[]>([]);
  const [auditDone, setAuditDone] = useState(false);

  async function runFullAudit() {
    const donePages = books.flatMap((b) =>
      b.pages.filter((p) => p.status === "done").map((p) => ({ ...p, bookTitle: b.title }))
    );
    if (donePages.length === 0) return;
    setAuditing(true);
    setAuditDone(false);
    setAuditIssues([]);
    let factsChecked = 0;
    let failedPages = 0;
    const found: AuditCorrectionUI[] = [];

    for (let i = 0; i < donePages.length; i++) {
      const p = donePages[i];
      setAuditProgress({ done: i, total: donePages.length, facts: factsChecked, failed: failedPages });
      try {
        const res = await fetch("/api/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pageId: p.id }),
        });
        if (res.ok) {
          const json = await res.json();
          factsChecked += json.checkedCount ?? 0;
          for (const c of json.corrections ?? []) {
            found.push({
              ...c,
              bookTitle: json.bookTitle ?? p.bookTitle,
              pageNumber: json.pageNumber ?? p.page_number,
            });
          }
          setAuditIssues([...found]);
        } else {
          failedPages += 1;
        }
      } catch {
        failedPages += 1;
      }
      await new Promise((r) => setTimeout(r, 700));
    }

    setAuditProgress({ done: donePages.length, total: donePages.length, facts: factsChecked, failed: failedPages });
    setAuditing(false);
    setAuditDone(true);
  }

  async function applyAuditFix(issue: AuditCorrectionUI) {
    const res = await fetch(`/api/facts/${issue.factId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        statement: issue.correctedStatement,
        ...(issue.correctedExcerpt ? { excerpt: issue.correctedExcerpt } : {}),
      }),
    });
    if (res.ok) {
      setAuditIssues((prev) =>
        prev.map((it) => (it.factId === issue.factId ? { ...it, applied: true } : it))
      );
    }
  }

  async function applyAllAuditFixes() {
    for (const issue of auditIssues.filter((i) => !i.applied)) {
      await applyAuditFix(issue);
    }
  }

  async function loadAll() {
    setLoading(true);
    try {
      const [bRes, sRes] = await Promise.all([fetch("/api/books"), fetch("/api/subjects")]);
      const bJson = await bRes.json();
      const sJson = await sRes.json();
      setBooks(bJson.books ?? []);
      setSubjects(sJson.subjects ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch("/api/books"), fetch("/api/subjects")])
      .then(async ([bRes, sRes]) => {
        const bJson = await bRes.json();
        const sJson = await sRes.json();
        if (!cancelled) {
          setBooks(bJson.books ?? []);
          setSubjects(sJson.subjects ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!newSubjName.trim()) return;
    const res = await fetch("/api/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newSubjName.trim(),
        name_bn: newSubjBn.trim() || null,
        color: newSubjColor,
      }),
    });
    if (res.ok) {
      setNewSubjName("");
      setNewSubjBn("");
      await loadAll();
    }
  }

  async function handleRetryPage(pageId: string) {
    setRetryingPageId(pageId);
    try {
      await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId }),
      });
      await loadAll();
    } finally {
      setRetryingPageId(null);
    }
  }

  async function handleDeletePage(pageId: string) {
    if (!confirm("Delete this page and all facts extracted from it?")) return;
    await fetch(`/api/pages/${pageId}`, { method: "DELETE" });
    await loadAll();
  }

  async function handleDeleteBook(bookId: string, title: string) {
    if (!confirm(`Delete "${title}" and all its uploaded pages & facts?`)) return;
    await fetch(`/api/books?id=${bookId}`, { method: "DELETE" });
    await loadAll();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Library className="h-5 w-5" />
              </span>
              Library &amp; Subjects
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Manage uploaded books, verify digits/content against original images, and customize subjects.
            </p>
          </div>
          {books.some((b) => b.pages.some((p) => p.status === "done")) && (
            <button
              type="button"
              disabled={auditing}
              onClick={runFullAudit}
              className="self-start sm:self-auto inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2.5 text-xs font-bold shadow-sm active:scale-95 transition-all disabled:opacity-60"
            >
              {auditing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {auditing && auditProgress
                ? `Verifying ${auditProgress.done}/${auditProgress.total}…`
                : "Verify All Content"}
            </button>
          )}
        </div>

        {/* Validation Audit Report */}
        {(auditing || auditDone) && (
          <section className="surface-card p-5 space-y-3 border-emerald-300/70 dark:border-emerald-800/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {auditing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                ) : auditIssues.length === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-amber-500" />
                )}
                <span>
                  {auditing
                    ? `Checking digits & accuracy (${auditProgress?.done ?? 0}/${auditProgress?.total ?? 0} pages, ${auditProgress?.facts ?? 0} facts)…`
                    : auditIssues.length === 0
                    ? `Verified ${auditProgress?.facts ?? 0} facts across ${auditProgress?.total ?? 0} page(s) — zero mismatches found!${auditProgress?.failed ? ` (${auditProgress.failed} page(s) could not be checked — retry in a moment.)` : ""}`
                    : `Found ${auditIssues.length} mismatch(es) across ${auditProgress?.total ?? 0} page(s)${auditProgress?.failed ? ` (${auditProgress.failed} page(s) failed to check)` : ""}`}
                </span>
              </div>
              {auditIssues.some((i) => !i.applied) && !auditing && (
                <button
                  type="button"
                  onClick={applyAllAuditFixes}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply All Fixes
                </button>
              )}
            </div>

            {auditIssues.length > 0 && (
              <div className="space-y-2.5">
                {auditIssues.map((issue) => (
                  <div
                    key={issue.factId}
                    className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25 p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-amber-900 dark:text-amber-200">
                        {issue.bookTitle}, p. {issue.pageNumber} — {issue.reason}
                      </span>
                      {issue.applied ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Fixed &amp; cache cleared
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => applyAuditFix(issue)}
                          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold"
                        >
                          Apply Fix
                        </button>
                      )}
                    </div>
                    <div className="text-red-700 dark:text-red-300 line-through opacity-80">
                      {issue.originalStatement}
                    </div>
                    <div className="text-emerald-800 dark:text-emerald-300 font-semibold">
                      {issue.correctedStatement}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Books List */}
        <section className="space-y-3.5">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-600" />
            Books ({books.length})
          </h2>

          {loading ? (
            <div className="flex h-32 items-center justify-center text-slate-500 gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" /> Loading library…
            </div>
          ) : books.length === 0 ? (
            <div className="surface-card border-dashed p-9 text-center text-sm text-slate-500">
              No books uploaded yet. Head to Upload to add your first screenshot or chapter PDF.
            </div>
          ) : (
            <div className="space-y-4">
              {books.map((book) => (
                <div key={book.id} className="surface-card p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: book.subject.color }}
                        />
                        <span className="truncate">{book.subject.name}</span>
                      </div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white truncate">
                        {book.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {book.pages.length} page(s) · {book.fact_count} extracted facts
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteBook(book.id, book.title)}
                      className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 active:scale-95 transition-all"
                      title="Delete book"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {book.pages.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                      {book.pages.map((p) => (
                        <div
                          key={p.id}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/70 px-3 py-1.5 text-xs"
                        >
                          <span className="font-semibold">p. {p.page_number}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              p.status === "done"
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : p.status === "failed"
                                ? "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                                : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {p.status === "done" ? `${p.fact_count}f` : p.status}
                          </span>
                          {p.status !== "done" && (
                            <button
                              disabled={retryingPageId === p.id}
                              onClick={() => handleRetryPage(p.id)}
                              className="text-emerald-600 hover:text-emerald-700 disabled:opacity-50"
                              title="Retry extraction"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${
                                  retryingPageId === p.id ? "animate-spin" : ""
                                }`}
                              />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeletePage(p.id)}
                            className="text-slate-400 hover:text-red-600"
                            title="Delete page"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Manage Subjects */}
        <section className="surface-card p-5 sm:p-6 space-y-4">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">
            Subjects ({subjects.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {subjects.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-950/60 p-3 text-sm"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full shrink-0 ring-2 ring-slate-200/70 dark:ring-slate-800"
                  style={{ backgroundColor: s.color }}
                />
                <div className="min-w-0">
                  <div className="font-semibold text-xs sm:text-sm truncate">{s.name}</div>
                  {s.name_bn && (
                    <div className="text-[11px] text-slate-500 truncate">{s.name_bn}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddSubject}
            className="pt-4 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
          >
            <input
              type="text"
              placeholder="Custom subject (English)"
              value={newSubjName}
              onChange={(e) => setNewSubjName(e.target.value)}
              className="sm:col-span-5 rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="বাংলা নাম (optional)"
              value={newSubjBn}
              onChange={(e) => setNewSubjBn(e.target.value)}
              className="sm:col-span-4 rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"
            />
            <div className="sm:col-span-3 flex gap-2">
              <input
                type="color"
                value={newSubjColor}
                onChange={(e) => setNewSubjColor(e.target.value)}
                className="h-10 w-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer shrink-0"
              />
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-4 py-2.5 text-xs font-semibold active:scale-95 transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
