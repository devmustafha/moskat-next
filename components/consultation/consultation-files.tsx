"use client";

import { FileText, Paperclip, Trash2 } from "lucide-react";
import { type ChangeEvent, useId, useRef, useState } from "react";
import type { ConsultationRole } from "@/lib/consultation/access";
import { FILE_MAX_BYTES, type FileInfo, formatFileSize, isImage } from "@/lib/consultation/files";
import { FILE_ACCEPT, fileUrl, previewUrl, removeFile } from "@/lib/consultation/prepare-upload";
import { formatSlot } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type PendingUpload, useFileUploads } from "./use-file-uploads";

type ConsultationFilesProps = {
  bookingId: string;
  /** Whose page this is: their own files are "You" and can be removed while uploads are open. */
  viewer: ConsultationRole;
  /** The other person, e.g. "Dr Ada Okafor" or the patient's name. */
  peerName: string;
  timeZone: string;
  files: FileInfo[];
  /** Files can be added and removed now (lib/consultation/files.ts fileWindow). */
  canUpload: boolean;
};

/** Results and images shared with a consultation, on the patient's booking page and the doctor's consultation page. */
export function ConsultationFiles({ bookingId, viewer, peerName, timeZone, files: initial, canUpload }: ConsultationFilesProps) {
  const [files, setFiles] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const { uploads, add, retry, dismiss } = useFileUploads(bookingId, (file) =>
    setFiles((current) => (current.some((f) => f.id === file.id) ? current : [...current, file])),
  );
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    setProblem(null);
    add([...(event.target.files ?? [])]);
    event.target.value = "";
  };

  const onRemove = async (file: FileInfo) => {
    setProblem(null);
    const result = await removeFile(bookingId, file.id);
    if (result.ok) setFiles((current) => current.filter((f) => f.id !== file.id));
    else setProblem(result.message);
  };

  const images = files.filter((file) => isImage(file.type));
  const documents = files.filter((file) => !isImage(file.type));
  const who = (file: FileInfo) => (file.uploadedBy === viewer ? "You" : peerName);

  return (
    <div className="grid gap-5">
      <p className="text-small text-ink-muted">
        {canUpload
          ? `Share test results, scans or photos. Photos and PDFs up to ${formatFileSize(FILE_MAX_BYTES)}; only you and ${peerName} can see them.`
          : files.length === 0
            ? "No files were shared."
            : `Only you and ${peerName} can see these files.`}
      </p>

      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((file) => (
            <li key={file.id} className="grid content-start gap-1.5">
              <a href={fileUrl(bookingId, file.id)} target="_blank" rel="noopener" className="block overflow-hidden rounded-field border bg-surface">
                {/* A private file from our own endpoint (signed-in, never cached), not a CDN photo. */}
                <img src={previewUrl(bookingId, file.id)} alt={file.name} loading="lazy" className="aspect-4/3 w-full object-cover" />
              </a>
              <FileCaption file={file} who={who(file)} timeZone={timeZone} onRemove={canUpload && file.uploadedBy === viewer ? onRemove : undefined} />
            </li>
          ))}
        </ul>
      )}

      {documents.length > 0 && (
        <ul className="divide-y rounded-field border">
          {documents.map((file) => (
            <li key={file.id} className="flex items-center gap-3 p-3">
              <FileText aria-hidden="true" className="size-5 shrink-0 text-brand-700" strokeWidth={1.75} />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <a href={fileUrl(bookingId, file.id)} className="link truncate text-small font-medium">
                  {file.name}
                </a>
                <FileCaption file={file} who={who(file)} timeZone={timeZone} onRemove={canUpload && file.uploadedBy === viewer ? onRemove : undefined} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {uploads.length > 0 && (
        <ul className="grid gap-2" aria-live="polite">
          {uploads.map((upload) => (
            <UploadRow key={upload.clientId} upload={upload} onRetry={retry} onDismiss={dismiss} />
          ))}
        </ul>
      )}

      {problem && (
        <p role="alert" className="text-caption text-alert">
          {problem}
        </p>
      )}

      {canUpload && (
        <div>
          <input ref={input} id={inputId} type="file" accept={FILE_ACCEPT} multiple onChange={onPick} className="sr-only" />
          <label
            htmlFor={inputId}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 text-small font-medium transition-colors duration-200 ease-out-soft hover:bg-surface focus-within:outline-2"
          >
            <Paperclip aria-hidden="true" className="size-4" strokeWidth={2} />
            Add results or images
          </label>
        </div>
      )}
    </div>
  );
}

function FileCaption({ file, who, timeZone, onRemove }: { file: FileInfo; who: string; timeZone: string; onRemove?: (file: FileInfo) => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
      <span>
        {who} · {formatSlot(new Date(file.createdAt), timeZone)} · {formatFileSize(file.size)}
      </span>
      {onRemove &&
        (confirming ? (
          <span className="inline-flex gap-2">
            <button type="button" onClick={() => onRemove(file)} className="link text-alert">
              Yes, remove
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="link">
              Keep
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} aria-label={`Remove ${file.name}`} className="inline-flex items-center gap-1 link">
            <Trash2 aria-hidden="true" className="size-3.5" strokeWidth={2} />
            Remove
          </button>
        ))}
    </span>
  );
}

export function UploadRow({ upload, onRetry, onDismiss, tone = "light" }: { upload: PendingUpload; onRetry: (id: string) => void; onDismiss: (id: string) => void; tone?: "light" | "chat" }) {
  return (
    <li className={cn("grid gap-1.5 rounded-field p-3 text-caption", tone === "light" ? "bg-surface" : "bg-surface/80")}>
      <span className="flex items-center justify-between gap-3">
        <span className="truncate font-medium text-ink">{upload.name}</span>
        <span className={cn("shrink-0", upload.state === "failed" ? "text-alert" : "text-ink-muted")}>
          {upload.state === "preparing" ? "Preparing…" : upload.state === "uploading" ? `${Math.round(upload.progress * 100)}%` : "Not added"}
        </span>
      </span>
      {upload.state === "uploading" && (
        <span className="h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <span className="block h-full bg-brand-600 transition-[width]" style={{ width: `${Math.round(upload.progress * 100)}%` }} />
        </span>
      )}
      {upload.state === "failed" && (
        <span className="flex flex-wrap gap-x-3 text-ink-muted">
          <span className="text-alert">{upload.message}</span>
          {upload.ready && (
            <button type="button" onClick={() => onRetry(upload.clientId)} className="link">
              Retry
            </button>
          )}
          <button type="button" onClick={() => onDismiss(upload.clientId)} className="link">
            Dismiss
          </button>
        </span>
      )}
    </li>
  );
}
