// The build-tool hotkeys the guide's "All controls" page lists, read live from TOOLS (client/src/tools.ts), so a new
// tool or a changed key shows up without touching the guide. Retired (legacy) tools only answer in creative mode.
import { TOOLS, TOOL_CATEGORIES, type ToolCategory } from "../tools";

export interface ToolHotkey {
  key: string;
  label: string;
  category: ToolCategory;
  creativeOnly: boolean;
}

const CATEGORY_ORDER = new Map(TOOL_CATEGORIES.map((c, i) => [c.key, i]));
export const TOOL_CATEGORY_LABEL: Record<ToolCategory, string> = Object.fromEntries(
  TOOL_CATEGORIES.map((c) => [c.key, c.label]),
) as Record<ToolCategory, string>;

export function toolHotkeys(): ToolHotkey[] {
  return TOOLS.filter((t) => t.key)
    .map((t) => ({ key: t.key, label: t.label, category: t.category, creativeOnly: !!t.legacy }))
    .sort((a, b) => (CATEGORY_ORDER.get(a.category) ?? 99) - (CATEGORY_ORDER.get(b.category) ?? 99) || a.label.localeCompare(b.label));
}
