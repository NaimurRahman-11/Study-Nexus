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
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Network className="h-6 w-6 text-emerald-600" />
              Knowledge Graph
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Click any node to preview and jump into Revision Mode. Gold nodes &amp; lines bridge multiple subjects.
            </p>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              setCrossOnly((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors self-start ${
              crossOnly
                ? "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-200"
                : "bg-white border-slate-300 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Cross-Subject Links Only
          </button>
        </div>

        {/* Subject filter chips */}
        {data && (
          <div className="flex flex-wrap gap-1.5">
            {activeSubjectIds.size > 0 && (
              <button
                onClick={() => setActiveSubjectIds(new Set())}
                className="rounded-full border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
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
            <div className="flex h-[56vh] items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-400 gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              Building graph…
            </div>
          ) : data && data.nodes.length === 0 ? (
            <div className="flex h-[48vh] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
              <Network className="h-10 w-10 text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No connected nodes to display yet
              </p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                {crossOnly
                  ? "Upload pages from two different subjects sharing a concept (like Pala Dynasty) to see gold cross-subject bridges!"
                  : "Upload your first book screenshot or chapter PDF to build your knowledge graph."}
              </p>
              <Link
                href="/upload"
                className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-semibold"
              >
                Upload Pages
              </Link>
            </div>
          ) : (
            data && (
              <KnowledgeGraphCanvas
                nodes={data.nodes}
                links={data.links}
                selectedNodeId={selectedNode?.id ?? null}
                onSelectNode={(n) => setSelectedNode(n)}
              />
            )
          )}

          {/* Selected Node Floating Card */}
          {selectedNode && (
            <div className="absolute top-3 right-3 z-20 w-72 max-w-[calc(100%-1.5rem)] rounded-2xl border border-slate-700 bg-slate-900/95 backdrop-blur p-4 text-slate-100 shadow-2xl space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wide text-slate-400">
                    {CATEGORY_LABELS[selectedNode.category] ?? selectedNode.category}
                  </div>
                  <div className="font-bold text-sm leading-snug">{selectedNode.label}</div>
                </div>
                <button
                  onClick={() => setSelectedNode(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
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
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2 text-xs font-semibold transition-colors"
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
