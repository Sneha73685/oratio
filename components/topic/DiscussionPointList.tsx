interface DiscussionPointListProps {
  points: string[];
}

export function DiscussionPointList({ points }: DiscussionPointListProps) {
  return (
    <ul className="flex flex-col gap-5">
      {points.map((point, index) => (
        <li key={index} className="flex gap-4 text-lg leading-relaxed text-foreground">
          <span className="text-muted">{String(index + 1).padStart(2, "0")}</span>
          <span>{point}</span>
        </li>
      ))}
    </ul>
  );
}
