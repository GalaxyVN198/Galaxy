import React from "react";
import {
  Download,
  Eraser,
  Paintbrush,
  Scissors,
  Sliders,
  Sparkles,
  Wand2,
} from "lucide-react";
import type {
  BrushSettings,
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
    <aside className="w-[320px] shrink-0 bg-[#12161F] border-l border-[#232A36] flex flex-col h-full overflow-y-auto studio-scroll">
      {/* Section 1: Auto Removal */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Tách nền Tự động</h2>
          <span className="text-xs text-[#6E7681]">AI · Magic Wand</span>
        </div>

        {/* AI Subject Cutout */}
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
        <div className="mt-5 pt-4 border-t border-[#1E2531]">
          <div className="flex items-center justify-between mb-3">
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

          <p className="text-xs text-[#8B949E] mb-3 leading-relaxed">
            Chọn công cụ <strong className="text-[#C9D1D9] font-medium">Tách màu</strong> rồi click
            trực tiếp lên vùng nền cần xóa.
          </p>

          {/* Tolerance */}
          <div className="mb-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="wand-tolerance" className="text-[#C9D1D9]">
                Tolerance (Ngưỡng sai lệch màu)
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

          {/* Scope: Contiguous vs Global */}
          <div className="mb-3.5">
            <div className="text-xs text-[#C9D1D9] mb-1.5">Phạm vi bắt màu</div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-[#232A36]">
              <button
                type="button"
                onClick={() => onUpdateWandSettings({ scope: "contiguous" })}
                className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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
                className={`px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  wandSettings.scope === "global"
                    ? "bg-[#212936] text-[#F0F6FC]"
                    : "text-[#8B949E] hover:text-[#E6EDF3]"
                }`}
              >
                Toàn ảnh (Global)
              </button>
            </div>
          </div>

          {/* Feather */}
          <div className="mb-3">
            <div className="flex items-center justify-between text-xs mb-1.5">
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

          <div className="space-y-2">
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
              className="mt-3 w-full px-3 py-1.5 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer whitespace-nowrap"
            >
              Chạy lại tại điểm {lastPickedColor.hex}
            </button>
          )}
        </div>
      </section>

      {/* Section 2: Manual Erase & Restore Brush */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Thủ công & Khôi phục</h2>
          <span className="text-xs text-[#6E7681]">Cọ vẽ</span>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D1117] border border-[#232A36] mb-3.5">
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("erase")}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "erase"
                ? "bg-[#212936] text-[#F0F6FC]"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Tẩy nền</span>
          </button>
          <button
            type="button"
            disabled={!doc}
            onClick={() => onSelectTool("restore")}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              tool === "restore"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-[#8B949E] hover:text-[#E6EDF3]"
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Khôi phục</span>
          </button>
        </div>

        {/* Brush Size */}
        <div className="mb-3.5">
          <div className="flex items-center justify-between text-xs mb-1.5">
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

        {/* Brush Hardness */}
        <div className="mb-3.5">
          <div className="flex items-center justify-between text-xs mb-1.5">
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

        <div className="space-y-2.5">
          <label className="flex items-center justify-between text-xs text-[#C9D1D9] cursor-pointer">
            <span>Smart Edge (Ưu tiên giữ nét 2D)</span>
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

      {/* Section 3: Animation Edge Cleanup */}
      <section className="p-4 border-b border-[#232A36]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#F0F6FC]">Làm sạch viền Animation</h2>
          <Sliders className="w-3.5 h-3.5 text-[#6E7681]" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onDefringe}
            className="px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            title="Khử viền trắng hoặc ám màu xanh quanh đường biên nhân vật"
          >
            Khử viền Halo
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onErode}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-md border border-[#2A3343] bg-[#161C27] hover:bg-[#1E2634] disabled:opacity-45 text-xs font-medium text-[#E6EDF3] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            title="Gọt gọn 1px viền dư bên ngoài"
          >
            <Scissors className="w-3 h-3" />
            <span>Co viền 1px</span>
          </button>
        </div>
      </section>

      {/* Section 4: Export True Alpha PNG */}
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
            title="Giữ nguyên khung ảnh gốc để khớp tọa độ sprite animation"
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
            title="Tự động cắt gọn phần trong suốt dư thừa quanh nhân vật"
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
