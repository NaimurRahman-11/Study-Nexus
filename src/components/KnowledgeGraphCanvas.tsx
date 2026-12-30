"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { GraphLink, GraphNode } from "@/lib/types";

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-slate-500">
      Loading interactive graph…
    </div>
  ),
});

interface RenderNode extends GraphNode {
  x?: number;
  y?: number;
}

export function KnowledgeGraphCanvas({
  nodes,
  links,
  selectedNodeId,
  onSelectNode,
}: {
  nodes: GraphNode[];
  links: GraphLink[];
  selectedNodeId: string | null;
  onSelectNode: (node: GraphNode) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 560 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      setSize({
        width: Math.max(300, el.clientWidth),
        height: Math.max(420, el.clientHeight),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const graphData = {
    nodes: nodes.map((n) => ({ ...n })),
    links: links.map((l) => ({ ...l })),
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[62vh] min-h-[440px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden"
    >
      <ForceGraph2D
        width={size.width}
        height={size.height}
        graphData={graphData}
        backgroundColor="#020617"
        cooldownTicks={80}
        linkColor={(link) => {
          const l = link as unknown as GraphLink;
          return l.is_cross_subject ? "rgba(234, 179, 8, 0.85)" : "rgba(148, 163, 184, 0.35)";
        }}
        linkWidth={(link) => {
          const l = link as unknown as GraphLink;
          return l.is_cross_subject ? 2.2 : 1.1;
        }}
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={1}
        nodeCanvasObject={(node, ctx, globalScale) => {
          const n = node as RenderNode;
          const isSelected = n.id === selectedNodeId;
          const radius = Math.max(4, Math.min(13, 4 + n.fact_count * 1.1 + n.degree * 0.6));
          const x = n.x ?? 0;
          const y = n.y ?? 0;

          if (n.subject_count > 1 || isSelected) {
            ctx.beginPath();
            ctx.arc(x, y, radius + 3.5, 0, 2 * Math.PI);
            ctx.fillStyle = isSelected
              ? "rgba(16, 185, 129, 0.35)"
              : "rgba(234, 179, 8, 0.25)";
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, 2 * Math.PI);
          ctx.fillStyle = n.color;
          ctx.fill();
          ctx.lineWidth = isSelected ? 2 : 0.8;
          ctx.strokeStyle = isSelected ? "#ffffff" : "rgba(255,255,255,0.4)";
          ctx.stroke();

          const fontSize = Math.max(10, Math.min(14, 12 / globalScale));
          ctx.font = `${n.subject_count > 1 ? "600" : "400"} ${fontSize}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          const shortLabel = n.label.length > 26 ? `${n.label.slice(0, 24)}…` : n.label;
          ctx.fillStyle = "rgba(241, 245, 249, 0.92)";
          ctx.fillText(shortLabel, x, y + radius + 3);
        }}
        nodePointerAreaPaint={(node, color, ctx) => {
          const n = node as RenderNode;
          const radius = Math.max(8, 6 + n.fact_count * 1.1);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(n.x ?? 0, n.y ?? 0, radius, 0, 2 * Math.PI);
          ctx.fill();
        }}
        onNodeClick={(node) => onSelectNode(node as unknown as GraphNode)}
      />

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-2 rounded-xl bg-slate-900/85 backdrop-blur px-3 py-2 text-[11px] text-slate-300 border border-slate-800">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-yellow-500 ring-2 ring-yellow-500/30" />
          Cross-subject bridge node
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-yellow-500 inline-block" />
          Cross-subject link
        </span>
      </div>
    </div>
  );
}
