import { cn } from "@/lib/utils";

interface DiscussionPointListProps {
  points: string[];
  /** Renders the points one step quieter, for screens where something else must stay primary. */
  quiet?: boolean;
}

export function DiscussionPointList({ points, quiet = false }: DiscussionPointListProps) {
  return (
    <ul className={cn("flex flex-col", quiet ? "gap-4" : "gap-5")}>
      {points.map((point, index) => (
        <li
          key={index}
          className={cn(
            "flex gap-4 leading-relaxed",
            quiet ? "text-base text-foreground/80" : "text-lg text-foreground",
          )}
        >
          <span className="text-muted">{String(index + 1).padStart(2, "0")}</span>
          <span>{point}</span>
        </li>
      ))}
    </ul>
  );
}
