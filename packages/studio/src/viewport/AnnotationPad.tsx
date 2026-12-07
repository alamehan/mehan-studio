import { Button, TextField } from "@mehan-studio/ui";
import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function AnnotationPad() {
  const annotationMode = useStudioStore((s) => s.annotationMode);
  const locale = useStudioStore((s) => s.locale);
  const saveAnnotationNote = useStudioStore((s) => s.saveAnnotationNote);
  const setAnnotationMode = useStudioStore((s) => s.setAnnotationMode);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [startPt, setStartPt] = useState<[number, number] | null>(null);
  const [endPt, setEndPt] = useState<[number, number] | null>(null);
  const [note, setNote] = useState("");

  if (!annotationMode) return null;
  const t = STUDIO_COPY[locale].stage;

  const toNorm = (e: ReactPointerEvent<HTMLDivElement>): [number, number] => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return [0.5, 0.5];
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return [Number(nx.toFixed(4)), Number(ny.toFixed(4))];
  };

  const box =
    startPt && endPt
      ? {
          x: Math.min(startPt[0], endPt[0]),
          y: Math.min(startPt[1], endPt[1]),
          width: Math.max(0.04, Math.abs(endPt[0] - startPt[0])),
          height: Math.max(0.04, Math.abs(endPt[1] - startPt[1])),
        }
      : { x: 0.22, y: 0.22, width: 0.56, height: 0.34 };

  const handleSave = async () => {
    if (!note.trim()) return;
    await saveAnnotationNote({
      kind: "box",
      boundsNormalized: {
        x: Number(box.x.toFixed(4)),
        y: Number(box.y.toFixed(4)),
        width: Number(Math.min(1 - box.x, box.width).toFixed(4)),
        height: Number(Math.min(1 - box.y, box.height).toFixed(4)),
      },
      points: startPt && endPt ? [startPt, endPt] : [],
      note,
    });
    setNote("");
    setStartPt(null);
    setEndPt(null);
  };

  return (
    <div
      ref={surfaceRef}
      data-testid="annotation-pad-overlay"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-ann-form]")) return;
        const pt = toNorm(e);
        setStartPt(pt);
        setEndPt(pt);
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        setEndPt(toNorm(e));
      }}
      onPointerUp={() => setDragging(false)}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 15,
        cursor: "crosshair",
        background: "rgba(15, 23, 42, 0.22)",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: `${box.x * 100}%`,
          top: `${box.y * 100}%`,
          width: `${Math.min(1 - box.x, box.width) * 100}%`,
          height: `${Math.min(1 - box.y, box.height) * 100}%`,
          borderRadius: 10,
          boxShadow: "0 0 0 2px var(--mds-primary-line)",
          background: "color-mix(in srgb, var(--tw-blue-500) 18%, transparent)",
          pointerEvents: "none",
        }}
      />
      <div
        data-ann-form="true"
        className="ms-panel"
        style={{
          position: "absolute",
          left: 10,
          right: 10,
          bottom: 10,
          padding: 10,
          gap: 8,
          cursor: "default",
          boxShadow: "var(--mds-shadow-float)",
        }}
      >
        <TextField
          compact
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.annotationNotePlaceholder}
          testId="annotation-note-input"
        />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAnnotationMode(false)}
            data-testid="annotation-cancel-btn"
          >
            {t.cancelAnnotation}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!note.trim()}
            data-testid="annotation-save-btn"
          >
            {t.saveAnnotation}
          </Button>
        </div>
      </div>
    </div>
  );
}
