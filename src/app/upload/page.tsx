"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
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
  const [subjectId, setSubjectId] = useState("");
  const [bookTitle, setBookTitle] = useState("");
  const [existingBooks, setExistingBooks] = useState<Array<{ id: string; title: string; subject_id: string }>>([]);
  const [startPage, setStartPage] = useState(1);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/subjects").then((r) => r.json()), fetch("/api/books").then((r) => r.json())])
      .then(([sJson, bJson]) => {
        const list: Subject[] = sJson.subjects ?? [];
        setSubjects(list);
        if (list.length > 0) setSubjectId(list[0].id);
        setExistingBooks(bJson.books ?? []);
      })
      .catch(() => setGlobalError("Could not load subjects. Check your Supabase setup."));
  }, []);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setSelectedFiles(files);
    setGlobalError(null);
  }

  async function handleStartUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!subjectId || !bookTitle.trim() || selectedFiles.length === 0) {
      setGlobalError("Please choose a subject, enter a book title, and pick at least one image or PDF.");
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

        // 1. Get signed upload URL from server (bypasses Vercel 4.5 MB limit)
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

        // 2. Upload compressed image / single PDF page directly to Supabase Storage
        const putRes = await fetch(urlJson.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": item.prepared.mimeType },
          body: item.prepared.blob,
        });
        if (!putRes.ok) throw new Error("Direct upload to Supabase Storage failed.");

        // 3. Trigger Gemini extraction + embeddings + cross-subject linker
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

        // Gentle pause between pages to respect Gemini free-tier RPM quota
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

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Upload Book Pages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Phone photos &amp; screenshots are compressed automatically to save free storage. Chapter PDFs are split page-by-page so citations keep exact printed page numbers.
          </p>
        </div>

        <form
          onSubmit={handleStartUpload}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Subject
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={processing}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.name_bn ? `(${s.name_bn})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Starting Printed Page Number
              </label>
              <input
                type="number"
                min={1}
                value={startPage}
                onChange={(e) => setStartPage(Math.max(1, Number(e.target.value) || 1))}
                disabled={processing}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Book Name (for exact citations)
            </label>
            <input
              list="existing-books"
              type="text"
              required
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              disabled={processing}
              placeholder="e.g., MP3 Bangladesh Affairs or Bangla Sahitya"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
            <datalist id="existing-books">
              {existingBooks.map((b) => (
                <option key={b.id} value={b.title} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              Screenshots, Photos, or Chapter PDF (1–40 pages)
            </label>
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50 dark:bg-slate-950/60 p-8 text-center cursor-pointer transition-colors">
              <UploadCloud className="h-9 w-9 text-emerald-600 mb-2" />
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} file(s) selected`
                  : "Tap to choose screenshots, camera photo, or PDF"}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                Mixed Bengali (বাংলা) &amp; English supported
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                disabled={processing}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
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
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {(preparing || processing) && <Loader2 className="h-4 w-4 animate-spin" />}
            {preparing
              ? "Compressing & splitting pages…"
              : processing
              ? `Processing (${doneCount}/${queue.length} done)…`
              : "Extract & Connect Facts"}
          </button>
        </form>

        {/* Live Progress Queue */}
        {queue.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                Extraction Progress ({doneCount}/{queue.length})
              </h2>
              {!processing && doneCount > 0 && (
                <Link
                  href="/revise"
                  className="text-xs font-semibold text-emerald-600 hover:underline"
                >
                  Open Revision Mode →
                </Link>
              )}
            </div>

            <div className="space-y-2">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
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
                        <span className="text-purple-600 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Reading &amp; Linking
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="text-emerald-600 flex items-center gap-1">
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
                    <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">{item.error}</p>
                  )}

                  {item.status === "done" &&
                    item.connectedSubjects &&
                    item.connectedSubjects.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        <span>Linked to:</span>
                        {item.connectedSubjects.map((s) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 font-medium"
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
                      {item.mergeSuggestions} possible cross-subject match(es) awaiting review on your{" "}
                      <Link href="/" className="text-emerald-600 underline">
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
