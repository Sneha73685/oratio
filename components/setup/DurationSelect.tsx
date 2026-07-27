"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DurationPreset } from "@/lib/constants";
import { CustomTimeInput } from "./CustomTimeInput";

interface DurationSelectProps {
  label: string;
  presets: DurationPreset[];
  value: number;
  onChange: (seconds: number) => void;
  min: number;
  max: number;
}

export function DurationSelect({
  label,
  presets,
  value,
  onChange,
  min,
  max,
}: DurationSelectProps) {
  const matchesPreset = presets.some((preset) => preset.seconds === value);
  const [showCustom, setShowCustom] = useState(!matchesPreset);

  return (
    <div>
      <p className="mb-2 text-sm text-muted">{label}</p>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const active = !showCustom && value === preset.seconds;
          return (
            <Button
              key={preset.seconds}
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={active}
              onClick={() => {
                setShowCustom(false);
                onChange(preset.seconds);
              }}
              className={cn(active ? "border-accent text-foreground" : "text-muted")}
            >
              {preset.label}
            </Button>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={showCustom}
          onClick={() => setShowCustom(true)}
          className={cn(showCustom ? "border-accent text-foreground" : "text-muted")}
        >
          Custom
        </Button>
      </div>
      {showCustom && (
        <div className="mt-3">
          <CustomTimeInput value={value} onChange={onChange} min={min} max={max} />
        </div>
      )}
    </div>
  );
}
