"use client";

import { useState } from "react";

type TypeToConfirmDeleteDialogProps = {
  title: string;
  description: string;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function TypeToConfirmDeleteDialog({
  title,
  description,
  isDeleting,
  onCancel,
  onConfirm,
}: TypeToConfirmDeleteDialogProps) {
  const [confirmation, setConfirmation] = useState("");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-description"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 id="delete-dialog-title" className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        <p id="delete-dialog-description" className="mt-2 text-sm leading-6 text-slate-600">
          {description}
        </p>
        <label htmlFor="delete-confirmation" className="mt-5 block text-sm font-medium text-slate-700">
          Type <code className="rounded bg-slate-100 px-1.5 py-0.5">delete</code> to confirm
        </label>
        <input
          id="delete-confirmation"
          autoFocus
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          disabled={isDeleting}
          className="mt-2 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
        />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmation !== "delete" || isDeleting}
            className="h-10 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDeleting ? "Deleting..." : "Delete permanently"}
          </button>
        </div>
      </section>
    </div>
  );
}
