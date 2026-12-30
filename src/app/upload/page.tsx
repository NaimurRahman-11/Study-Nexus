"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SubjectSelect } from "@/components/SubjectSelect";
import { ToastContainer, type ToastItem } from "@/components/Toast";
import { prepareUploadFiles, type PreparedPageFile } from "@/lib/client-media";
import type { Subject } from "@/lib/types";

const SUBJECTS_CACHE_KEY = "studynexus-subjects-v1";
const BOOKS_CACHE_KEY = "studynexus-books-v1";

interface SelectedEntry {
  id: string;
  file: File;
  previewUrl: string | null;
  source?: "clipboard" | "camera" | "file";
}

interface QueueItem {
  id: string;
  label: string;
  pageNumber: number;
  prepared: PreparedPageFile;
  pageId?: string;
  status: "queued" | "uploading" | "extracting" | "done" | "error";
  durationMs?: number;
  error?: string;
  factsCount?: number;
  connectedSubjects?: Array<{ id: string; name: string; color: string }>;
  mergeSuggestions?: number;
}

function formatSeconds(ms: number): string {
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

function makeNamedImageFilename(prefix: string, mimeType: string): string {
  const ext = mimeType.includes("jpeg") ? "jpg" : mimeType.includes("webp") ? "webp" : "png";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${prefix}-${stamp}.${ext}`;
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
  const [entries, setEntries] = useState<SelectedEntry[]>([]);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());
  const [preparing, setPreparing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [stageLabel, setStageLabel] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastBatchSummary, setLastBatchSummary] = useState<{
    done: number;
    failed: number;
    facts: number;
    totalMs: number;
    linkedNames: string[];
  } | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const batchStartRef = useRef<number | null>(null);
  const entriesRef = useRef<SelectedEntry[]>([]);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  // Revoke object URLs on unmount to avoid memory leaks
  useEffect(() => {
    return () => {
      entriesRef.current.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      });
    };
  }, []);

  const pushToast = useCallback((type: ToastItem["type"], title: string, message?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addFiles = useCallback(
    (incoming: File[], source: "clipboard" | "camera" | "file" = "file") => {
      if (incoming.length === 0) return;
      const newEntries: SelectedEntry[] = incoming.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
        source,
      }));
      setEntries((prev) => [...prev, ...newEntries]);
      setGlobalError(null);
      setLastBatchSummary(null);

      if (source === "clipboard") {
        pushToast(
          "success",
          "Screenshot pasted!",
          `Added ${incoming.length} image(s) from your clipboard.`
        );
      } else if (source === "camera") {
        pushToast(
          "success",
          "Photo captured!",
          `Ready to extract — tap Take Photo again to snap another page.`
        );
      } else {
        pushToast("info", `Added ${incoming.length} file(s)`, incoming[0].name);
      }
    },
    [pushToast]
  );

  // Hydrate instantly from localStorage cache, then refresh silently from Supabase
  const fetchSubjectsAndBooks = useCallback(async (isInitial = false) => {
    if (!isInitial) setSubjectsLoading(true);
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
        try {
          localStorage.setItem(SUBJECTS_CACHE_KEY, JSON.stringify(list));
        } catch {
          // Ignore storage quota errors
        }
      } else {
        setGlobalError(
          "No subjects found yet. Make sure supabase/migrations/001_initial_schema.sql and 002_grant_permissions.sql have been run."
        );
      }
      if (bRes.ok) {
        const bJson = await bRes.json();
        const bList = bJson.books ?? [];
        setExistingBooks(bList);
        try {
          localStorage.setItem(
            BOOKS_CACHE_KEY,
            JSON.stringify(
              bList.map((b: { id: string; title: string; subject_id: string }) => ({
                id: b.id,
                title: b.title,
                subject_id: b.subject_id,
              }))
            )
          );
        } catch {
          // Ignore
        }
      }
      setGlobalError(null);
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
    // Defer cache hydration to microtask so it stays hydration-safe & ESLint-clean
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const cachedSubj = localStorage.getItem(SUBJECTS_CACHE_KEY);
        if (cachedSubj) {
          const parsed = JSON.parse(cachedSubj) as Subject[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSubjects(parsed);
            setSubjectId((prev) => prev || parsed[0].id);
            setSubjectsLoading(false);
          }
        }
        const cachedBooks = localStorage.getItem(BOOKS_CACHE_KEY);
        if (cachedBooks) {
          const parsed = JSON.parse(cachedBooks) as Array<{
            id: string;
            title: string;
            subject_id: string;
          }>;
          if (Array.isArray(parsed)) setExistingBooks(parsed);
        }
      } catch {
        // Ignore corrupt cache
      }
      // Refresh in background from Supabase
      void fetchSubjectsAndBooks(true);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchSubjectsAndBooks]);

  // Global Ctrl+V / Cmd+V screenshot paste handler
  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      if (processing) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            imageFiles.push(
              new File([blob], makeNamedImageFilename("clipboard", blob.type || "image/png"), {
                type: blob.type || "image/png",
              })
            );
          }
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        addFiles(imageFiles, "clipboard");
      }
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addFiles, processing]);

  // Live elapsed timer while preparing / processing
  useEffect(() => {
    if (!preparing && !processing) return;
    if (batchStartRef.current === null) batchStartRef.current = Date.now();
    const interval = setInterval(() => {
      if (batchStartRef.current !== null) {
        setElapsedMs(Date.now() - batchStartRef.current);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [preparing, processing]);

  async function handlePasteButtonClick() {
    if (processing) return;
    try {
      if (!navigator.clipboard?.read) {
        pushToast("info", "Use Ctrl+V to paste", "Take a screenshot and press Ctrl+V (or Cmd+V) right on this page.");
        return;
      }
      const clipItems = await navigator.clipboard.read();
      const imageFiles: File[] = [];
      for (const ci of clipItems) {
        const imgType = ci.types.find((t) => t.startsWith("image/"));
        if (imgType) {
          const blob = await ci.getType(imgType);
          imageFiles.push(
            new File([blob], makeNamedImageFilename("clipboard", imgType), { type: imgType })
          );
        }
      }
      if (imageFiles.length === 0) {
        pushToast(
          "info",
          "No image in clipboard",
          "Copy or capture a screenshot first, then click Paste or press Ctrl+V."
        );
        return;
      }
      addFiles(imageFiles, "clipboard");
    } catch {
      pushToast(
        "info",
        "Clipboard permission needed",
        "No problem — simply press Ctrl+V (or Cmd+V) anywhere on this page to paste your screenshot!"
      );
    }
  }

  function removeEntry(id: string) {
    setEntries((prev) => {
      const target = prev.find((e) => e.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((e) => e.id !== id);
    });
  }

  async function handleStartUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!subjectId || !bookTitle.trim() || entries.length === 0) {
      const msg =
        "Please select a subject, enter a book name, and add or paste at least one screenshot or PDF.";
      setGlobalError(msg);
      pushToast("error", "Missing details", msg);
      return;
    }

    setGlobalError(null);
    setLastBatchSummary(null);
    batchStartRef.current = Date.now();
    setElapsedMs(0);
    setPreparing(true);
    setStageLabel("Compressing images & splitting PDF pages…");

    let items: QueueItem[] = [];
    try {
      const prepared = await prepareUploadFiles(entries.map((entry) => entry.file));
      items = prepared.map((p, idx) => ({
        id: `${Date.now()}-${idx}`,
        label: p.label,
        pageNumber: startPage + p.pageOffset,
        prepared: p,
        status: "queued",
      }));
      setQueue(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to prepare files.";
      setGlobalError(msg);
      pushToast("error", "File preparation failed", msg);
      setPreparing(false);
      batchStartRef.current = null;
      return;
    }

    setPreparing(false);
    setProcessing(true);

    const updateItem = (id: string, patch: Partial<QueueItem>) => {
      setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    };

    let doneTotal = 0;
    let failedTotal = 0;
    let factsTotal = 0;
    const linkedSubjectNames = new Set<string>();

    const processSingleItem = async (item: QueueItem) => {
      const itemStart = Date.now();
      let currentPageId = item.pageId;

      if (!currentPageId) {
        setStageLabel(`Uploading page ${item.pageNumber}…`);
        updateItem(item.id, { status: "uploading", error: undefined });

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

        currentPageId = urlJson.page.id as string;
        updateItem(item.id, { pageId: currentPageId });
      }

      setStageLabel(`AI reading & linking concepts for p. ${item.pageNumber}…`);
      updateItem(item.id, { status: "extracting", error: undefined });

      const ingestRes = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageId: currentPageId }),
      });
      const ingestJson = await ingestRes.json();
      if (!ingestRes.ok) throw new Error(ingestJson.error || "AI extraction failed.");

      const fCount = ingestJson.summary?.factsInserted ?? 0;
      const cSubjs: Array<{ id: string; name: string; color: string }> =
        ingestJson.summary?.connectedSubjects ?? [];

      updateItem(item.id, {
        status: "done",
        pageId: currentPageId,
        durationMs: Date.now() - itemStart,
        factsCount: fCount,
        connectedSubjects: cSubjs,
        mergeSuggestions: ingestJson.summary?.mergeSuggestionsCreated ?? 0,
      });

      return { fCount, cSubjs };
    };

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const itemStart = Date.now();
      try {
        const { fCount, cSubjs } = await processSingleItem(item);
        doneTotal += 1;
        factsTotal += fCount;
        cSubjs.forEach((s) => linkedSubjectNames.add(s.name));
        await new Promise((r) => setTimeout(r, 900));
      } catch (err) {
        failedTotal += 1;
        const msg = err instanceof Error ? err.message : "Upload failed.";
        updateItem(item.id, {
          status: "error",
          durationMs: Date.now() - itemStart,
          error: msg,
        });
        pushToast("error", `Page ${item.pageNumber} failed`, msg);
      }
    }

    const totalMs = batchStartRef.current ? Date.now() - batchStartRef.current : 0;
    setElapsedMs(totalMs);
    batchStartRef.current = null;
    setProcessing(false);
    setStageLabel("");

    const summary = {
      done: doneTotal,
      failed: failedTotal,
      facts: factsTotal,
      totalMs,
      linkedNames: Array.from(linkedSubjectNames),
    };
    setLastBatchSummary(summary);

    if (doneTotal > 0 && failedTotal === 0) {
      pushToast(
        "success",
        `Collected ${factsTotal} facts in ${formatSeconds(totalMs)}!`,
        summary.linkedNames.length > 0
          ? `Linked with ${summary.linkedNames.join(", ")}.`
          : `All ${doneTotal} page(s) saved to your Knowledge Collections.`
      );
    } else if (doneTotal > 0 && failedTotal > 0) {
      pushToast(
        "info",
        `Finished with ${failedTotal} error(s)`,
        `${doneTotal} page(s) succeeded (${factsTotal} facts). You can retry failed pages in Library.`
      );
    }
  }

  const retryQueueItem = useCallback(
    async (item: QueueItem) => {
      if (retryingIds.has(item.id) || processing) return;
      setRetryingIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });

      const updateItem = (id: string, patch: Partial<QueueItem>) => {
        setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
      };

      const itemStart = Date.now();
      let currentPageId = item.pageId;
      try {
        if (!currentPageId) {
          updateItem(item.id, { status: "uploading", error: undefined });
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

          currentPageId = urlJson.page.id as string;
          updateItem(item.id, { pageId: currentPageId });
        }

        updateItem(item.id, { status: "extracting", error: undefined });
        const ingestRes = await fetch("/api/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pageId: currentPageId }),
        });
        const ingestJson = await ingestRes.json();
        if (!ingestRes.ok) throw new Error(ingestJson.error || "AI extraction failed.");

        const fCount = ingestJson.summary?.factsInserted ?? 0;
        const cSubjs: Array<{ id: string; name: string; color: string }> =
          ingestJson.summary?.connectedSubjects ?? [];

        updateItem(item.id, {
          status: "done",
          pageId: currentPageId,
          durationMs: Date.now() - itemStart,
          factsCount: fCount,
          connectedSubjects: cSubjs,
          mergeSuggestions: ingestJson.summary?.mergeSuggestionsCreated ?? 0,
        });

        setLastBatchSummary((prev) =>
          prev
            ? {
                ...prev,
                done: prev.done + 1,
                failed: Math.max(0, prev.failed - 1),
                facts: prev.facts + fCount,
                linkedNames: Array.from(
                  new Set([...prev.linkedNames, ...cSubjs.map((s) => s.name)])
                ),
              }
            : prev
        );

        pushToast(
          "success",
          `Page ${item.pageNumber} extracted!`,
          `Collected ${fCount} facts in ${formatSeconds(Date.now() - itemStart)}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Retry failed.";
        updateItem(item.id, {
          status: "error",
          durationMs: Date.now() - itemStart,
          error: msg,
        });
        pushToast("error", `Retry failed for p. ${item.pageNumber}`, msg);
      } finally {
        setRetryingIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [bookTitle, processing, pushToast, retryingIds, subjectId]
  );

  const retryAllFailed = useCallback(async () => {
    const failedItems = queue.filter((q) => q.status === "error");
    for (const item of failedItems) {
      await retryQueueItem(item);
    }
  }, [queue, retryQueueItem]);

  const doneCount = queue.filter((q) => q.status === "done").length;
  const failedCount = queue.filter((q) => q.status === "error").length;
  const finishedCount = doneCount + failedCount;
  const progressPct = queue.length > 0 ? Math.round((finishedCount / queue.length) * 100) : 0;

  // Quick-pick chips for books the user already uploaded
  const matchingBooks = existingBooks
    .filter((b) => !subjectId || b.subject_id === subjectId)
    .slice(0, 5);

  return (
    <AppShell>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <UploadCloud className="h-5 w-5" />
            </span>
            Upload Book Pages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            Upload PDFs, take phone photos, or simply press{" "}
            <kbd className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold">
              Ctrl+V
            </kbd>{" "}
            to paste screenshots straight from your clipboard.
          </p>
        </div>

        <form onSubmit={handleStartUpload} className="surface-card p-5 sm:p-7 space-y-6">
          {/* Step 1: Modern Subject Dropdown + Book */}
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
                      onClick={() => fetchSubjectsAndBooks(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>

                <SubjectSelect
                  subjects={subjects}
                  value={subjectId}
                  onChange={setSubjectId}
                  loading={subjectsLoading}
                  disabled={processing || preparing}
                />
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
                  disabled={processing || preparing}
                  className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/95 dark:bg-slate-950/90 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Book Name (shown on citations)
              </label>
              <input
                list="existing-books"
                type="text"
                required
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                disabled={processing || preparing}
                placeholder="e.g., MP3 Bangladesh Affairs or Bangla Sahitya"
                className="w-full rounded-xl border border-slate-300/80 dark:border-slate-700/80 bg-white/95 dark:bg-slate-950/90 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15"
              />
              <datalist id="existing-books">
                {existingBooks.map((b) => (
                  <option key={b.id} value={b.title} />
                ))}
              </datalist>
              {matchingBooks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {matchingBooks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBookTitle(b.title)}
                      className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      {b.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Drop Zone + Camera Capture + Clipboard Paste */}
          <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px]">
                  2
                </span>
                Add Book Pages
              </div>

              <div className="flex items-center gap-2">
                {/* Direct rear-camera photo capture (opens phone camera immediately) */}
                <label
                  className={`inline-flex items-center gap-1.5 rounded-xl border border-sky-300/80 dark:border-sky-700/80 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-3 py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300 active:scale-95 transition-all cursor-pointer ${
                    processing || preparing ? "opacity-50 pointer-events-none" : ""
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={processing || preparing}
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length > 0) {
                        const renamed = files.map(
                          (f) =>
                            new File([f], makeNamedImageFilename("camera", f.type || "image/jpeg"), {
                              type: f.type || "image/jpeg",
                            })
                        );
                        addFiles(renamed, "camera");
                      }
                      e.target.value = "";
                    }}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  disabled={processing || preparing}
                  onClick={handlePasteButtonClick}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/80 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 active:scale-95 transition-all disabled:opacity-50"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Paste Screenshot</span>
                  <span className="sm:hidden">Paste</span>
                </button>
              </div>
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
                addFiles(Array.from(e.dataTransfer.files), "file");
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 sm:p-9 text-center cursor-pointer transition-all ${
                dragging
                  ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 scale-[1.01]"
                  : "border-slate-300 dark:border-slate-700 hover:border-emerald-500 bg-slate-50/70 dark:bg-slate-950/50"
              }`}
            >
              <div className="flex items-center gap-2 mb-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <UploadCloud className="h-5 w-5" />
                </span>
              </div>
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Drop files, tap to browse, take a photo, or press Ctrl+V
              </span>
              <span className="text-xs text-slate-500 mt-1">
                Mixed Bengali (বাংলা) &amp; English · Images auto-compressed (~200–350 KB)
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                disabled={processing || preparing}
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []), "file");
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            {/* File Queue Preview with Image Thumbnails */}
            {entries.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-950/70 p-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {entry.previewUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={entry.previewUrl}
                          alt={entry.file.name}
                          className="h-11 w-11 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 shrink-0">
                          <FileText className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold truncate text-slate-800 dark:text-slate-100">
                          {entry.file.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          {entry.source === "clipboard" && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <ImageIcon className="h-3 w-3" /> Clipboard
                            </span>
                          )}
                          {entry.source === "camera" && (
                            <span className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400 font-semibold">
                              <Camera className="h-3 w-3" /> Camera
                            </span>
                          )}
                          <span>{(entry.file.size / 1024 / 1024).toFixed(2)} MB</span>
                        </div>
                      </div>
                    </div>
                    {!processing && !preparing && (
                      <button
                        type="button"
                        onClick={() => removeEntry(entry.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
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
            <div className="flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{globalError}</span>
            </div>
          )}

          {/* Submit Button with Live Timer */}
          <button
            type="submit"
            disabled={preparing || processing || entries.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-3.5 text-sm font-semibold shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {(preparing || processing) && <Loader2 className="h-4 w-4 animate-spin" />}
            {preparing || processing ? (
              <span className="flex items-center gap-2">
                <span>{stageLabel || "Processing…"}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-mono">
                  <Clock className="h-3 w-3" /> {formatSeconds(elapsedMs)}
                </span>
              </span>
            ) : (
              `Extract & Connect ${entries.length > 0 ? `(${entries.length})` : "Facts"}`
            )}
          </button>
        </form>

        {/* Completion Alert Banner */}
        {lastBatchSummary && !processing && !preparing && (
          <div
            className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              lastBatchSummary.failed === 0
                ? "border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-100"
                : "border-amber-300/80 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/35 text-amber-900 dark:text-amber-100"
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="font-bold">
                  Processed {lastBatchSummary.done} page(s) in{" "}
                  {formatSeconds(lastBatchSummary.totalMs)} · {lastBatchSummary.facts} facts
                  collected
                  {lastBatchSummary.failed > 0 ? ` · ${lastBatchSummary.failed} failed` : ""}
                </div>
                {lastBatchSummary.linkedNames.length > 0 && (
                  <div className="text-xs opacity-90 mt-0.5">
                    Connected to: {lastBatchSummary.linkedNames.join(", ")}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {lastBatchSummary.failed > 0 && (
                <button
                  type="button"
                  onClick={retryAllFailed}
                  disabled={retryingIds.size > 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 text-xs font-bold active:scale-95 transition-all disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${retryingIds.size > 0 ? "animate-spin" : ""}`}
                  />
                  Retry Failed ({lastBatchSummary.failed})
                </button>
              )}
              <Link
                href="/revise"
                className="shrink-0 inline-flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold transition-colors"
              >
                Open Collections →
              </Link>
            </div>
          </div>
        )}

        {/* Live Progress Queue with Per-Page Timer */}
        {queue.length > 0 && (
          <div className="surface-card p-5 space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <span>
                    Extraction Progress ({doneCount}/{queue.length})
                  </span>
                  {(processing || preparing) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                      <Clock className="h-3 w-3" /> {formatSeconds(elapsedMs)}
                    </span>
                  )}
                </h2>
                <span className="text-xs font-bold text-slate-500">{progressPct}%</span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 transition-all duration-500 ${
                    processing ? "animate-pulse" : ""
                  }`}
                  style={{ width: `${Math.max(processing ? 6 : 0, progressPct)}%` }}
                />
              </div>

              {stageLabel && (
                <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {stageLabel}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/75 dark:bg-slate-950/60 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      p. {item.pageNumber} · {item.label}
                    </div>
                    <div className="shrink-0 flex items-center gap-2 font-semibold">
                      {item.durationMs !== undefined && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {formatSeconds(item.durationMs)}
                        </span>
                      )}
                      {item.status === "queued" && <span className="text-slate-400">Queued</span>}
                      {item.status === "uploading" && (
                        <span className="text-blue-600 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> Uploading
                        </span>
                      )}
                      {item.status === "extracting" && (
                        <span className="text-purple-600 dark:text-purple-400 flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" /> AI Linking
                        </span>
                      )}
                      {item.status === "done" && (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {item.factsCount} facts
                        </span>
                      )}
                      {item.status === "error" && (
                        <div className="flex items-center gap-2">
                          <span className="text-red-600 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5" /> Failed
                          </span>
                          <button
                            type="button"
                            onClick={() => retryQueueItem(item)}
                            disabled={retryingIds.has(item.id) || processing}
                            title="Retry extraction"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold active:scale-95 transition-all disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${retryingIds.has(item.id) ? "animate-spin" : ""}`}
                            />
                            Retry
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {item.error && (
                    <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400 break-words">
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
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
