"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Loader2, Network, Sparkles, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KnowledgeGraphCanvas } from "@/components/KnowledgeGraphCanvas";
import { CATEGORY_LABELS } from "@/lib/constants";
import type { GraphNode, GraphPayload } from "@/lib/types";

export default function GraphPage() {
  const [data, setData] = useState<GraphPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [crossOnly, setCrossOnly] = useState(false);
  const [activeSubjectIds, setActiveSubjectIds] = useState<Set<string>>(new Set());
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (crossOnly) params.set("crossOnly", "true");
    if (activeSubjectIds.size > 0) {
      params.set("subjectIds", Array.from(activeSubjectIds).join(","));
    }

    fetch(`/api/graph?${params.toString()}`)
      .then((r) => r.json())
      .then((json: GraphPayload) => {
        if (!cancelled) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [crossOnly, activeSubjectIds]);

  function toggleSubject(id: string) {
    setLoading(true);
    setActiveSubjectIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Network className="h-5 w-5" />
              </span>
              Knowledge Graph
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Tap any node to preview and open Revision Mode. Gold nodes bridge multiple subjects.
            </p>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              setCrossOnly((v) => !v);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-all active:scale-95 self-start sm:self-auto ${
              crossOnly
                ? "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-200"
                : "bg-white/90 border-slate-300/80 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Cross-Subject Links Only
          </button>
        </div>

        {/* Horizontal scrollable subject filters on mobile */}
        {data && (
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
            {activeSubjectIds.size > 0 && (
              <button
                onClick={() => {
                  setLoading(true);
                  setActiveSubjectIds(new Set());
                }}
                className="shrink-0 rounded-full border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Show all
              </button>
            )}
            {data.subjects.map((s) => {
              const active = activeSubjectIds.has(s.id);
              return (
                <button
                  key={s.id}
                  onClick={() => toggleSubject(s.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-all ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                      : "bg-white/85 dark:bg-slate-900/85 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="relative">
          {loading ? (
            <div className="flex h-[58svh] sm:h-[64vh] items-center justify-center rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-slate-950 text-slate-400 gap-2 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
              Building graph…
            </div>
          ) : data && data.nodes.length === 0 ? (
            <div className="surface-card flex h-[48svh] flex-col items-center justify-center border-dashed p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                <Network className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                No connected nodes to display yet
              </p>
              <p className="text-xs text-slate-500 mt-1.5 mb-5 max-w-sm">
                {crossOnly
                  ? "Upload pages from two different subjects sharing a concept (like Pala Dynasty) to see gold cross-subject bridges!"
                  : "Upload your first book screenshot or chapter PDF to build your knowledge graph."}
              </p>
              <Link
                href="/upload"
                className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-5 py-2.5 text-xs font-semibold shadow-sm"
              >
                Upload Pages
              </Link>
            </div>
          ) : (
            data && (
              <div className="rounded-3xl overflow-hidden shadow-xl shadow-slate-900/10 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-800">
                <KnowledgeGraphCanvas
                  nodes={data.nodes}
                  links={data.links}
                  selectedNodeId={selectedNode?.id ?? null}
                  onSelectNode={(n) => setSelectedNode(n)}
                />
              </div>
            )
          )}

          {/* Selected Node: Bottom-sheet card on mobile, floating top-right card on desktop */}
          {selectedNode && (
            <div className="absolute bottom-3 inset-x-3 sm:bottom-auto sm:left-auto sm:top-4 sm:right-4 z-20 sm:w-72 rounded-2xl border border-slate-700/90 bg-slate-900/95 backdrop-blur-xl p-4 text-slate-100 shadow-2xl space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
                    {CATEGORY_LABELS[selectedNode.category] ?? selectedNode.category}
                  </div>
                  <div className="font-bold text-sm leading-snug mt-0.5 truncate">
                    {selectedNode.label}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedNode(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
                  aria-label="Close node preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span>{selectedNode.fact_count} facts</span>
                <span>·</span>
                <span>{selectedNode.subject_count} subject(s)</span>
                <span>·</span>
                <span>{selectedNode.degree} links</span>
              </div>
              <Link
                href={`/revise/${selectedNode.id}`}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-2.5 text-xs font-semibold transition-all active:scale-95"
              >
                Open Revision Mode <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
