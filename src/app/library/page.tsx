"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { Subject } from "@/lib/types";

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
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Library &amp; Subjects
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage your books, retry any rate-limited pages, and customize your exam subjects.
          </p>
        </div>

        {/* Books List */}
        <section className="space-y-3">
          <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-emerald-600" />
            Books ({books.length})
          </h2>

          {loading ? (
            <div className="flex h-32 items-center justify-center text-slate-500 gap-2">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading library…
            </div>
          ) : books.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
              No books uploaded yet. Head to Upload to add your first screenshot or chapter PDF.
            </div>
          ) : (
            <div className="space-y-4">
              {books.map((book) => (
                <div
                  key={book.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-0.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: book.subject.color }}
                        />
                        <span>{book.subject.name}</span>
                      </div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white">
                        {book.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {book.pages.length} page(s) · {book.fact_count} extracted facts
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteBook(book.id, book.title)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      title="Delete book"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {book.pages.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {book.pages.map((p) => (
                        <div
                          key={p.id}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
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
                                className={`h-3 w-3 ${retryingPageId === p.id ? "animate-spin" : ""}`}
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
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="font-bold text-slate-900 dark:text-white">
            Subjects ({subjects.length})
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {subjects.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-sm"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <div className="min-w-0">
                  <div className="font-medium truncate">{s.name}</div>
                  {s.name_bn && (
                    <div className="text-[11px] text-slate-500 truncate">{s.name_bn}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddSubject} className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              placeholder="Add custom subject (English)"
              value={newSubjName}
              onChange={(e) => setNewSubjName(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="বাংলা নাম (optional)"
              value={newSubjBn}
              onChange={(e) => setNewSubjBn(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
            <input
              type="color"
              value={newSubjColor}
              onChange={(e) => setNewSubjColor(e.target.value)}
              className="h-9 w-12 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
