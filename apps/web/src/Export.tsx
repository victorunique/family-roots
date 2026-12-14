import { useLocation } from "react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, Failure } from "./api";
import { ErrorBox } from "./Forms";
import type { Session } from "../../../packages/domain";
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Export({
  nodes,
  edges,
  s,
  revision,
}: {
  nodes: { id: string; name: string; x: number; y: number }[];
  edges: { source: string; target: string; label: string }[];
  s: Session;
  revision: string;
}) {
  const { pathname } = useLocation(),
    { t } = useTranslation(),
    svg = useRef<SVGSVGElement>(null),
    [error, fail] = useState<unknown>();
  const w = Math.ceil(Math.max(...nodes.map((n) => n.x)) + 186),
    h = Math.ceil(Math.max(...nodes.map((n) => n.y)) + 100);
  const find = (id: string) => nodes.find((x) => x.id === id)!;
  async function save(kind: string) {
    fail(null);
    try {
      if (!revision) throw new Failure("SNAPSHOT_CHANGED");
      await api("graph?section=people&revision=" + revision, s);
      if (!svg.current) return;
      if (kind === "printGraph") return window.print();
      const blob = new Blob(
        [new XMLSerializer().serializeToString(svg.current)],
        { type: "image/svg+xml" },
      );
      if (kind === "SVG") return download(blob, "FamilyRoots.svg");
      if (w * h > 16000000 || Math.max(w, h) > 8192)
        throw new Failure("tooWide");
      const img = new Image(),
        url = URL.createObjectURL(blob);
      try {
        img.src = url;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0);
        const file = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((x) => (x ? resolve(x) : reject())),
        );
        if (svg.current) download(file, "FamilyRoots.png");
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      fail(e ?? new Failure("UNAVAILABLE"));
    }
  }
  return (
    <details className="export" open={pathname === "/tree/print" || undefined}>
      <summary>{t("exportGraph")}</summary>
      <p>{t("exportWarning", { n: nodes.length })}</p>
      <ErrorBox error={error} />
      <svg
        ref={svg}
        xmlns="http://www.w3.org/2000/svg"
        width={w}
        height={h}
        viewBox={"0 0 " + w + " " + h}
        textAnchor="middle"
        fontFamily="sans-serif"
        fill="#204332"
      >
        <rect width={w} height={h} fill="#fffdf6" />
        {edges.map((e, i) => {
          const a = find(e.source),
            b = find(e.target);
          return (
            <g key={i}>
              <line
                stroke="#35795a"
                strokeWidth="2"
                x1={a.x + 82}
                y1={a.y + 38}
                x2={b.x + 82}
                y2={b.y + 38}
              />
              <text
                x={(a.x + b.x) / 2 + 82}
                y={(a.y + b.y) / 2 + 38}
                stroke="#fffdf6"
                strokeWidth="4"
                paintOrder="stroke"
              >
                {e.label}
              </text>
            </g>
          );
        })}
        {nodes.map((n) => (
          <g key={n.id}>
            <rect
              x={n.x}
              y={n.y}
              width="164"
              height="76"
              rx="14"
              fill="#edf6eb"
              stroke="#35795a"
            />
            <text
              x={n.x + 82}
              y={n.y + 43}
              textLength={n.name.length > 9 ? 140 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {n.name}
            </text>
          </g>
        ))}
      </svg>
      <div className="actions">
        {["SVG", "PNG", "printGraph"].map((k) => (
          <button key={k} onClick={() => save(k)}>
            {k === "printGraph" ? t(k) : k}
          </button>
        ))}
      </div>
    </details>
  );
}
