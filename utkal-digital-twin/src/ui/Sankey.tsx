/** Minimal Sankey diagram (SVG). Nodes are placed in columns; band width is proportional to value. */
export interface SNode { id: string; label: string; col: number; color: string }
export interface SLink { from: string; to: string; value: number; color?: string }

export function Sankey({ nodes, links, width = 340, height = 230, unit }: { nodes: SNode[]; links: SLink[]; width?: number; height?: number; unit: string }) {
  const cols = Math.max(...nodes.map((n) => n.col)) + 1;
  const val = (id: string) => Math.max(
    links.filter((l) => l.from === id).reduce((a, l) => a + Math.max(0, l.value), 0),
    links.filter((l) => l.to === id).reduce((a, l) => a + Math.max(0, l.value), 0),
  );
  const colTotals = Array.from({ length: cols }, (_, c) => nodes.filter((n) => n.col === c).reduce((a, n) => a + val(n.id), 0));
  const gap = 10;
  const maxN = Math.max(...Array.from({ length: cols }, (_, c) => nodes.filter((n) => n.col === c).length));
  const k = (height - 20 - gap * (maxN - 1)) / Math.max(...colTotals, 1e-9);
  const nodeW = 10;
  const xOf = (c: number) => 4 + (c * (width - nodeW - 8)) / Math.max(cols - 1, 1);
  const pos: Record<string, { x: number; y: number; h: number; outY: number; inY: number }> = {};
  for (let c = 0; c < cols; c++) {
    let y = 10;
    for (const n of nodes.filter((nn) => nn.col === c)) {
      const h = Math.max(2, val(n.id) * k);
      pos[n.id] = { x: xOf(c), y, h, outY: y, inY: y };
      y += h + gap;
    }
  }
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      {links.filter((l) => l.value > 0 && pos[l.from] && pos[l.to]).map((l, i) => {
        const a = pos[l.from], b = pos[l.to];
        const w = l.value * k;
        const x0 = a.x + nodeW, x1 = b.x;
        const y0 = a.outY + w / 2, y1 = b.inY + w / 2;
        a.outY += w; b.inY += w;
        const xm = (x0 + x1) / 2;
        const color = l.color ?? nodes.find((n) => n.id === l.from)?.color ?? '#64748b';
        return (
          <path key={i} d={`M${x0},${y0} C${xm},${y0} ${xm},${y1} ${x1},${y1}`} stroke={color} strokeOpacity={0.45} strokeWidth={Math.max(1, w)} fill="none">
            <title>{`${l.from} -> ${l.to}: ${l.value.toFixed(0)} ${unit}`}</title>
          </path>
        );
      })}
      {nodes.map((n) => {
        const p = pos[n.id];
        if (!p) return null;
        const right = n.col === cols - 1;
        return (
          <g key={n.id}>
            <rect x={p.x} y={p.y} width={nodeW} height={p.h} fill={n.color} rx={1} />
            <text x={right ? p.x - 3 : p.x + nodeW + 3} y={p.y + p.h / 2} dy="0.35em" textAnchor={right ? 'end' : 'start'} fontSize={9} fill="#e2e8f0">
              {n.label} {val(n.id).toFixed(0)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
