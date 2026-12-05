import type { ChatMessage, ChatSender } from "@/lib/consultation/chat";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type ChatTranscriptProps = {
  messages: ChatMessage[];
  /** Whose page this is: their own messages are labelled "You". */
  viewer: ChatSender;
  /** The other person's name, e.g. "Dr Ada Okafor" or the patient's name. */
  peerName: string;
  timeZone: string;
  className?: string;
};

/** The chat from a video call, read-only, as plain text (React escapes it; links aren't made clickable). */
export function ChatTranscript({ messages, viewer, peerName, timeZone, className }: ChatTranscriptProps) {
  return (
    <ol className={cn("grid gap-3", className)}>
      {messages.map((message) => {
        const mine = message.sender === viewer;
        return (
          <li key={message.clientId} className="grid gap-0.5 text-small">
            <span className="text-caption text-ink-muted">
              <span className={cn("font-medium", mine ? "text-brand-700" : "text-ink")}>{mine ? "You" : peerName}</span> ·{" "}
              {formatTime(new Date(message.createdAt), timeZone)}
            </span>
            <p className="break-words whitespace-pre-wrap">{message.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
