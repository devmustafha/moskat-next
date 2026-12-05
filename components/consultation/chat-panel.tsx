"use client";

import { Send, X } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { ConsultationRole } from "@/lib/consultation/access";
import { CHAT_MAX_LENGTH } from "@/lib/consultation/chat";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ConsultationChat } from "./use-consultation-chat";

type ChatPanelProps = {
  chat: ConsultationChat;
  role: ConsultationRole;
  peerName: string;
  timeZone: string;
  onClose: () => void;
};

/**
 * The chat during a call: a bottom sheet over the video on phones, a side panel on wider screens.
 * Messages are plain text (React escapes them; links aren't made clickable).
 */
export function ChatPanel({ chat, role, peerName, timeZone, onClose }: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const other = role === "patient" ? "your doctor" : "your patient";

  // Focus the message box when the panel opens.
  useEffect(() => {
    input.current?.focus();
  }, []);

  // Keep the newest message in view.
  const count = chat.messages.length;
  useEffect(() => {
    if (count) list.current?.lastElementChild?.scrollIntoView({ block: "end" });
  }, [count]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || !chat.canSend) return;
    chat.send(text);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  return (
    <section
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      className={cn(
        "absolute inset-x-0 bottom-0 z-10 flex h-[65%] flex-col rounded-t-card bg-white text-ink shadow-lg",
        "sm:inset-y-0 sm:right-0 sm:left-auto sm:h-auto sm:w-96 sm:rounded-none",
      )}
    >
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 id={titleId} className="text-small font-semibold">
          Chat with {peerName}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close chat" className="grid size-9 place-items-center rounded-full hover:bg-surface">
          <X aria-hidden="true" className="size-4" strokeWidth={2} />
        </button>
      </header>
      <p className="border-b bg-surface px-4 py-2 text-caption text-ink-muted">
        Messages are kept with your consultation. You and {other} can read them afterwards.
      </p>

      <ol ref={list} className="grid flex-1 content-start gap-3 overflow-y-auto px-4 py-4">
        {chat.messages.length === 0 && <li className="text-center text-caption text-ink-muted">No messages yet.</li>}
        {chat.messages.map((message) => {
          const mine = message.sender === role;
          return (
            <li key={message.clientId} className={cn("grid max-w-[85%] gap-1", mine ? "justify-self-end justify-items-end" : "justify-self-start")}>
              <p
                className={cn(
                  "rounded-field px-3 py-2 text-small break-words whitespace-pre-wrap",
                  mine ? "bg-brand-600 text-white" : "bg-surface text-ink",
                  message.state !== "sent" && "opacity-70",
                )}
              >
                <span className="sr-only">{mine ? "You" : peerName}: </span>
                {message.body}
              </p>
              <span className="text-caption text-ink-muted">
                {message.state === "failed" ? (
                  <>
                    <span className="text-alert">Not sent</span>
                    {chat.canSend && (
                      <>
                        {" · "}
                        <button type="button" onClick={() => chat.retry(message.clientId)} className="link">
                          Retry
                        </button>
                      </>
                    )}
                  </>
                ) : message.state === "sending" ? (
                  "Sending…"
                ) : (
                  formatTime(new Date(message.createdAt), timeZone)
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {chat.canSend ? (
        <form onSubmit={submit} className="flex items-end gap-2 border-t px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          <label className="sr-only" htmlFor={`${titleId}-input`}>
            Message
          </label>
          <textarea
            ref={input}
            id={`${titleId}-input`}
            rows={2}
            maxLength={CHAT_MAX_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Write a message"
            className="field min-h-0 flex-1 resize-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-opacity duration-200 ease-out-soft disabled:opacity-40"
          >
            <Send aria-hidden="true" className="size-4" strokeWidth={2} />
          </button>
        </form>
      ) : (
        <p className="border-t px-4 py-3 text-caption text-ink-muted">The chat closed with the call. You can still read the messages.</p>
      )}
    </section>
  );
}
