"use client";

import { useEffect, useRef, useState } from "react";
import {
  type BillFields,
  EMPTY_FIELDS,
  FIELD_LABELS,
  FIELD_ORDER,
  digitsOnly,
  fieldWarning,
} from "@/lib/fields";

const ACCEPT = "application/pdf,image/jpeg,image/png";
const ACCEPTED_TYPES = ACCEPT.split(",");

type Status = "idle" | "loading" | "done" | "error";

export default function BillForm() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<BillFields>(EMPTY_FIELDS);
  const [elapsed, setElapsed] = useState(0);
  const [submitted, setSubmitted] = useState<BillFields | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  // Μετρητής δευτερολέπτων όσο περιμένουμε, ώστε ο χρήστης να βλέπει ότι δεν κόλλησε.
  useEffect(() => {
    if (status !== "loading") return;
    const started = Date.now();
    const id = setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      250,
    );
    return () => clearInterval(id);
  }, [status]);

  // Αποδέσμευση της προεπισκόπησης όταν αλλάζει αρχείο.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function extract(f: File) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("loading");
    setError(null);
    setElapsed(0);

    try {
      const body = new FormData();
      body.append("file", f);
      const res = await fetch("/api/extract", {
        method: "POST",
        body,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.fields) {
        throw new Error(data?.error ?? `Σφάλμα διακομιστή (${res.status}).`);
      }
      setFields({ ...EMPTY_FIELDS, ...data.fields });
      setStatus("done");
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Άγνωστο σφάλμα.");
      setStatus("error");
    }
  }

  function selectFile(f: File | undefined) {
    if (!f) return;
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setError("Δεκτά αρχεία: PDF, JPG, PNG.");
      setStatus("error");
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setFields(EMPTY_FIELDS);
    setSubmitted(null);
    extract(f);
  }

  function reset() {
    abortRef.current?.abort();
    setFile(null);
    setPreviewUrl(null);
    setFields(EMPTY_FIELDS);
    setStatus("idle");
    setError(null);
    setSubmitted(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Κανονικοποίηση πριν την αποθήκευση: ο αριθμός παροχής και ο ΤΚ μόνο με ψηφία.
    setSubmitted({
      fullName: fields.fullName.trim(),
      address: fields.address.trim(),
      postalCode: digitsOnly(fields.postalCode),
      city: fields.city.trim(),
      supplyNumber: digitsOnly(fields.supplyNumber),
    });
  }

  const loading = status === "loading";
  const showWarnings = status === "done";
  const warningCount = showWarnings
    ? FIELD_ORDER.filter((k) => fieldWarning(k, fields[k])).length
    : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Αριστερά: ο λογαριασμός */}
      <section className="flex flex-col gap-3">
        {!file ? (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              selectFile(e.dataTransfer.files[0]);
            }}
            className={`flex h-[70vh] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center ${
              dragOver
                ? "border-blue-500 bg-blue-50"
                : "border-zinc-300 bg-zinc-50 hover:border-zinc-400"
            }`}
          >
            <span className="font-medium">Επίλεξε ή σύρε εδώ τον λογαριασμό</span>
            <span className="text-sm text-zinc-500">PDF, JPG ή PNG</span>
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(e) => {
                selectFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-zinc-600" title={file.name}>
                {file.name}
              </span>
              <button
                type="button"
                onClick={reset}
                className="shrink-0 rounded border border-zinc-300 px-3 py-1 hover:bg-zinc-100"
              >
                Άλλο αρχείο
              </button>
            </div>
            {previewUrl &&
              (file.type === "application/pdf" ? (
                <iframe
                  src={previewUrl}
                  title="Προεπισκόπηση λογαριασμού"
                  className="h-[70vh] w-full rounded-lg border border-zinc-300"
                />
              ) : (
                <div className="h-[70vh] overflow-auto rounded-lg border border-zinc-300">
                  {/* eslint-disable-next-line @next/next/no-img-element -- τοπικό blob, όχι εικόνα από server */}
                  <img src={previewUrl} alt="Προεπισκόπηση λογαριασμού" className="w-full" />
                </div>
              ))}
          </>
        )}
      </section>

      {/* Δεξιά: η φόρμα */}
      <section>
        <StatusBanner
          status={status}
          error={error}
          elapsed={elapsed}
          warningCount={warningCount}
          onRetry={file ? () => extract(file) : undefined}
        />

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          {FIELD_ORDER.map((key) => {
            const warning = showWarnings ? fieldWarning(key, fields[key]) : null;
            return (
              <div key={key}>
                <label htmlFor={key} className="mb-1 block text-sm font-medium">
                  {FIELD_LABELS[key]}
                </label>
                <input
                  id={key}
                  value={fields[key]}
                  onChange={(e) => {
                    setFields({ ...fields, [key]: e.target.value });
                    setSubmitted(null);
                  }}
                  disabled={loading}
                  required
                  inputMode={key === "postalCode" ? "numeric" : undefined}
                  aria-invalid={warning ? true : undefined}
                  aria-describedby={warning ? `${key}-warning` : undefined}
                  className={`w-full rounded border px-3 py-2 disabled:bg-zinc-100 ${
                    warning
                      ? "border-amber-500 bg-amber-50"
                      : "border-zinc-300"
                  }`}
                />
                {warning && (
                  <p id={`${key}-warning`} className="mt-1 text-sm text-amber-700">
                    ⚠ {warning}
                  </p>
                )}
              </div>
            );
          })}

          <button
            type="submit"
            disabled={loading}
            className="rounded bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:bg-zinc-400"
          >
            Υποβολή
          </button>
        </form>

        {submitted && (
          <div className="mt-4 rounded border border-green-300 bg-green-50 p-4 text-sm">
            <p className="font-medium text-green-800">✓ Τα στοιχεία υποβλήθηκαν.</p>
            <pre className="mt-2 overflow-auto text-xs">
              {JSON.stringify(submitted, null, 2)}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}

function StatusBanner({
  status,
  error,
  elapsed,
  warningCount,
  onRetry,
}: {
  status: Status;
  error: string | null;
  elapsed: number;
  warningCount: number;
  onRetry?: () => void;
}) {
  if (status === "idle") {
    return (
      <p className="rounded border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-600">
        Ανέβασε έναν λογαριασμό για να συμπληρωθεί η φόρμα. Μπορείς και να τη
        συμπληρώσεις με το χέρι.
      </p>
    );
  }
  if (status === "loading") {
    return (
      <p
        role="status"
        className="flex items-center gap-2 rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800"
      >
        <span className="size-4 animate-spin rounded-full border-2 border-blue-300 border-t-blue-700" />
        Διαβάζω τον λογαριασμό… {elapsed} δευτ. (συνήθως 5–15)
      </p>
    );
  }
  if (status === "error") {
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-2 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
      >
        <span>{error} Μπορείς να συμπληρώσεις τη φόρμα με το χέρι.</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded border border-red-300 px-3 py-1 hover:bg-red-100"
          >
            Ξανά
          </button>
        )}
      </div>
    );
  }
  return (
    <p
      role="status"
      className={`rounded border p-3 text-sm ${
        warningCount
          ? "border-amber-300 bg-amber-50 text-amber-800"
          : "border-green-300 bg-green-50 text-green-800"
      }`}
    >
      {warningCount
        ? `Η φόρμα συμπληρώθηκε. ${warningCount === 1 ? "1 πεδίο θέλει" : `${warningCount} πεδία θέλουν`} έλεγχο (⚠). Σύγκρινε με τον λογαριασμό αριστερά.`
        : "Η φόρμα συμπληρώθηκε. Σύγκρινε με τον λογαριασμό αριστερά πριν την υποβολή."}
    </p>
  );
}
