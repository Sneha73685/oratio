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
    <div>
      <p className="mb-2 text-sm text-muted" id="difficulty-label">
        Difficulty
      </p>
      <div role="group" aria-labelledby="difficulty-label" className="flex gap-2">
        {DIFFICULTIES.map((difficulty) => (
          <Button
            key={difficulty}
            type="button"
            variant="outline"
            aria-pressed={value === difficulty}
            onClick={() => onChange(difficulty)}
            className={cn(value === difficulty ? "border-accent text-foreground" : "text-muted")}
          >
            {difficulty}
          </Button>
        ))}
      </div>
    </div>
  );
}
