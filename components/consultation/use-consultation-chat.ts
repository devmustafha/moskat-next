"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ConsultationRole } from "@/lib/consultation/access";
import type { CallErrorCode } from "@/lib/consultation/call-ui";
import { type ChatMessage, mergeMessages } from "@/lib/consultation/chat";
import type { FileInfo } from "@/lib/consultation/files";
import { siteConfig } from "@/lib/site";
import { useFileUploads } from "./use-file-uploads";

/**
 * The in-call chat: polls /api/consultations/<id>/messages while the call is on, and sends through
 * the same endpoint. Messages stay in memory only (never localStorage, never logged); the server
 * keeps them with the consultation.
 */

export type ShownMessage = ChatMessage & {
  /** `sending` until the server saved it; `failed` can be retried (same clientId, so saved once). */
  state: "sent" | "sending" | "failed";
};

type Options = { bookingId: string; role: ConsultationRole; active: boolean };

const RATE_LIMIT_PAUSE_MS = 60_000;

export function useConsultationChat({ bookingId, role, active }: Options) {
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [canSend, setCanSend] = useState(true);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [canUpload, setCanUpload] = useState(false);
  const fileAdded = useCallback(
    (file: FileInfo) => setFiles((current) => (current.some((f) => f.id === file.id) ? current : [...current, file])),
    [],
  );
  const uploads = useFileUploads(bookingId, fileAdded);
  const [open, setOpen] = useState(false);
  const [seenFromPeer, setSeenFromPeer] = useState(0);
  const lastSavedAt = useRef<string | null>(null);
  const pausedUntil = useRef(0);
  const polling = useRef(false);
  const url = `/api/consultations/${encodeURIComponent(bookingId)}/messages`;

  const receive = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    const latest = incoming.reduce((max, message) => (message.createdAt > max ? message.createdAt : max), lastSavedAt.current ?? "");
    lastSavedAt.current = latest || null;
    setMessages((current) => mergeMessages(current, incoming.map((message) => ({ ...message, state: "sent" as const }))));
  }, []);

  const poll = useCallback(async () => {
    if (polling.current || Date.now() < pausedUntil.current) return;
    polling.current = true;
    try {
      const after = lastSavedAt.current ? `?after=${encodeURIComponent(lastSavedAt.current)}` : "";
      const response = await fetch(`${url}${after}`, { cache: "no-store", credentials: "same-origin" });
      if (response.status === 429) pausedUntil.current = Date.now() + RATE_LIMIT_PAUSE_MS;
      if (!response.ok) return;
      const body = (await response.json()) as { messages: ChatMessage[]; canSend: boolean; files: FileInfo[]; canUpload: boolean };
      receive(body.messages);
      setCanSend(body.canSend);
      setFiles(body.files);
      setCanUpload(body.canUpload);
    } catch {
      // Offline for a moment: the next poll catches up.
    } finally {
      polling.current = false;
    }
  }, [receive, url]);

  // While in the call: everything so far at once, then whatever is new every few seconds.
  useEffect(() => {
    if (!active) return;
    void poll();
    const timer = setInterval(() => void poll(), siteConfig.consultation.chatPollSeconds * 1000);
    return () => clearInterval(timer);
  }, [active, poll]);

  const post = useCallback(
    async (message: ShownMessage) => {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ clientId: message.clientId, body: message.body }),
          cache: "no-store",
          credentials: "same-origin",
        });
        if (response.ok) {
          const { message: saved } = (await response.json()) as { message: ChatMessage };
          receive([saved]);
          return;
        }
        const { error } = (await response.json().catch(() => ({}))) as { error?: CallErrorCode };
        if (error === "ended" || error === "closed" || error === "not_active") setCanSend(false);
        if (response.status === 429) pausedUntil.current = Date.now() + RATE_LIMIT_PAUSE_MS;
      } catch {
        // Fall through: shown as not sent, with a retry.
      }
      setMessages((current) => current.map((m) => (m.clientId === message.clientId && m.state === "sending" ? { ...m, state: "failed" } : m)));
    },
    [receive, url],
  );

  /** Send `text` (already trimmed by the caller); shown at once as "sending". */
  const send = useCallback(
    (text: string) => {
      const message: ShownMessage = { clientId: crypto.randomUUID(), sender: role, body: text, createdAt: new Date().toISOString(), state: "sending" };
      setMessages((current) => mergeMessages(current, [message]));
      void post(message);
    },
    [post, role],
  );

  const retry = useCallback(
    (clientId: string) => {
      const message = messages.find((m) => m.clientId === clientId && m.state === "failed");
      if (!message) return;
      const again = { ...message, state: "sending" as const };
      setMessages((current) => current.map((m) => (m.clientId === clientId ? again : m)));
      void post(again);
    },
    [messages, post],
  );

  // Messages and files from the other person both count towards "unread".
  const fromPeer = messages.filter((m) => m.sender !== role).length + files.filter((f) => f.uploadedBy !== role).length;
  // While the panel is open, everything from the other person counts as read.
  useEffect(() => {
    if (open) setSeenFromPeer(fromPeer);
  }, [fromPeer, open]);

  const latestFromPeer = messages.findLast((m) => m.sender !== role) ?? null;

  return {
    messages,
    canSend,
    open,
    setOpen,
    unread: open ? 0 : Math.max(0, fromPeer - seenFromPeer),
    latestFromPeer,
    send,
    retry,
    files,
    canUpload,
    uploads,
  };
}

export type ConsultationChat = ReturnType<typeof useConsultationChat>;
