import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Eraser,
  Hand,
  Image as ImageIcon,
  Lasso,
  Paintbrush,
  Redo2,
  RotateCcw,
  SquareDashed,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";
import { CanvasWorkspace } from "./components/CanvasWorkspace";
import { InspectorPanel } from "./components/InspectorPanel";
import { SAMPLE_PRESETS } from "./constants/samples";
import type {
  AiSegmentAnalysis,
  BrushSettings,
  GridAndBorderSettings,
  ImageDocument,
  PickedColorInfo,
  PreviewBackground,
  SamplePreset,
  ToolMode,
  WandSettings,
} from "./types/editor";
import {
  applyAiSubjectCutout,
  applyBrushStroke,
  computeEdgeMap,
  computeOpaqueCoverage,
  defringeAlphaEdge,
  eraseLassoPolygon,
  eraseRectRegion,
  erodeAlphaEdge,
  exportTransparentPng,
  magicWandRemove,
  removeGridLines,
  removeOuterBorderFrame,
  rgbToHex,
} from "./utils/imageProcessing";

const MAX_HISTORY = 30;
const MAX_WORKING_SIDE = 3200;

export default function App() {
  const [doc, setDoc] = useState<ImageDocument | null>(null);
  const [history, setHistory] = useState<Uint8ClampedArray[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const [tool, setTool] = useState<ToolMode>("wand");
  const [previewBg, setPreviewBg] = useState<PreviewBackground>("checker");
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showOriginal, setShowOriginal] = useState<boolean>(false);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);

  const [wandSettings, setWandSettings] = useState<WandSettings>({
    tolerance: 34,
    scope: "contiguous",
    feather: 0,
    smartOutlineLock: true,
    defringeOnCut: true,
  });

  // Default smartEdge = false so manual brush erasing works 100% freely everywhere by default
  const [brushSettings, setBrushSettings] = useState<BrushSettings>({
    size: 28,
    hardness: 95,
    smartEdge: false,
    xrayRestore: true,
  });

  const [gridBorderSettings, setGridBorderSettings] = useState<GridAndBorderSettings>({
    borderThickness: 4,
    forceOuterBorder: true,
    gridSensitivity: 65,
    maxGridLineWidth: 6,
  });

  const [lastPickedColor, setLastPickedColor] = useState<PickedColorInfo | null>(null);
  const [isProcessingAi, setIsProcessingAi] = useState<boolean>(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [trimOnExport, setTrimOnExport] = useState<boolean>(false);
  const [showSampleMenu, setShowSampleMenu] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sampleMenuRef = useRef<HTMLDivElement | null>(null);
  const brushWorkingRef = useRef<Uint8ClampedArray | null>(null);
  const brushAnchorColorRef = useRef<[number, number, number] | null>(null);
  const brushDirtyRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (sampleMenuRef.current && !sampleMenuRef.current.contains(e.target as Node)) {
        setShowSampleMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const commitWorkingData = useCallback(
    (nextData: Uint8ClampedArray) => {
      setDoc((prev) => {
        if (!prev) return prev;
        return { ...prev, workingData: nextData };
      });
      setHistory((prevHist) => {
        const sliced = prevHist.slice(0, historyIndex + 1);
        const updated = [...sliced, new Uint8ClampedArray(nextData)];
        if (updated.length > MAX_HISTORY) {
          updated.shift();
        }
        setHistoryIndex(updated.length - 1);
        return updated;
      });
    },
    [historyIndex]
  );

  const loadImageElement = useCallback((img: HTMLImageElement, fileName: string) => {
    const scale = Math.min(1, MAX_WORKING_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const originalData = new Uint8ClampedArray(imageData.data);
    const workingData = new Uint8ClampedArray(imageData.data);
    const edgeMap = computeEdgeMap(originalData, width, height);

    setDoc({
      name: fileName,
      width,
      height,
      originalData,
      workingData,
      edgeMap,
    });
    setHistory([new Uint8ClampedArray(workingData)]);
    setHistoryIndex(0);
    setLastPickedColor(null);
    setAiMessage(null);
    setAiError(null);
    setShowOriginal(false);
    setPan({ x: 0, y: 0 });

    const fitEst = Math.min(720 / width, 640 / height, 1);
    setZoom(Math.max(0.15, Math.round(fitEst * 100) / 100));
  }, []);

  const handleUploadFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          loadImageElement(img, file.name);
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    },
    [loadImageElement]
  );

  const handleSelectSample = useCallback(
    (sample: SamplePreset) => {
      setShowSampleMenu(false);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        loadImageElement(img, `${sample.id}.png`);
      };
      img.onerror = () => {
        showToast("Không tải được ảnh mẫu. Vui lòng thử tải ảnh từ máy.");
      };
      img.src = sample.src;
    },
    [loadImageElement, showToast]
  );

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex >= 0 && historyIndex < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const targetIdx = historyIndex - 1;
    const snapshot = history[targetIdx];
    setHistoryIndex(targetIdx);
    setDoc((prev) => (prev ? { ...prev, workingData: new Uint8ClampedArray(snapshot) } : prev));
  }, [canUndo, history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const targetIdx = historyIndex + 1;
    const snapshot = history[targetIdx];
    setHistoryIndex(targetIdx);
    setDoc((prev) => (prev ? { ...prev, workingData: new Uint8ClampedArray(snapshot) } : prev));
  }, [canRedo, history, historyIndex]);

  const handleReset = useCallback(() => {
    if (!doc) return;
    const restored = new Uint8ClampedArray(doc.originalData);
    commitWorkingData(restored);
    setAiMessage(null);
    setAiError(null);
    showToast("Đã khôi phục toàn bộ ảnh gốc ban đầu.");
  }, [commitWorkingData, doc, showToast]);

  const runWandAt = useCallback(
    (x: number, y: number) => {
      if (!doc) return;
      const p = (y * doc.width + x) * 4;
      const r = doc.originalData[p];
      const g = doc.originalData[p + 1];
      const b = doc.originalData[p + 2];
      setLastPickedColor({ r, g, b, hex: rgbToHex(r, g, b), x, y });

      const next = magicWandRemove(
        doc.workingData,
        doc.originalData,
        doc.edgeMap,
        doc.width,
        doc.height,
        x,
        y,
        wandSettings
      );
      commitWorkingData(next);
    },
    [commitWorkingData, doc, wandSettings]
  );

  const handleBrushStart = useCallback(
    (x: number, y: number) => {
      if (!doc || (tool !== "erase" && tool !== "restore")) return;
      const p = (y * doc.width + x) * 4;
      brushAnchorColorRef.current = [
        doc.originalData[p],
        doc.originalData[p + 1],
        doc.originalData[p + 2],
      ];
      brushDirtyRef.current = true;
      const next = applyBrushStroke(
        doc.workingData,
        doc.originalData,
        doc.edgeMap,
        doc.width,
        doc.height,
        x,
        y,
        x,
        y,
        tool,
        brushSettings,
        brushAnchorColorRef.current
      );
      brushWorkingRef.current = next;
      setDoc((prev) => (prev ? { ...prev, workingData: next } : prev));
    },
    [brushSettings, doc, tool]
  );

  const handleBrushMove = useCallback(
    (x0: number, y0: number, x1: number, y1: number) => {
      if (!doc || (tool !== "erase" && tool !== "restore")) return;
      const base = brushWorkingRef.current ?? doc.workingData;
      const next = applyBrushStroke(
        base,
        doc.originalData,
        doc.edgeMap,
        doc.width,
        doc.height,
        x0,
        y0,
        x1,
        y1,
        tool,
        brushSettings,
        brushAnchorColorRef.current
      );
      brushWorkingRef.current = next;
      brushDirtyRef.current = true;
      setDoc((prev) => (prev ? { ...prev, workingData: next } : prev));
    },
    [brushSettings, doc, tool]
  );

  const handleBrushEnd = useCallback(() => {
    if (brushDirtyRef.current && brushWorkingRef.current) {
      commitWorkingData(brushWorkingRef.current);
    }
    brushWorkingRef.current = null;
    brushAnchorColorRef.current = null;
    brushDirtyRef.current = false;
  }, [commitWorkingData]);

  const handleBoxErase = useCallback(
    (x0: number, y0: number, x1: number, y1: number) => {
      if (!doc) return;
      const next = eraseRectRegion(doc.workingData, doc.width, doc.height, x0, y0, x1, y1);
      commitWorkingData(next);
    },
    [commitWorkingData, doc]
  );

  const handleLassoErase = useCallback(
    (points: Array<{ x: number; y: number }>) => {
      if (!doc) return;
      const next = eraseLassoPolygon(doc.workingData, doc.width, doc.height, points);
      commitWorkingData(next);
    },
    [commitWorkingData, doc]
  );

  const handleRemoveOuterBorder = useCallback(() => {
    if (!doc) return;
    const { nextData, removedCount } = removeOuterBorderFrame(
      doc.workingData,
      doc.originalData,
      doc.width,
      doc.height,
      gridBorderSettings.borderThickness,
      gridBorderSettings.forceOuterBorder
    );
    commitWorkingData(nextData);
    showToast(
      removedCount > 0
        ? `Đã xóa sạch viền khung ngoài (${removedCount.toLocaleString()} px).`
        : "Không phát hiện viền khung ngoài còn sót."
    );
  }, [commitWorkingData, doc, gridBorderSettings, showToast]);

  const handleRemoveGridLines = useCallback(() => {
    if (!doc) return;
    const { nextData, removedCount } = removeGridLines(
      doc.workingData,
      doc.originalData,
      doc.width,
      doc.height,
      {
        sensitivity: gridBorderSettings.gridSensitivity,
        maxLineWidth: gridBorderSettings.maxGridLineWidth,
        removeOuterFrame: true,
        borderThickness: gridBorderSettings.borderThickness,
      }
    );
    commitWorkingData(nextData);
    showToast(
      removedCount > 0
        ? `Đã xóa sạch đường kẻ chia ô & viền ngoài (${removedCount.toLocaleString()} px).`
        : "Không tìm thấy đường kẻ chia ô rõ ràng. Thử tăng độ nhạy hoặc dùng Khung xóa/Cọ tẩy."
    );
  }, [commitWorkingData, doc, gridBorderSettings, showToast]);

  const handleRunAiCutout = useCallback(async () => {
    if (!doc || isProcessingAi) return;
    setIsProcessingAi(true);
    setAiError(null);
    setAiMessage(null);

    try {
      const maxSend = 1024;
      const scale = Math.min(1, maxSend / Math.max(doc.width, doc.height));
      const sw = Math.max(1, Math.round(doc.width * scale));
      const sh = Math.max(1, Math.round(doc.height * scale));

      const srcCanvas = document.createElement("canvas");
      srcCanvas.width = doc.width;
      srcCanvas.height = doc.height;
      const srcCtx = srcCanvas.getContext("2d");
      if (!srcCtx) throw new Error("Canvas unavailable");
      srcCtx.putImageData(
        new ImageData(new Uint8ClampedArray(doc.originalData), doc.width, doc.height),
        0,
        0
      );

      const sendCanvas = document.createElement("canvas");
      sendCanvas.width = sw;
      sendCanvas.height = sh;
      const sendCtx = sendCanvas.getContext("2d");
      if (!sendCtx) throw new Error("Canvas unavailable");
      sendCtx.drawImage(srcCanvas, 0, 0, sw, sh);

      const dataUrl = sendCanvas.toDataURL("image/jpeg", 0.9);
      const base64 = dataUrl.split(",")[1];

      const res = await fetch("/api/ai-segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: "image/jpeg",
        }),
      });

      const payload = (await res.json()) as {
        analysis?: AiSegmentAnalysis;
        error?: string;
      };

      if (!res.ok || !payload.analysis) {
        throw new Error(payload.error || "Không thể phân tích chủ thể bằng AI.");
      }

      const nextData = applyAiSubjectCutout(
        doc.originalData,
        doc.edgeMap,
        doc.width,
        doc.height,
        payload.analysis
      );
      commitWorkingData(nextData);
      setAiMessage(
        payload.analysis.summary ||
          "Đã tách chủ thể tự động. Bạn có thể tinh chỉnh thêm bằng Tẩy/Khôi phục."
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Lỗi tách nền AI.");
    } finally {
      setIsProcessingAi(false);
    }
  }, [commitWorkingData, doc, isProcessingAi]);

  const handleDefringe = useCallback(() => {
    if (!doc) return;
    const next = defringeAlphaEdge(doc.workingData, doc.width, doc.height);
    commitWorkingData(next);
    showToast("Đã khử ám viền màu (Defringe).");
  }, [commitWorkingData, doc, showToast]);

  const handleErode = useCallback(() => {
    if (!doc) return;
    const next = erodeAlphaEdge(doc.workingData, doc.width, doc.height);
    commitWorkingData(next);
    showToast("Đã co viền gọn 1px.");
  }, [commitWorkingData, doc, showToast]);

  const handleExportPng = useCallback(async () => {
    if (!doc) return;
    try {
      const { blob, outWidth, outHeight } = await exportTransparentPng(
        doc.workingData,
        doc.width,
        doc.height,
        { trim: trimOnExport, padding: 4 }
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const baseName = doc.name.replace(/\.[^.]+$/, "") || "character";
      link.href = url;
      link.download = `${baseName}-alpha.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Đã xuất PNG trong suốt (${outWidth} × ${outHeight} px).`);
    } catch {
      showToast("Không thể xuất file PNG. Vui lòng thử lại.");
    }
  }, [doc, showToast, trimOnExport]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      switch (e.key.toLowerCase()) {
        case "w":
          setTool("wand");
          break;
        case "e":
          setTool("erase");
          break;
        case "b":
          setTool("box-erase");
          break;
        case "l":
          setTool("lasso-erase");
          break;
        case "r":
          setTool("restore");
          break;
        case "h":
          setTool("pan");
          break;
        case "[":
          setBrushSettings((prev) => ({ ...prev, size: Math.max(1, prev.size - 5) }));
          break;
        case "]":
          setBrushSettings((prev) => ({ ...prev, size: Math.min(150, prev.size + 5) }));
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            handleUploadFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("paste", onPaste);
    };
  }, [handleRedo, handleUndo, handleUploadFile]);

  const coveragePercent = useMemo(() => {
    if (!doc) return 0;
    return computeOpaqueCoverage(doc.workingData);
  }, [doc]);

  const toolItems: Array<{
    id: ToolMode;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
  }> = [
    { id: "wand", label: "Tách màu", shortcut: "W", icon: <Wand2 className="w-4 h-4" /> },
    { id: "erase", label: "Cọ tẩy", shortcut: "E", icon: <Eraser className="w-4 h-4" /> },
    { id: "box-erase", label: "Khung xóa", shortcut: "B", icon: <SquareDashed className="w-4 h-4" /> },
    { id: "lasso-erase", label: "Lasso", shortcut: "L", icon: <Lasso className="w-4 h-4" /> },
    { id: "restore", label: "Khôi phục", shortcut: "R", icon: <Paintbrush className="w-4 h-4" /> },
    { id: "pan", label: "Di chuyển", shortcut: "H", icon: <Hand className="w-4 h-4" /> },
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0D1117] text-[#E6EDF3] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleUploadFile(file);
          e.target.value = "";
        }}
      />

      {/* Top Bar */}
      <header className="h-14 shrink-0 px-5 border-b border-[#232A36] bg-[#12161F] flex items-center justify-between gap-8 z-30">
        <div className="text-base font-bold tracking-tight text-[#F0F6FC] font-display whitespace-nowrap shrink-0">
          SpriteCut Studio
        </div>

        <nav className="flex items-center gap-5 text-sm font-medium text-[#8B949E]">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 hover:text-[#F0F6FC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Tải ảnh lên</span>
          </button>

          <div ref={sampleMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowSampleMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 hover:text-[#F0F6FC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Ảnh mẫu</span>
            </button>

            {showSampleMenu && (
              <div className="absolute left-0 top-full mt-2 w-72 rounded-lg bg-[#161B24] border border-[#2A3343] shadow-2xl p-1.5 z-50">
                {SAMPLE_PRESETS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSelectSample(sample)}
                    className="w-full flex items-center gap-3 p-2 rounded-md hover:bg-[#1F2735] text-left transition-colors cursor-pointer"
                  >
                    <img
                      src={sample.src}
                      alt={sample.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded object-cover bg-[#0D1117] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F0F6FC] truncate">
                        {sample.title}
                      </div>
                      <div className="text-[11px] text-[#8B949E] truncate">{sample.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            title="Hoàn tác (Ctrl+Z)"
            className="inline-flex items-center gap-1.5 hover:text-[#F0F6FC] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Hoàn tác</span>
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={handleRedo}
            title="Làm lại (Ctrl+Y)"
            className="inline-flex items-center gap-1.5 hover:text-[#F0F6FC] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Làm lại</span>
          </button>

          <button
            type="button"
            disabled={!doc}
            onClick={handleReset}
            title="Khôi phục toàn bộ ảnh gốc"
            className="inline-flex items-center gap-1.5 hover:text-[#F0F6FC] disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Khôi phục gốc</span>
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={!doc || isProcessingAi}
            onClick={handleExportPng}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#1E2532] disabled:text-[#6E7681] text-[#06120D] font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất PNG trong suốt</span>
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Left Vertical Tool Rail */}
        <aside className="w-[74px] shrink-0 bg-[#12161F] border-r border-[#232A36] py-3 px-1.5 flex flex-col items-center gap-1.5">
          {toolItems.map((item) => {
            const active = tool === item.id;
            const isRestore = item.id === "restore";
            const isManualAreaErase = item.id === "box-erase" || item.id === "lasso-erase";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTool(item.id)}
                title={`${item.label} (${item.shortcut})`}
                className={`w-full py-2.5 px-1 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? isRestore
                      ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                      : isManualAreaErase
                      ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40"
                      : "bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/40"
                    : "text-[#8B949E] hover:text-[#E6EDF3] hover:bg-[#1B212D]"
                }`}
              >
                {item.icon}
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Center Canvas Viewport */}
        <CanvasWorkspace
          doc={doc}
          tool={tool}
          brushSettings={brushSettings}
          previewBg={previewBg}
          onPreviewBgChange={setPreviewBg}
          zoom={zoom}
          onZoomChange={setZoom}
          pan={pan}
          onPanChange={setPan}
          showOriginal={showOriginal}
          onToggleOriginal={setShowOriginal}
          spacePressed={spacePressed}
          onWandClick={runWandAt}
          onBrushStart={handleBrushStart}
          onBrushMove={handleBrushMove}
          onBrushEnd={handleBrushEnd}
          onBoxErase={handleBoxErase}
          onLassoErase={handleLassoErase}
          onUploadFile={handleUploadFile}
          samples={SAMPLE_PRESETS}
          onSelectSample={handleSelectSample}
          isProcessingAi={isProcessingAi}
        />

        {/* Right Contextual Inspector */}
        <InspectorPanel
          doc={doc}
          tool={tool}
          onSelectTool={setTool}
          wandSettings={wandSettings}
          onUpdateWandSettings={(patch) =>
            setWandSettings((prev) => ({ ...prev, ...patch }))
          }
          lastPickedColor={lastPickedColor}
          onReapplyLastWand={() => {
            if (lastPickedColor) runWandAt(lastPickedColor.x, lastPickedColor.y);
          }}
          brushSettings={brushSettings}
          onUpdateBrushSettings={(patch) =>
            setBrushSettings((prev) => ({ ...prev, ...patch }))
          }
          gridBorderSettings={gridBorderSettings}
          onUpdateGridBorderSettings={(patch) =>
            setGridBorderSettings((prev) => ({ ...prev, ...patch }))
          }
          onRemoveOuterBorder={handleRemoveOuterBorder}
          onRemoveGridLines={handleRemoveGridLines}
          onRunAiCutout={handleRunAiCutout}
          isProcessingAi={isProcessingAi}
          aiMessage={aiMessage}
          aiError={aiError}
          onDefringe={handleDefringe}
          onErode={handleErode}
          trimOnExport={trimOnExport}
          onTrimOnExportChange={setTrimOnExport}
          onExportPng={handleExportPng}
          coveragePercent={coveragePercent}
        />
      </div>

      {/* Transient Feedback Toast */}
      {toast && (
        <div className="fixed bottom-16 right-[348px] z-50 px-4 py-2 rounded-lg bg-[#161B24] border border-[#2A3343] text-xs font-medium text-[#F0F6FC] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
