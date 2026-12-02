import React from "react";
import {
  Download,
  Eraser,
  Frame,
  Grid3x3,
  Lasso,
  Paintbrush,
  Scissors,
  Sliders,
  Sparkles,
  SquareDashed,
  Wand2,
} from "lucide-react";
import type {
  BrushSettings,
  GridAndBorderSettings,
  ImageDocument,
  PickedColorInfo,
  ToolMode,
  WandSettings,
} from "../types/editor";

interface InspectorPanelProps {
  doc: ImageDocument | null;
  tool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  wandSettings: WandSettings;
  onUpdateWandSettings: (patch: Partial<WandSettings>) => void;
  lastPickedColor: PickedColorInfo | null;
  onReapplyLastWand: () => void;
  brushSettings: BrushSettings;
  onUpdateBrushSettings: (patch: Partial<BrushSettings>) => void;
  gridBorderSettings: GridAndBorderSettings;
  onUpdateGridBorderSettings: (patch: Partial<GridAndBorderSettings>) => void;
  onRemoveOuterBorder: () => void;
  onRemoveGridLines: () => void;
  onRunAiCutout: () => void;
  isProcessingAi: boolean;
  aiMessage: string | null;
  aiError: string | null;
  onDefringe: () => void;
  onErode: () => void;
  trimOnExport: boolean;
  onTrimOnExportChange: (trim: boolean) => void;
  onExportPng: () => void;
  coveragePercent: number;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  doc,
  tool,
  onSelectTool,
  wandSettings,
  onUpdateWandSettings,
  lastPickedColor,
  onReapplyLastWand,
  brushSettings,
  onUpdateBrushSettings,
  gridBorderSettings,
  onUpdateGridBorderSettings,
  onRemoveOuterBorder,
  onRemoveGridLines,
  onRunAiCutout,
  isProcessingAi,
  aiMessage,
  aiError,
  onDefringe,
  onErode,
  trimOnExport,
  onTrimOnExportChange,
  onExportPng,
  coveragePercent,
}) => {
  const disabled = !doc || isProcessingAi;

  return (
    <aside className="w-[330px] shrink-0 bg-[#12161F] border-l border-[#232A36] flex flex-col h-full overflow-y-auto studio-scroll">
      {/* Section 1: Auto Removal */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Tách nền Tự động</h2>
          <span className="text-xs text-[#6E7681]">AI · Magic Wand</span>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onRunAiCutout}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-[#1E2532] disabled:text-[#6E7681] text-[#081018] font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{isProcessingAi ? "Đang tách chủ thể..." : "Tách chủ thể thông minh (AI)"}</span>
        </button>

        {aiMessage && (
          <p className="mt-2.5 text-xs text-emerald-400 leading-relaxed">{aiMessage}</p>
        )}
        {aiError && (
          <p className="mt-2.5 text-xs text-rose-400 leading-relaxed">{aiError}</p>
        )}

        {/* Color / Magic Wand Controls */}
        <div className="mt-4 pt-4 border-t border-[#1E2531]">
          <div className="flex items-center justify-between mb-2.5">
            <button
              type="button"
              disabled={!doc}
              onClick={() => onSelectTool("wand")}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tool === "wand" ? "text-sky-400" : "text-[#C9D1D9] hover:text-white"
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Tách theo màu (Magic Wand)</span>
            </button>
            {lastPickedColor && (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8B949E]">
                <span
                  className="w-3 h-3 rounded-sm border border-white/25"
                  style={{ backgroundColor: lastPickedColor.hex }}
                />
                {lastPickedColor.hex}
              </span>
            )}
          </div>

          <div className="mb-3">
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="wand-tolerance" className="text-[#C9D1D9]">
                Tolerance (Ngưỡng lệch màu)
              </label>
              <span className="font-mono text-[#E6EDF3] tabular-nums">
                {wandSettings.tolerance}
              </span>
            </div>
            <input
              id="wand-tolerance"
              type="range"
              min={0}
              max={120}
              value={wandSettings.tolerance}
              onChange={(e) => onUpdateWandSettings({ tolerance: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </div>

          <div className="mb-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-[#232A36]">
              <button
                type="button"
                onClick={() => onUpdateWandSettings({ scope: "contiguous" })}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  wandSettings.scope === "contiguous"
                    ? "bg-[#212936] text-[#F0F6FC]"
                    : "text-[#8B949E] hover:text-[#E6EDF3]"
                }`}
              >
                Vùng liền kề
              </button>
              <button
                type="button"
                onClick={() => onUpdateWandSettings({ scope: "global" })}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  wandSettings.scope === "global"
                    ? "bg-[#212936] text-[#F0F6FC]"
                    : "text-[#8B949E] hover:text-[#E6EDF3]"
                }`}
              >
                Toàn ảnh (Global)
              </button>
            </div>
          </div>

          <div className="mb-2.5">
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="wand-feather" className="text-[#C9D1D9]">
                Làm mượt viền chuyển
              </label>
              <span className="font-mono text-[#E6EDF3] tabular-nums">
                {wandSettings.feather} px
              </span>
            </div>
            <input
              id="wand-feather"
              type="range"
              min={0}
              max={3}
              step={1}
              value={wandSettings.feather}
              onChange={(e) => onUpdateWandSettings({ feather: Number(e.target.value) })}
              className="w-full studio-slider"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
              <span>Khóa viền nét vẽ 2D</span>
              <input
                type="checkbox"
                checked={wandSettings.smartOutlineLock}
                onChange={(e) =>
                  onUpdateWandSettings({ smartOutlineLock: e.target.checked })
                }
                className="accent-sky-500 w-3.5 h-3.5 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
              <span>Khử ám viền màu khi tách</span>
              <input
                type="checkbox"
                checked={wandSettings.defringeOnCut}
                onChange={(e) =>
                  onUpdateWandSettings({ defringeOnCut: e.target.checked })
                }
                className="accent-sky-500 w-3.5 h-3.5 cursor-pointer"
              />
            </label>
          </div>

          {lastPickedColor && doc && (
            <button
              type="button"
              onClick={onReapplyLastWand}
              className="mt-2.5 w-full px-3 py-1.5 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer whitespace-nowrap"
            >
              Chạy lại tại điểm {lastPickedColor.hex}
            </button>
          )}
        </div>
      </section>

      {/* Section 2: Remove Grid Divider Lines & Outer White/Border Frame */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Xóa đường kẻ & Viền khung</h2>
          <Grid3x3 className="w-3.5 h-3.5 text-[#6E7681]" />
        </div>

        {/* Grid Line Removal */}
        <div className="space-y-2.5 pb-3.5 border-b border-[#1E2531]">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="grid-sensitivity" className="text-[#C9D1D9]">
                Độ nhạy dò đường kẻ chia ô
              </label>
              <span className="font-mono text-[#E6EDF3] tabular-nums">
                {gridBorderSettings.gridSensitivity}%
              </span>
            </div>
            <input
              id="grid-sensitivity"
              type="range"
              min={10}
              max={100}
              value={gridBorderSettings.gridSensitivity}
              onChange={(e) =>
                onUpdateGridBorderSettings({ gridSensitivity: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="grid-width" className="text-[#C9D1D9]">
                Độ dày đường kẻ tối đa
              </label>
              <span className="font-mono text-[#E6EDF3] tabular-nums">
                {gridBorderSettings.maxGridLineWidth} px
              </span>
            </div>
            <input
              id="grid-width"
              type="range"
              min={1}
              max={12}
              value={gridBorderSettings.maxGridLineWidth}
              onChange={(e) =>
                onUpdateGridBorderSettings({ maxGridLineWidth: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={onRemoveGridLines}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Grid3x3 className="w-3.5 h-3.5 text-sky-400" />
            <span>Xóa sạch đường kẻ chia ô</span>
          </button>
        </div>

        {/* Outer Frame Removal */}
        <div className="pt-3.5 space-y-2.5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="border-thickness" className="text-[#C9D1D9]">
                Độ dày viền khung ngoài
              </label>
              <span className="font-mono text-[#E6EDF3] tabular-nums">
                {gridBorderSettings.borderThickness} px
              </span>
            </div>
            <input
              id="border-thickness"
              type="range"
              min={1}
              max={24}
              value={gridBorderSettings.borderThickness}
              onChange={(e) =>
                onUpdateGridBorderSettings({ borderThickness: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
            <span>Xóa tuyệt đối mọi màu ở mép ảnh</span>
            <input
              type="checkbox"
              checked={gridBorderSettings.forceOuterBorder}
              onChange={(e) =>
                onUpdateGridBorderSettings({ forceOuterBorder: e.target.checked })
              }
              className="accent-sky-500 w-3.5 h-3.5 cursor-pointer"
            />
          </label>

          <button
            type="button"
            disabled={disabled}
            onClick={onRemoveOuterBorder}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Frame className="w-3.5 h-3.5 text-sky-400" />
            <span>Xóa sạch đường viền toàn ảnh</span>
          </button>
        </div>
      </section>

      {/* Section 3: Manual Hand-Erase & Restore */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Xóa tay thủ công & Khôi phục</h2>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-[#232A36] mb-3.5">
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("erase")}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "erase"
                ? "bg-[#212936] text-[#F0F6FC]"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Cọ tẩy tay</span>
          </button>
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("restore")}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "restore"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Khôi phục</span>
          </button>
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("box-erase")}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "box-erase"
                ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <SquareDashed className="w-3.5 h-3.5" />
            <span>Khung xóa</span>
          </button>
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("lasso-erase")}
            className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "lasso-erase"
                ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <Lasso className="w-3.5 h-3.5" />
            <span>Khoanh Lasso</span>
          </button>
        </div>

        {(tool === "box-erase" || tool === "lasso-erase") && (
          <p className="text-xs text-[#8B949E] mb-3 leading-relaxed">
            {tool === "box-erase"
              ? "Kéo chuột tạo khung chữ nhật trên ảnh để xóa sạch vùng bên trong."
              : "Giữ và vẽ vòng khoanh tự do quanh vùng thừa, thả chuột để xóa sạch."}
          </p>
        )}

        <div className="mb-3">
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="brush-size" className="text-[#C9D1D9]">
              Kích thước cọ
            </label>
            <span className="font-mono text-[#E6EDF3] tabular-nums">{brushSettings.size} px</span>
          </div>
          <input
            id="brush-size"
            type="range"
            min={1}
            max={150}
            value={brushSettings.size}
            onChange={(e) => onUpdateBrushSettings({ size: Number(e.target.value) })}
            className="w-full studio-slider"
          />
        </div>

        <div className="mb-3">
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="brush-hardness" className="text-[#C9D1D9]">
              Độ cứng viền (Hardness)
            </label>
            <span className="font-mono text-[#E6EDF3] tabular-nums">
              {brushSettings.hardness}%
            </span>
          </div>
          <input
            id="brush-hardness"
            type="range"
            min={0}
            max={100}
            value={brushSettings.hardness}
            onChange={(e) => onUpdateBrushSettings({ hardness: Number(e.target.value) })}
            className="w-full studio-slider"
          />
        </div>

        <div className="space-y-2">
          <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
            <span>Khóa nét 2D khi tô (Smart Edge)</span>
            <input
              type="checkbox"
              checked={brushSettings.smartEdge}
              onChange={(e) => onUpdateBrushSettings({ smartEdge: e.target.checked })}
              className="accent-sky-500 w-3.5 h-3.5 cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
            <span>Hiện mờ ảnh gốc khi khôi phục</span>
            <input
              type="checkbox"
              checked={brushSettings.xrayRestore}
              onChange={(e) => onUpdateBrushSettings({ xrayRestore: e.target.checked })}
              className="accent-emerald-500 w-3.5 h-3.5 cursor-pointer"
            />
          </label>
        </div>
      </section>

      {/* Section 4: Animation Edge Cleanup */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Làm sạch viền Animation</h2>
          <Sliders className="w-3.5 h-3.5 text-[#6E7681]" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onDefringe}
            className="px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            Khử viền Halo
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onErode}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Scissors className="w-3 h-3" />
            <span>Co viền 1px</span>
          </button>
        </div>
      </section>

      {/* Section 5: Export True Alpha PNG */}
      <section className="p-4 mt-auto">
        <div className="flex items-center justify-between mb-2.5 text-xs">
          <span className="text-[#8B949E]">Vùng nhân vật giữ lại</span>
          <span className="font-mono text-[#E6EDF3] tabular-nums">
            {doc ? `${coveragePercent}%` : "—"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-[#232A36] mb-3">
          <button
            type="button"
            onClick={() => onTrimOnExportChange(false)}
            className={`px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              !trimOnExport
                ? "bg-[#212936] text-[#F0F6FC]"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            Giữ khung gốc
          </button>
          <button
            type="button"
            onClick={() => onTrimOnExportChange(true)}
            className={`px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              trimOnExport
                ? "bg-[#212936] text-[#F0F6FC]"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            Cắt sát lề
          </button>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onExportPng}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#1E2532] disabled:text-[#6E7681] text-[#06120D] font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Xuất PNG trong suốt</span>
        </button>
      </section>
    </aside>
  );
};
