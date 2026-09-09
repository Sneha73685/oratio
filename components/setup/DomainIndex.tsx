"use client";

import { cn } from "@/lib/utils";
import type { Mode } from "@/data/prompts";

interface DomainIndexProps {
  domains: Mode[];
  value: Mode | "Random";
  onChange: (domain: Mode) => void;
}

interface DomainRowProps {
  index: number;
  domain: Mode;
  selected: boolean;
  onSelect: () => void;
}

function DomainRow({ index, domain, selected, onSelect }: DomainRowProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "group flex min-h-[44px] w-full items-baseline gap-4 border-t border-l-2 border-border py-4 pl-4 text-left",
        "transition-colors duration-200 ease-out motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
        selected ? "border-l-accent" : "border-l-transparent hover:border-l-border",
      )}
    >
      <span className="text-sm text-muted tabular-nums">{String(index).padStart(2, "0")}</span>
      <span
        className={cn(
          "text-2xl font-medium leading-snug sm:text-[1.75rem]",
          selected ? "text-foreground" : "text-foreground/80 group-hover:text-foreground",
        )}
      >
        {domain}
      </span>
    </button>
  );
}

export function DomainIndex({ domains, value, onChange }: DomainIndexProps) {
  const mid = Math.ceil(domains.length / 2);
  const left = domains.slice(0, mid);
  const right = domains.slice(mid);

  return (
    <div
      role="group"
      aria-label="Domain"
      className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-12"
    >
      <div className="flex flex-col">
        {left.map((domain, i) => (
          <DomainRow
            key={domain}
            index={i + 1}
            domain={domain}
            selected={value === domain}
            onSelect={() => onChange(domain)}
          />
        ))}
      </div>
      <div className="flex flex-col lg:border-l lg:border-border lg:pl-12">
        {right.map((domain, i) => (
          <DomainRow
            key={domain}
            index={mid + i + 1}
            domain={domain}
            selected={value === domain}
            onSelect={() => onChange(domain)}
          />
        ))}
      </div>
    </div>
  );
}
