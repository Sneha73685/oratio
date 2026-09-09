"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";

interface CustomTimeInputProps {
  value: number;
  onChange: (seconds: number) => void;
  min: number;
  max: number;
}

export function CustomTimeInput({ value, onChange, min, max }: CustomTimeInputProps) {
  const [text, setText] = useState(String(value));
  const [syncedValue, setSyncedValue] = useState(value);

  if (value !== syncedValue) {
    setSyncedValue(value);
    setText(String(value));
  }

  const handleBlur = () => {
    const parsed = Number.parseInt(text, 10);
    const safe = Number.isNaN(parsed) ? value : parsed;
    const clamped = Math.min(max, Math.max(min, safe));
    setText(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="flex items-center gap-3">
      <Input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={handleBlur}
        aria-label="Custom duration in seconds"
        className="w-28 text-base"
      />
      <span className="text-sm text-muted">
        seconds ({min}–{max})
      </span>
    </div>
  );
}
