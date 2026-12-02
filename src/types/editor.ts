export type ToolMode =
  | "wand"
  | "erase"
  | "box-erase"
  | "lasso-erase"
  | "restore"
  | "pan";

export type PreviewBackground =
  | "checker"
  | "dark"
  | "light"
  | "chroma-green"
  | "chroma-blue"
  | "alpha-mask";

export type WandScope = "contiguous" | "global";

export interface BrushSettings {
  size: number; // 1..150 px
  hardness: number; // 0..100 %
  smartEdge: boolean;
  xrayRestore: boolean; // show faint ghost of original image while restoring
}

export interface WandSettings {
  tolerance: number; // 0..120
  scope: WandScope;
  feather: number; // 0..3 px
  smartOutlineLock: boolean;
  defringeOnCut: boolean;
}

export interface GridAndBorderSettings {
  borderThickness: number; // 1..24 px
  forceOuterBorder: boolean; // unconditionally strip outer N px frame
  gridSensitivity: number; // 10..100
  maxGridLineWidth: number; // 1..12 px
}

export interface SamplePreset {
  id: string;
  title: string;
  subtitle: string;
  src: string;
  recommendedMode: string;
}

export interface AiSegmentAnalysis {
  subjectBox: {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
  };
  backgroundType: "solid" | "gradient" | "textured" | "complex";
  hasStrongOutline: boolean;
  dominantBackgroundColors: string[];
  backgroundPoints: Array<{ x: number; y: number }>;
  foregroundPoints: Array<{ x: number; y: number }>;
  summary: string;
}

export interface ImageDocument {
  name: string;
  width: number;
  height: number;
  originalData: Uint8ClampedArray;
  workingData: Uint8ClampedArray;
  edgeMap: Float32Array;
}

export interface PickedColorInfo {
  r: number;
  g: number;
  b: number;
  hex: string;
  x: number;
  y: number;
}
