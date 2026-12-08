"use client";

import { FileText, Paperclip, Send, X } from "lucide-react";
import { type ChangeEvent, type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { ConsultationRole } from "@/lib/consultation/access";
import { CHAT_MAX_LENGTH } from "@/lib/consultation/chat";
import { type FileInfo, formatFileSize, isImage } from "@/lib/consultation/files";
import { FILE_ACCEPT, fileUrl, previewUrl } from "@/lib/consultation/prepare-upload";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { UploadRow } from "./consultation-files";
import type { ConsultationChat, ShownMessage } from "./use-consultation-chat";

type ChatPanelProps = {
  bookingId: string;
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
/** Messages and shared files, in the order they were sent. */
type Item = { kind: "message"; key: string; at: string; message: ShownMessage } | { kind: "file"; key: string; at: string; file: FileInfo };

export function ChatPanel({ bookingId, chat, role, peerName, timeZone, onClose }: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const fileInputId = useId();
  const items: Item[] = [
    ...chat.messages.map((message): Item => ({ kind: "message", key: `m:${message.clientId}`, at: message.createdAt, message })),
    ...chat.files.map((file): Item => ({ kind: "file", key: `f:${file.id}`, at: file.createdAt, file })),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key));
  const onPickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    chat.uploads.add([...(event.target.files ?? [])]);
    event.target.value = "";
  };
  const other = role === "patient" ? "your doctor" : "your patient";

  // Focus the message box when the panel opens.
  useEffect(() => {
    input.current?.focus();
  }, []);

  // Keep the newest message in view.
  const count = items.length + chat.uploads.uploads.length;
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
        Messages and files are kept with your consultation. Only you and {other} can see them, now and afterwards.
      </p>

      <ol ref={list} className="grid flex-1 content-start gap-3 overflow-y-auto px-4 py-4">
        {items.length === 0 && <li className="text-center text-caption text-ink-muted">No messages yet.</li>}
        {items.map((item) => {
          if (item.kind === "file") return <FileBubble key={item.key} bookingId={bookingId} file={item.file} mine={item.file.uploadedBy === role} peerName={peerName} timeZone={timeZone} />;
          const { message } = item;
          const mine = message.sender === role;
          return (
            <li key={item.key} className={cn("grid max-w-[85%] gap-1", mine ? "justify-self-end justify-items-end" : "justify-self-start")}>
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
        {chat.uploads.uploads.map((upload) => (
          <UploadRow key={upload.clientId} upload={upload} onRetry={chat.uploads.retry} onDismiss={chat.uploads.dismiss} tone="chat" />
        ))}
      </ol>

      {chat.canSend ? (
        <form onSubmit={submit} className="flex items-end gap-2 border-t px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          {chat.canUpload && (
            <>
              <input id={fileInputId} type="file" accept={FILE_ACCEPT} multiple onChange={onPickFiles} className="sr-only" />
              <label
                htmlFor={fileInputId}
                title="Share a photo or PDF"
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line-strong text-ink transition-colors duration-200 ease-out-soft hover:bg-surface"
              >
                <Paperclip aria-hidden="true" className="size-4" strokeWidth={2} />
                <span className="sr-only">Share a photo or PDF</span>
              </label>
            </>
          )}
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

/** A shared file in the chat: an image preview, or a PDF to download. Opens in a new tab. */
function FileBubble({ bookingId, file, mine, peerName, timeZone }: { bookingId: string; file: FileInfo; mine: boolean; peerName: string; timeZone: string }) {
  const href = fileUrl(bookingId, file.id);
  return (
    <li className={cn("grid max-w-[85%] gap-1", mine ? "justify-self-end justify-items-end" : "justify-self-start")}>
      <span className="sr-only">{mine ? "You" : peerName} shared a file: </span>
      {isImage(file.type) ? (
        <a href={href} target="_blank" rel="noopener" className="block overflow-hidden rounded-field border">
          <img src={previewUrl(bookingId, file.id)} alt={file.name} className="max-h-48 w-auto max-w-full object-contain" />
        </a>
      ) : (
        <a href={href} className={cn("flex items-center gap-2 rounded-field px-3 py-2 text-small", mine ? "bg-brand-600 text-white" : "bg-surface text-ink")}>
          <FileText aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />
          <span className="truncate font-medium">{file.name}</span>
          <span className={cn("shrink-0 text-caption", mine ? "text-white/80" : "text-ink-muted")}>{formatFileSize(file.size)}</span>
        </a>
      )}
      <span className="text-caption text-ink-muted">{formatTime(new Date(file.createdAt), timeZone)}</span>
    </li>
  );
}
