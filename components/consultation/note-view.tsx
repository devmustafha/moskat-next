import type { ConsultationNote } from "@/lib/consultation/note-queries";
import { formatSlot } from "@/lib/format";
import { cn } from "@/lib/utils";

type NoteViewProps = {
  note: ConsultationNote;
  /** Shown in the byline, e.g. "Dr Ada Okafor". Omitted for the doctor's own view. */
  author?: string;
  /** For the byline's dates. */
  timeZone: string;
  className?: string;
};

/**
 * A consultation summary, read-only. The doctor's text is rendered as plain text (React escapes
 * it), keeping their line breaks. Never as HTML.
 */
export function NoteView({ note, author, timeZone, className }: NoteViewProps) {
  const edited = note.updatedAt.getTime() - note.createdAt.getTime() > 60_000;
  return (
    <div className={cn("grid gap-5", className)}>
      <section className="grid gap-1.5">
        <h3 className="text-small font-semibold">What we discussed</h3>
        <p className="whitespace-pre-line text-small text-ink-muted">{note.summary}</p>
      </section>
      <section className="grid gap-1.5">
        <h3 className="text-small font-semibold">Plan and next steps</h3>
        <p className="whitespace-pre-line text-small text-ink-muted">{note.plan}</p>
      </section>
      <p className="text-caption text-ink-subtle">
        {author ? `Written by ${author}` : "Written"} on {formatSlot(note.createdAt, timeZone)}
        {edited && `, updated ${formatSlot(note.updatedAt, timeZone)}`}.
      </p>
    </div>
  );
}
