"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { prepareUploadFiles, type PreparedPageFile } from "@/lib/client-media";
import type { Subject } from "@/lib/types";

interface QueueItem {
  id: string;
  label: string;
  pageNumber: number;
  prepared: PreparedPageFile;
  status: "queued" | "uploading" | "extracting" | "done" | "error";
  error?: string;
  factsCount?: number;
  connectedSubjects?: Array<{ id: string; name: string; color: string }>;
  mergeSuggestions?: number;
}

export default function UploadPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [subjectId, setSubjectId] = useState("");
  const [bookTitle, setBookTitle] = useState("");
  const [existingBooks, setExistingBooks] = useState<
    Array<{ id: string; title: string; subject_id: string }>
  >([]);
  const [startPage, setStartPage] = useState(1);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const loadSubjectsAndBooks = useCallback(async () => {
    setSubjectsLoading(true);
    setGlobalError(null);
    try {
      const [sRes, bRes] = await Promise.all([fetch("/api/subjects"), fetch("/api/books")]);
      const sJson = await sRes.json();
      if (!sRes.ok) {
        throw new Error(sJson.error || `Could not load subjects (HTTP ${sRes.status}).`);
      }
      const list: Subject[] = sJson.subjects ?? [];
      setSubjects(list);
      if (list.length > 0) {
        setSubjectId((prev) => prev || list[0].id);
      } else {
        setGlobalError(
          "No subjects found yet. Make sure supabase/migrations/001_initial_schema.sql has been run in Supabase SQL Editor."
        );
      }
      if (bRes.ok) {
        const bJson = await bRes.json();
        setExistingBooks(bJson.books ?? []);
      }
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : "Could not load subjects. Check your Supabase setup."
      );
    } finally {
      setSubjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetch("/api/subjects"), fetch("/api/books")])
      .then(async ([sRes, bRes]) => {
        const sJson = await sRes.json();
        if (!sRes.ok) {
          throw new Error(sJson.error || `Could not load subjects (HTTP ${sRes.status}).`);
        }
        const bJson = bRes.ok ? await bRes.json() : { books: [] };
        if (cancelled) return;
        const list: Subject[] = sJson.subjects ?? [];
        setSubjects(list);
        if (list.length > 0) {
          setSubjectId((prev) => prev || list[0].id);
        } else {
          setGlobalError(
            "No subjects found yet. Make sure supabase/migrations/001_initial_schema.sql has been run in Supabase SQL Editor."
          );
        }
        setExistingBooks(bJson.books ?? []);
      })
      .catch((err) => {
        if (!cancelled) {
          setGlobalError(
            err instanceof Error
              ? err.message
              : "Could not load subjects. Check your Supabase setup."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSubjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    setSelectedFiles((prev) => [...prev, ...incoming]);
    setGlobalError(null);
  }

  function removeFile(index: number) {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleStartUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!subjectId || !bookTitle.trim() || selectedFiles.length === 0) {
      setGlobalError(
        "Please choose a subject, enter a book title, and pick at least one image or PDF."
      );
      return;
    }

    setGlobalError(null);
    setPreparing(true);

    let items: QueueItem[] = [];
    try {
      const prepared = await prepareUploadFiles(selectedFiles);
      items = prepared.map((p, idx) => ({
        id: `${Date.now()}-${idx}`,
        label: p.label,
        pageNumber: startPage + p.pageOffset,
        prepared: p,
        status: "queued",
      }));
      setQueue(items);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : "Failed to prepare files.");
      setPreparing(false);
      return;
    }
    setPreparing(false);
    setProcessing(true);

    const updateItem = (id: string, patch: Partial<QueueItem>) => {
      setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    };

    for (const item of items) {
      try {
        updateItem(item.id, { status: "uploading" });

        const urlRes = await fetch("/api/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subjectId,
            bookTitle: bookTitle.trim(),
            pageNumber: item.pageNumber,
            mimeType: item.prepared.mimeType,
            fileExtension: item.prepared.fileExtension,
          }),
        });
        const urlJson = await urlRes.json();
        if (!urlRes.ok) throw new Error(urlJson.error || "Failed to prepare upload URL.");

        const putRes = await fetch(urlJson.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": item.prepared.mimeType },
          body: item.prepared.blob,
        });
        if (!putRes.ok) throw new Error("Direct upload to Supabase Storage failed.");

        updateItem(item.id, { status: "extracting" });
        const ingestRes = await fetch("/api/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pageId: urlJson.page.id }),
        });
        const ingestJson = await ingestRes.json();
        if (!ingestRes.ok) throw new Error(ingestJson.error || "AI extraction failed.");

        updateItem(item.id, {
          status: "done",
          factsCount: ingestJson.summary?.factsInserted ?? 0,
          connectedSubjects: ingestJson.summary?.connectedSubjects ?? [],
          mergeSuggestions: ingestJson.summary?.mergeSuggestionsCreated ?? 0,
        });

        await new Promise((r) => setTimeout(r, 1200));
      } catch (err) {
        updateItem(item.id, {
          status: "error",
          error: err instanceof Error ? err.message : "Upload failed.",
        });
      }
    }

    setProcessing(false);
  }

  const doneCount = queue.filter((q) => q.status === "done").length;
  const progressPct = queue.length > 0 ? Math.round((doneCount / queue.length) * 100) : 0;

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <UploadCloud className="h-5 w-5" />
            </span>
            Upload Book Pages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            Photos are auto-compressed to save free storage. Chapter PDFs split page-by-page so every citation keeps its exact printed page number.
          </p>
        </div>

        <form onSubmit={handleStartUpload} className="surface-card p-5 sm:p-7 space-y-6">
          {/* Step 1 */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px]">
                1
              </span>
              Source Details
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subject (BCS Syllabus)
                  </label>
                  {subjects.length === 0 && !subjectsLoading && (
                    <button
                      type="button"
                      onClick={loadSubjectsAndBooks}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  disabled={processing || subjectsLoading || subjects.length === 0}
                  className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 disabled:opacity-60"
                >
                  {subjectsLoading && (
                    <option value="">Loading BCS subjects…</option>
                  )}
                  {!subjectsLoading && subjects.length === 0 && (
                    <option value="">No subjects loaded — see error below</option>
                  )}
                  {subjects.map((s) => (
                    <option
                      key={s.id}
                      value={s.id}
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {s.name_bn ? `${s.name_bn} — ${s.name}` : s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Start Page #
                </label>
                <input
                  type="number"
                  min={1}
                  value={startPage}
                  onChange={(e) => setStartPage(Math.max(1, Number(e.target.value) || 1))}
                  disabled={processing}
                  className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Book Name (shown on citations)
              </label>
              <input
                list="existing-books"
                type="text"
                required
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                disabled={processing}
                placeholder="e.g., MP3 Bangladesh Affairs or Bangla Sahitya"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-950/80 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
              />
              <datalist id="existing-books">
                {existingBooks.map((b) => (
                  <option key={b.id} value={b.title} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Step 2 */}
          <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px]">
                2
              </span>
              Add Screenshots, Photos or PDF
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 sm:p-10 text-center cursor-pointer transition-all ${
                dragging
                  ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 scale-[1.01]"
                  : "border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-950/50"
              }`}
            >
              <div className="flex items-center gap-2 mb-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <UploadCloud className="h-5 w-5" />
                </span>
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 sm:hidden">
                  <Camera className="h-5 w-5" />
                </span>
              </div>
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Tap to select photos or PDF (or drag &amp; drop)
              </span>
              <span className="text-xs text-slate-500 mt-1">
                Mixed Bengali (বাংলা) &amp; English · up to 40 pages per PDF
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                disabled={processing}
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            {selectedFiles.length > 0 && (
              <div className="space-y-1.5">
                {selectedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span className="font-medium truncate">{file.name}</span>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {(file.size / 1024 / 1024).toFixed(2)} MB
                      </span>
                    </div>
                    {!processing && (
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="rounded-lg p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        aria-label="Remove file"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {globalError && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{globalError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={preparing || processing || selectedFiles.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-3.5 text-sm font-semibold shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {(preparing || processing) && <Loader2 className="h-4 w-4 animate-spin" />}
            {preparing
              ? "Compressing & splitting pages…"
              : processing
              ? `Processing (${doneCount}/${queue.length} done)…`
              : `Extract & Connect ${selectedFiles.length > 0 ? `(${selectedFiles.length})` : "Facts"}`}
          </button>
        </form>

        {/* Live Progress Queue */}
        {queue.length > 0 && (
          <div className="surface-card p-5 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                  Extraction Progress ({doneCount}/{queue.length})
                </h2>
                {!processing && doneCount > 0 && (
                  <Link
                    href="/revise"
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Open Revision Mode →
                  </Link>
                )}
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-950/50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      p. {item.pageNumber} · {item.label}
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5 font-semibold">
                      {item.status === "queued" && <span className="text-slate-400">Queued</span>}
                      {item.status === "uploading" && (
                        <span className="text-blue-600 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Uploading
                        </span>
                      )}
                      {item.status === "extracting" && (
                        <span className="text-purple-600 dark:text-purple-400 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Linking
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {item.factsCount} facts
                        </span>
                      )}
                      {item.status === "error" && (
                        <span className="text-red-600 flex items-center gap-1">
                          <AlertCircle className="h-3.5 w-3.5" /> Failed
                        </span>
                      )}
                    </div>
                  </div>

                  {item.error && (
                    <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
                      {item.error}
                    </p>
                  )}

                  {item.status === "done" &&
                    item.connectedSubjects &&
                    item.connectedSubjects.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        <span className="font-medium">Linked to:</span>
                        {item.connectedSubjects.map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/60 px-2.5 py-0.5 font-semibold"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: s.color }}
                            />
                            {s.name}
                          </span>
                        ))}
                      </div>
                    )}

                  {item.status === "done" && (item.mergeSuggestions ?? 0) > 0 && (
                    <div className="mt-1.5 text-[11px] text-slate-500">
                      {item.mergeSuggestions} possible match(es) awaiting review on your{" "}
                      <Link href="/" className="text-emerald-600 font-semibold underline">
                        Hub
                      </Link>
                      .
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
