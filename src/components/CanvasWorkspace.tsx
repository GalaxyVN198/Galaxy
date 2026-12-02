import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Eye,
  ImagePlus,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Upload,
} from "lucide-react";
import type {
  BrushSettings,
  ImageDocument,
  PickedColorInfo,
  PreviewBackground,
  SamplePreset,
  ToolMode,
} from "../types/editor";
import { rgbToHex } from "../utils/imageProcessing";

interface CanvasWorkspaceProps {
  doc: ImageDocument | null;
  tool: ToolMode;
  brushSettings: BrushSettings;
  previewBg: PreviewBackground;
  onPreviewBgChange: (bg: PreviewBackground) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  pan: { x: number; y: number };
  onPanChange: (pan: { x: number; y: number }) => void;
  showOriginal: boolean;
  onToggleOriginal: (show: boolean) => void;
  spacePressed: boolean;
  onWandClick: (x: number, y: number) => void;
  onBrushStart: (x: number, y: number) => void;
  onBrushMove: (x0: number, y0: number, x1: number, y1: number) => void;
  onBrushEnd: () => void;
  onBoxErase: (x0: number, y0: number, x1: number, y1: number) => void;
  onLassoErase: (points: Array<{ x: number; y: number }>) => void;
  onUploadFile: (file: File) => void;
  samples: SamplePreset[];
  onSelectSample: (sample: SamplePreset) => void;
  isProcessingAi: boolean;
}

const BG_OPTIONS: Array<{ id: PreviewBackground; label: string; swatchClass: string }> = [
  { id: "checker", label: "Caro", swatchClass: "bg-checkerboard" },
  { id: "dark", label: "Tối", swatchClass: "bg-[#0B0E14]" },
  { id: "light", label: "Sáng", swatchClass: "bg-[#F8FAFC]" },
  { id: "chroma-green", label: "Xanh lá", swatchClass: "bg-[#00B140]" },
  { id: "chroma-blue", label: "Xanh dương", swatchClass: "bg-[#0047BB]" },
  { id: "alpha-mask", label: "Kênh Alpha", swatchClass: "bg-gradient-to-br from-white to-black" },
];

export const CanvasWorkspace: React.FC<CanvasWorkspaceProps> = ({
  doc,
  tool,
  brushSettings,
  previewBg,
  onPreviewBgChange,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  showOriginal,
  onToggleOriginal,
  spacePressed,
  onWandClick,
  onBrushStart,
  onBrushMove,
  onBrushEnd,
  onBoxErase,
  onLassoErase,
  onUploadFile,
  samples,
  onSelectSample,
  isProcessingAi,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ghostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragOver, setIsDragOver] = useState(false);
  const [cursorImgPos, setCursorImgPos] = useState<{ x: number; y: number } | null>(null);
  const [cursorScreenPos, setCursorScreenPos] = useState<{ x: number; y: number } | null>(null);
  const [hoverColor, setHoverColor] = useState<PickedColorInfo | null>(null);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const [boxDrag, setBoxDrag] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Array<{ x: number; y: number }>>([]);

  const interactionRef = useRef<{
    mode: "none" | "pan" | "brush" | "box" | "lasso";
    lastClientX: number;
    lastClientY: number;
    lastImgX: number;
    lastImgY: number;
  }>({
    mode: "none",
    lastClientX: 0,
    lastClientY: 0,
    lastImgX: 0,
    lastImgY: 0,
  });

  useEffect(() => {
    if (!doc) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== doc.width || canvas.height !== doc.height) {
      canvas.width = doc.width;
      canvas.height = doc.height;
    }
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, doc.width, doc.height);

    if (showOriginal) {
      const img = new ImageData(new Uint8ClampedArray(doc.originalData), doc.width, doc.height);
      ctx.putImageData(img, 0, 0);
      return;
    }

    if (previewBg === "alpha-mask") {
      const maskBytes = new Uint8ClampedArray(doc.workingData.length);
      for (let i = 0; i < doc.workingData.length; i += 4) {
        const a = doc.workingData[i + 3];
        maskBytes[i] = a;
        maskBytes[i + 1] = a;
        maskBytes[i + 2] = a;
        maskBytes[i + 3] = 255;
      }
      ctx.putImageData(new ImageData(maskBytes, doc.width, doc.height), 0, 0);
      return;
    }

    if (tool === "restore" && brushSettings.xrayRestore) {
      let ghost = ghostCanvasRef.current;
      if (!ghost) {
        ghost = document.createElement("canvas");
        ghostCanvasRef.current = ghost;
      }
      if (ghost.width !== doc.width || ghost.height !== doc.height) {
        ghost.width = doc.width;
        ghost.height = doc.height;
      }
      const gCtx = ghost.getContext("2d", { alpha: true });
      if (gCtx) {
        gCtx.putImageData(
          new ImageData(new Uint8ClampedArray(doc.originalData), doc.width, doc.height),
          0,
          0
        );
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(ghost, 0, 0);
        ctx.restore();

        const fgCanvas = document.createElement("canvas");
        fgCanvas.width = doc.width;
        fgCanvas.height = doc.height;
        const fgCtx = fgCanvas.getContext("2d", { alpha: true });
        if (fgCtx) {
          fgCtx.putImageData(
            new ImageData(new Uint8ClampedArray(doc.workingData), doc.width, doc.height),
            0,
            0
          );
          ctx.drawImage(fgCanvas, 0, 0);
          return;
        }
      }
    }

    const img = new ImageData(new Uint8ClampedArray(doc.workingData), doc.width, doc.height);
    ctx.putImageData(img, 0, 0);
  }, [doc, showOriginal, previewBg, tool, brushSettings.xrayRestore]);

  const fitToViewport = useCallback(() => {
    if (!doc || !viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    const padX = 72;
    const padY = 96;
    const availW = Math.max(200, rect.width - padX);
    const availH = Math.max(200, rect.height - padY);
    const nextZoom = Math.min(availW / doc.width, availH / doc.height, 1.5);
    onZoomChange(Math.max(0.1, Math.round(nextZoom * 100) / 100));
    onPanChange({ x: 0, y: 0 });
  }, [doc, onPanChange, onZoomChange]);

  const clientToImageCoords = useCallback(
    (clientX: number, clientY: number, clampToBounds = false): { x: number; y: number } | null => {
      if (!doc || !canvasRef.current) return null;
      const rect = canvasRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      let rx = Math.floor(((clientX - rect.left) / rect.width) * doc.width);
      let ry = Math.floor(((clientY - rect.top) / rect.height) * doc.height);
      if (clampToBounds) {
        rx = Math.max(0, Math.min(doc.width - 1, rx));
        ry = Math.max(0, Math.min(doc.height - 1, ry));
      }
      return { x: rx, y: ry };
    },
    [doc]
  );

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!doc || !viewportRef.current) return;
    e.preventDefault();
    const rect = viewportRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(0.1, Math.min(16, zoom * factor));
    const ratio = nextZoom / zoom;

    onPanChange({
      x: cx - (cx - pan.x) * ratio,
      y: cy - (cy - pan.y) * ratio,
    });
    onZoomChange(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc || isProcessingAi) return;

    const isPanAction = tool === "pan" || spacePressed || e.button === 1;
    if (isPanAction) {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: "pan",
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        lastImgX: 0,
        lastImgY: 0,
      };
      return;
    }

    if (e.button !== 0) return;

    if (tool === "box-erase") {
      const clamped = clientToImageCoords(e.clientX, e.clientY, true);
      if (!clamped) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: "box",
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        lastImgX: clamped.x,
        lastImgY: clamped.y,
      };
      setBoxDrag({ x0: clamped.x, y0: clamped.y, x1: clamped.x, y1: clamped.y });
      return;
    }

    if (tool === "lasso-erase") {
      const clamped = clientToImageCoords(e.clientX, e.clientY, true);
      if (!clamped) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: "lasso",
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        lastImgX: clamped.x,
        lastImgY: clamped.y,
      };
      setLassoPoints([clamped]);
      return;
    }

    const coords = clientToImageCoords(e.clientX, e.clientY, false);
    if (!coords) return;
    if (coords.x < 0 || coords.x >= doc.width || coords.y < 0 || coords.y >= doc.height) return;

    if (tool === "wand") {
      onWandClick(coords.x, coords.y);
      return;
    }

    if (tool === "erase" || tool === "restore") {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: "brush",
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        lastImgX: coords.x,
        lastImgY: coords.y,
      };
      onBrushStart(coords.x, coords.y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!doc || !viewportRef.current) return;
    const vpRect = viewportRef.current.getBoundingClientRect();
    setCursorScreenPos({
      x: e.clientX - vpRect.left,
      y: e.clientY - vpRect.top,
    });

    const coords = clientToImageCoords(e.clientX, e.clientY, false);
    setCursorImgPos(coords);

    if (coords && coords.x >= 0 && coords.x < doc.width && coords.y >= 0 && coords.y < doc.height) {
      const p = (coords.y * doc.width + coords.x) * 4;
      const r = doc.originalData[p];
      const g = doc.originalData[p + 1];
      const b = doc.originalData[p + 2];
      setHoverColor({ r, g, b, hex: rgbToHex(r, g, b), x: coords.x, y: coords.y });
    } else {
      setHoverColor(null);
    }

    const active = interactionRef.current;
    if (active.mode === "pan") {
      const dx = e.clientX - active.lastClientX;
      const dy = e.clientY - active.lastClientY;
      active.lastClientX = e.clientX;
      active.lastClientY = e.clientY;
      onPanChange({ x: pan.x + dx, y: pan.y + dy });
      return;
    }

    if (active.mode === "box") {
      const clamped = clientToImageCoords(e.clientX, e.clientY, true);
      if (clamped) {
        setBoxDrag((prev) => (prev ? { ...prev, x1: clamped.x, y1: clamped.y } : null));
      }
      return;
    }

    if (active.mode === "lasso") {
      const clamped = clientToImageCoords(e.clientX, e.clientY, true);
      if (clamped) {
        const dx = clamped.x - active.lastImgX;
        const dy = clamped.y - active.lastImgY;
        if (dx * dx + dy * dy >= 4) {
          active.lastImgX = clamped.x;
          active.lastImgY = clamped.y;
          setLassoPoints((prev) => [...prev, clamped]);
        }
      }
      return;
    }

    if (active.mode === "brush" && coords) {
      onBrushMove(active.lastImgX, active.lastImgY, coords.x, coords.y);
      active.lastImgX = coords.x;
      active.lastImgY = coords.y;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const mode = interactionRef.current.mode;
    if (mode === "brush") {
      onBrushEnd();
    } else if (mode === "box" && boxDrag) {
      onBoxErase(boxDrag.x0, boxDrag.y0, boxDrag.x1, boxDrag.y1);
      setBoxDrag(null);
    } else if (mode === "lasso") {
      if (lassoPoints.length >= 3) {
        onLassoErase(lassoPoints);
      }
      setLassoPoints([]);
    }

    interactionRef.current.mode = "none";
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && /^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      onUploadFile(file);
    }
  };

  const getBgClassAndStyle = (): { className: string; style?: React.CSSProperties } => {
    switch (previewBg) {
      case "checker":
        return { className: "bg-checkerboard" };
      case "dark":
        return { className: "", style: { backgroundColor: "#0B0E14" } };
      case "light":
        return { className: "", style: { backgroundColor: "#F8FAFC" } };
      case "chroma-green":
        return { className: "", style: { backgroundColor: "#00B140" } };
      case "chroma-blue":
        return { className: "", style: { backgroundColor: "#0047BB" } };
      case "alpha-mask":
        return { className: "", style: { backgroundColor: "#000000" } };
    }
  };

  const cursorStyle =
    tool === "pan" || spacePressed
      ? "grab"
      : tool === "wand" || tool === "box-erase" || tool === "lasso-erase"
      ? "crosshair"
      : tool === "erase" || tool === "restore"
      ? "none"
      : "default";

  const brushScreenDiameter = Math.max(4, brushSettings.size * zoom);

  if (!doc) {
    return (
      <div
        className={`relative flex-1 flex flex-col items-center justify-center p-8 bg-[#0D1117] transition-colors ${
          isDragOver ? "bg-[#111926]" : ""
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
          }}
        />

        <div
          className={`w-full max-w-3xl border rounded-xl p-8 transition-colors ${
            isDragOver ? "border-sky-400 bg-sky-500/5" : "border-[#232A36] bg-[#12161F]"
          }`}
        >
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-lg bg-[#1A212E] border border-[#2A3343] flex items-center justify-center mb-5 text-sky-400">
              <Upload className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F0F6FC] text-balance">
              Tách nền nhân vật 2D chuẩn kênh Alpha cho Animation
            </h1>
            <p className="mt-2.5 text-sm text-[#8B949E] max-w-xl leading-relaxed">
              Tải lên ảnh nhân vật (PNG, JPG, WebP) hoặc dán từ clipboard (Ctrl+V). Hỗ trợ tách
              màu tự động, tách chủ thể AI, xóa khung viền, xóa đường kẻ chia ô và xóa/khôi phục
              thủ công.
            </p>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#091017] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                Chọn ảnh nhân vật
              </button>
              <span className="text-xs text-[#6E7681]">hoặc kéo thả file vào khung này</span>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#232A36]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-medium text-[#C9D1D9]">
                Hoặc thử nhanh với 3 nhân vật 2D mẫu
              </h2>
              <span className="text-xs text-[#6E7681]">
                Nền xanh · Nền trắng · Nền cảnh phức tạp
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {samples.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSample(s)}
                  className="group text-left rounded-lg border border-[#232A36] bg-[#0D1117] hover:border-sky-500/60 overflow-hidden transition-colors cursor-pointer"
                >
                  <div className="aspect-square w-full bg-[#161B22] overflow-hidden relative">
                    {!failedThumbs[s.id] ? (
                      <img
                        src={s.src}
                        alt={s.title}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedThumbs((prev) => ({ ...prev, [s.id]: true }))}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#6E7681] gap-2">
                        <Layers className="w-6 h-6" />
                        <span className="text-xs">{s.recommendedMode}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="text-sm font-medium text-[#E6EDF3] truncate">{s.title}</div>
                    <div className="text-xs text-[#8B949E] mt-0.5 truncate">{s.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const bgProps = getBgClassAndStyle();

  return (
    <div
      ref={viewportRef}
      className={`relative flex-1 overflow-hidden bg-[#0A0D12] select-none ${
        isDragOver ? "ring-2 ring-inset ring-sky-400" : ""
      }`}
      style={{ cursor: cursorStyle }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        setCursorScreenPos(null);
        setHoverColor(null);
        if (interactionRef.current.mode === "brush") {
          onBrushEnd();
          interactionRef.current.mode = "none";
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Centered & Transformed Artboard (outer outline sits strictly outside canvas pixels) */}
      <div
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px)`,
        }}
      >
        <div
          className={`relative shadow-2xl ${bgProps.className}`}
          style={{
            ...bgProps.style,
            width: doc.width * zoom,
            height: doc.height * zoom,
            outline: "1px dashed rgba(148, 163, 184, 0.22)",
            outlineOffset: "3px",
          }}
        >
          <canvas
            ref={canvasRef}
            className="block w-full h-full"
            style={{
              imageRendering: zoom >= 2 ? "pixelated" : "auto",
            }}
          />

          {/* Box Erase Marquee Overlay */}
          {boxDrag && (
            <div
              className="absolute border border-rose-400 bg-rose-500/20 pointer-events-none"
              style={{
                left: Math.min(boxDrag.x0, boxDrag.x1) * zoom,
                top: Math.min(boxDrag.y0, boxDrag.y1) * zoom,
                width: (Math.abs(boxDrag.x1 - boxDrag.x0) + 1) * zoom,
                height: (Math.abs(boxDrag.y1 - boxDrag.y0) + 1) * zoom,
              }}
            />
          )}

          {/* Freehand Lasso Erase SVG Overlay */}
          {lassoPoints.length > 1 && (
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
              viewBox={`0 0 ${doc.width} ${doc.height}`}
              preserveAspectRatio="none"
            >
              <polygon
                points={lassoPoints.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="rgba(244, 63, 94, 0.22)"
                stroke="#FB7185"
                strokeWidth={Math.max(1, 1.5 / zoom)}
                strokeDasharray={`${Math.max(2, 4 / zoom)} ${Math.max(2, 3 / zoom)}`}
              />
            </svg>
          )}
        </div>
      </div>

      {/* Custom Brush Ring Cursor */}
      {cursorScreenPos && (tool === "erase" || tool === "restore") && !spacePressed && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: cursorScreenPos.x,
            top: cursorScreenPos.y,
            width: brushScreenDiameter,
            height: brushScreenDiameter,
            border:
              tool === "restore"
                ? "1.5px solid rgba(16, 185, 129, 0.95)"
                : "1.5px solid rgba(248, 250, 252, 0.95)",
            boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.65)",
          }}
        />
      )}

      {/* Top-Left Live Pixel / Color Inspection Readout */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-3 px-3 py-1.5 rounded-md bg-[#12161F]/90 border border-[#232A36] text-xs text-[#C9D1D9] backdrop-blur-sm">
        <span className="font-mono text-[#E6EDF3]">
          {doc.width} × {doc.height} px
        </span>
        {hoverColor && cursorImgPos && (
          <>
            <span className="text-[#484F58]">·</span>
            <span className="font-mono text-[#8B949E]">
              {hoverColor.x}, {hoverColor.y}
            </span>
            <span className="text-[#484F58]">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span
                className="inline-block w-3 h-3 rounded-sm border border-white/25"
                style={{ backgroundColor: hoverColor.hex }}
              />
              {hoverColor.hex}
            </span>
          </>
        )}
      </div>

      {/* AI Processing Overlay */}
      {isProcessingAi && (
        <div className="absolute inset-0 bg-[#0D1117]/70 backdrop-blur-[2px] flex items-center justify-center z-20">
          <div className="px-6 py-4 rounded-lg bg-[#161B24] border border-[#2A3343] flex items-center gap-3 shadow-xl">
            <div className="w-4 h-4 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
            <span className="text-sm font-medium text-[#E6EDF3]">
              Đang phân tích chủ thể 2D và tách nền thông minh...
            </span>
          </div>
        </div>
      )}

      {/* Bottom Floating Canvas Controls */}
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#161B24]/95 border border-[#232A36] shadow-xl backdrop-blur-md max-w-[96%] overflow-x-auto"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1 pr-2 border-r border-[#232A36]">
          {BG_OPTIONS.map((opt) => {
            const active = previewBg === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPreviewBgChange(opt.id)}
                title={`Nền kiểm tra: ${opt.label}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#242C3A] text-[#F0F6FC] ring-1 ring-sky-400/50"
                    : "text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1E2430]"
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-[2px] border border-white/20 shrink-0 ${opt.swatchClass}`}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onPointerDown={() => onToggleOriginal(true)}
          onPointerUp={() => onToggleOriginal(false)}
          onPointerLeave={() => {
            if (showOriginal) onToggleOriginal(false);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showOriginal
              ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50"
              : "text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1E2430]"
          }`}
          title="Nhấn giữ để so sánh với ảnh gốc"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Giữ xem gốc</span>
        </button>

        <div className="flex items-center gap-1 pl-2 border-l border-[#232A36]">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0.1, Math.round((zoom / 1.25) * 100) / 100))}
            className="p-1 rounded text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1E2430] cursor-pointer"
            title="Thu nhỏ"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-12 text-center font-mono text-xs text-[#E6EDF3] tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(16, Math.round(zoom * 1.25 * 100) / 100))}
            className="p-1 rounded text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1E2430] cursor-pointer"
            title="Phóng to"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToViewport}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1E2430] whitespace-nowrap shrink-0 cursor-pointer"
            title="Vừa khung nhìn"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Vừa khung</span>
          </button>
        </div>
      </div>
    </div>
  );
};
