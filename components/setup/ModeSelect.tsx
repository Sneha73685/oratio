"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MODES } from "@/lib/constants";
import type { Mode } from "@/data/prompts";

interface ModeSelectProps {
  value: Mode | "Random";
  onChange: (mode: Mode | "Random") => void;
}

export function ModeSelect({ value, onChange }: ModeSelectProps) {
  return (
    <div>
      <label className="mb-2 block text-sm text-muted" htmlFor="mode-select">
        Mode
      </label>
      <Select value={value} onValueChange={(v) => onChange(v as Mode | "Random")}>
        <SelectTrigger id="mode-select" aria-label="Practice mode">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MODES.map((mode) => (
            <SelectItem key={mode} value={mode}>
              {mode}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
