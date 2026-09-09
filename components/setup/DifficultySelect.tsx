"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DIFFICULTIES } from "@/lib/constants";
import type { Difficulty } from "@/data/prompts";

interface DifficultySelectProps {
  value: Difficulty;
  onChange: (difficulty: Difficulty) => void;
}

export function DifficultySelect({ value, onChange }: DifficultySelectProps) {
  return (
    <div className="flex items-center gap-3">
      <p className="text-xs uppercase tracking-wide text-muted" id="difficulty-label">
        Difficulty
      </p>
      <div role="group" aria-labelledby="difficulty-label" className="flex gap-1">
        {DIFFICULTIES.map((difficulty) => (
          <Button
            key={difficulty}
            type="button"
            variant="ghost"
            aria-pressed={value === difficulty}
            onClick={() => onChange(difficulty)}
            className={cn(
              "px-3 text-xs uppercase tracking-wide",
              value === difficulty
                ? "text-foreground underline decoration-accent underline-offset-4"
                : "text-muted",
            )}
          >
            {difficulty}
          </Button>
        ))}
      </div>
    </div>
  );
}
