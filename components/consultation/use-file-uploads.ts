"use client";

import { useCallback, useRef, useState } from "react";
import type { FileInfo } from "@/lib/consultation/files";
import { prepareUpload, uploadFile } from "@/lib/consultation/prepare-upload";

/** A file on its way up: being prepared (photos are shrunk), uploading, or failed. */
export type PendingUpload = {
  clientId: string;
  name: string;
  state: "preparing" | "uploading" | "failed";
  /** 0–1 while uploading. */
  progress: number;
  message?: string;
  /** The prepared file (and preview), kept so a failed upload can be retried with the same clientId (saved once). */
  ready?: { file: File; thumbnail?: File };
};

/**
 * Uploads to a consultation's files, one after another. `onUploaded` gets each saved file.
 * Nothing is kept in browser storage, and nothing is logged.
 */
export function useFileUploads(bookingId: string, onUploaded: (file: FileInfo) => void) {
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const uploaded = useRef(onUploaded);
  uploaded.current = onUploaded;
  const queue = useRef(Promise.resolve());

  const update = useCallback((clientId: string, change: Partial<PendingUpload>) => {
    setUploads((current) => current.map((upload) => (upload.clientId === clientId ? { ...upload, ...change } : upload)));
  }, []);

  const send = useCallback(
    async (clientId: string, ready: { file: File; thumbnail?: File }) => {
      update(clientId, { state: "uploading", progress: 0, message: undefined, ready });
      const result = await uploadFile(bookingId, ready, clientId, (progress) => update(clientId, { progress }));
      if (result.ok) {
        setUploads((current) => current.filter((upload) => upload.clientId !== clientId));
        uploaded.current(result.file);
      } else {
        update(clientId, { state: "failed", message: result.message });
      }
    },
    [bookingId, update],
  );

  const add = useCallback(
    (picked: File[]) => {
      for (const original of picked) {
        const clientId = crypto.randomUUID();
        setUploads((current) => [...current, { clientId, name: original.name, state: "preparing", progress: 0 }]);
        queue.current = queue.current.then(async () => {
          const prepared = await prepareUpload(original);
          if (!prepared.ok) return update(clientId, { state: "failed", message: prepared.message });
          await send(clientId, { file: prepared.file, thumbnail: prepared.thumbnail });
        });
      }
    },
    [send, update],
  );

  const retry = useCallback(
    (clientId: string) => {
      const upload = uploads.find((u) => u.clientId === clientId);
      if (!upload?.ready) return;
      const ready = upload.ready;
      queue.current = queue.current.then(() => send(clientId, ready));
    },
    [send, uploads],
  );

  const dismiss = useCallback((clientId: string) => setUploads((current) => current.filter((u) => u.clientId !== clientId)), []);

  return { uploads, add, retry, dismiss };
}
