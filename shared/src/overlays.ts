// Q4.14: the strategy view's overlays, one key each. The server fills them in (server/src/overlays.ts).
export type OverlayKind = "happiness" | "food" | "walls" | "work" | "traffic";
export const OVERLAYS: { kind: OverlayKind; key: string; label: string }[] = [
  { kind: "happiness", key: "F6", label: "Happiness" },
  { kind: "food", key: "F7", label: "Food reach" },
  { kind: "walls", key: "F8", label: "Weak points" },
  { kind: "work", key: "F9", label: "Work cover" },
  { kind: "traffic", key: "F10", label: "Road traffic" },
];
export interface StrategyOverlay {
  kind: OverlayKind;
  // x, y, tone triplets. Tone: 0 bad (red) to 100 good (green).
  tiles: number[];
  marks: { x: number; y: number; tone: number; text?: string }[];
  rings: { x: number; y: number; r: number; tone: number; square?: true }[];
  lines: string[];
}
