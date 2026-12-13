import { isSaved, useSaved, type SavedId, type SavedKind } from "../lib/saved";
import { StarIcon } from "./icons";

export function SaveButton<K extends SavedKind>({ kind, id, name, className = "" }: { kind: K; id: SavedId<K>; name: string; className?: string }) {
  const { saved, toggle } = useSaved();
  const on = isSaved(saved, kind, id);
  return (
    <button
      type="button"
      className={`save-button${on ? " on" : ""}${className ? ` ${className}` : ""}`}
      aria-pressed={on}
      aria-label={`Save ${name}`}
      title={on ? "Saved - click to remove" : "Save"}
      onClick={(e) => {
        e.stopPropagation();
        toggle(kind, id);
      }}
    >
      <StarIcon filled={on} />
    </button>
  );
}
