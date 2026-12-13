"use client";

import { useEffect, useRef, useState } from "react";
import {
  type BillFields,
  EMPTY_FIELDS,
  FIELD_HINTS,
  FIELD_LABELS,
  FIELD_ORDER,
  digitsOnly,
  fieldWarning,
} from "@/lib/fields";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL, shrinkImage } from "@/lib/upload";
import { Alert, AlertButton, AlertIcon } from "./alert";

const ACCEPT = "application/pdf,image/jpeg,image/png";
const ACCEPTED_TYPES = ACCEPT.split(",");
// Πεδία με ψηφία: σε monospace γραμματοσειρά συγκρίνονται πιο εύκολα με τον λογαριασμό.
const MONO_FIELDS: (keyof BillFields)[] = ["postalCode", "supplyNumber"];

type Status = "idle" | "loading" | "done" | "error";

// Σφάλμα με την πληροφορία αν αξίζει νέα προσπάθεια με το ίδιο αρχείο.
// Όχι για λάθος τύπο, μεγάλο αρχείο ή «δεν είναι λογαριασμός»: εκεί θέλει άλλο αρχείο.
class UploadError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
const NOT_RETRYABLE = new Set([400, 413, 415, 422]);

export default function BillForm({ logo }: { logo: React.ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(true);
  const [fields, setFields] = useState<BillFields>(EMPTY_FIELDS);
  // Οι τιμές όπως τις διάβασε το μοντέλο: για να δείχνουμε τι διόρθωσε ο χρήστης.
  const [extracted, setExtracted] = useState<BillFields | null>(null);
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
      // Φωτογραφίες: σμίκρυνση στον browser (όριο Vercel ~4,5 MB). Αν αποτύχει,
      // στέλνουμε το αρχικό και αποφασίζει το όριο από κάτω.
      const upload = await shrinkImage(f).catch(() => f);
      if (upload.size > MAX_UPLOAD_BYTES) {
        throw new UploadError(
          `Το αρχείο είναι μεγαλύτερο από ${MAX_UPLOAD_LABEL}.` +
            (f.type === "application/pdf"
              ? " Δοκίμασε φωτογραφία ή σάρωση της πρώτης σελίδας."
              : ""),
          false,
        );
      }
      const body = new FormData();
      body.append("file", upload);
      const res = await fetch("/api/extract", {
        method: "POST",
        body,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.fields) {
        throw new UploadError(
          data?.error ?? `Σφάλμα διακομιστή (${res.status}).`,
          !NOT_RETRYABLE.has(res.status),
        );
      }
      const result = { ...EMPTY_FIELDS, ...data.fields };
      setFields(result);
      setExtracted(result);
      setStatus("done");
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Άγνωστο σφάλμα.");
      // Σφάλμα δικτύου (π.χ. χάθηκε η σύνδεση): αξίζει νέα προσπάθεια.
      setRetryable(e instanceof UploadError ? e.retryable : true);
      setStatus("error");
    }
  }

  function selectFile(f: File | undefined) {
    if (!f) return;
    if (!ACCEPTED_TYPES.includes(f.type)) {
      setError("Δεκτά αρχεία: PDF, JPG, PNG.");
      setRetryable(false);
      setStatus("error");
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setFields(EMPTY_FIELDS);
    setExtracted(null);
    setSubmitted(null);
    extract(f);
  }

  function reset() {
    abortRef.current?.abort();
    setFile(null);
    setPreviewUrl(null);
    setFields(EMPTY_FIELDS);
    setExtracted(null);
    setStatus("idle");
    setError(null);
    setSubmitted(null);
  }

  function setField(key: keyof BillFields, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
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

  // Σε ποιο βήμα είναι ο χρήστης: 1 ανέβασμα, 2 έλεγχος, 3 υποβλήθηκε.
  const step = submitted ? 3 : file ? 2 : 1;

  return (
    <>
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          {logo}
          <Stepper current={step} done={submitted !== null} />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <div className="grid items-start gap-6 lg:grid-cols-5">
          {/* Αριστερά: ο λογαριασμός */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm lg:col-span-3">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
              <h2 className="font-medium">Λογαριασμός</h2>
              {file && (
                <div className="flex min-w-0 items-center gap-3 text-sm">
                  <span className="truncate text-zinc-500" title={file.name}>
                    {file.name}
                  </span>
                  <button
                    type="button"
                    onClick={reset}
                    className="shrink-0 rounded-md border border-zinc-300 px-3 py-1 hover:bg-zinc-50"
                  >
                    Άλλο αρχείο
                  </button>
                </div>
              )}
            </div>

            <div className="h-[calc(100vh-9rem)] min-h-[28rem]">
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
                  className={`m-4 flex h-[calc(100%-2rem)] cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed text-center transition-colors ${
                    dragOver
                      ? "border-blue-500 bg-blue-50"
                      : "border-zinc-300 hover:border-zinc-400 hover:bg-zinc-50"
                  }`}
                >
                  <UploadIcon />
                  <span className="font-medium">
                    Σύρε εδώ τον λογαριασμό ή{" "}
                    <span className="text-blue-600 underline">
                      επίλεξε αρχείο
                    </span>
                  </span>
                  <span className="text-sm text-zinc-500">
                    PDF, JPG ή PNG · σάρωση ή φωτογραφία κινητού
                  </span>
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
              ) : previewUrl && file.type === "application/pdf" ? (
                <iframe
                  src={`${previewUrl}#navpanes=0&view=FitH`}
                  title="Προεπισκόπηση λογαριασμού"
                  className="h-full w-full"
                />
              ) : previewUrl ? (
                <div className="h-full overflow-auto bg-zinc-100">
                  {/* eslint-disable-next-line @next/next/no-img-element -- τοπικό blob, όχι εικόνα από server */}
                  <img
                    src={previewUrl}
                    alt="Προεπισκόπηση λογαριασμού"
                    className="mx-auto w-full max-w-3xl"
                  />
                </div>
              ) : null}
            </div>
          </section>

          {/* Δεξιά: η φόρμα */}
          <section className="rounded-xl border border-zinc-200 bg-white shadow-sm lg:sticky lg:top-6 lg:col-span-2">
            <div className="border-b border-zinc-200 px-4 py-3">
              <h2 className="font-medium">Στοιχεία σύμβασης</h2>
            </div>

            <div className="p-4">
              {submitted ? (
                <SubmittedSummary
                  data={submitted}
                  onEdit={() => setSubmitted(null)}
                  onNew={reset}
                />
              ) : (
                <>
                  <StatusBanner
                    status={status}
                    error={error}
                    elapsed={elapsed}
                    warningCount={warningCount}
                    onRetry={
                      file && retryable ? () => extract(file) : undefined
                    }
                    onNewFile={file ? reset : undefined}
                  />

                  <form
                    onSubmit={handleSubmit}
                    className={`flex flex-col gap-3 ${status === "idle" ? "" : "mt-4"}`}
                  >
                    {FIELD_ORDER.map((key) => {
                      const warning = showWarnings
                        ? fieldWarning(key, fields[key])
                        : null;
                      const original = extracted?.[key];
                      const edited =
                        original !== undefined && original !== fields[key];
                      return (
                        <div key={key}>
                          <div className="mb-1 flex items-baseline justify-between gap-2">
                            <label
                              htmlFor={key}
                              className="text-sm font-medium"
                            >
                              {FIELD_LABELS[key]}
                            </label>
                            {edited && (
                              <span className="text-xs text-zinc-500">
                                Διορθώθηκε ·{" "}
                                <button
                                  type="button"
                                  onClick={() => setField(key, original)}
                                  title={`Αρχική τιμή: ${original || "(κενό)"}`}
                                  className="underline hover:text-zinc-800"
                                >
                                  επαναφορά
                                </button>
                              </span>
                            )}
                          </div>

                          {loading ? (
                            <div className="h-[42px] animate-pulse rounded-md bg-zinc-100" />
                          ) : (
                            <input
                              id={key}
                              value={fields[key]}
                              onChange={(e) => setField(key, e.target.value)}
                              required
                              autoComplete="off"
                              inputMode={
                                key === "postalCode" ? "numeric" : undefined
                              }
                              aria-invalid={warning ? true : undefined}
                              aria-describedby={
                                warning || FIELD_HINTS[key]
                                  ? `${key}-help`
                                  : undefined
                              }
                              className={`w-full rounded-md border px-3 py-2 outline-none focus:ring-2 ${
                                MONO_FIELDS.includes(key)
                                  ? "font-mono tracking-wide"
                                  : ""
                              } ${
                                warning
                                  ? "border-amber-400 bg-amber-50 focus:ring-amber-200"
                                  : "border-zinc-300 focus:border-blue-500 focus:ring-blue-100"
                              }`}
                            />
                          )}

                          {(warning || FIELD_HINTS[key]) && (
                            <p
                              id={`${key}-help`}
                              className={`mt-1 flex items-start gap-1 text-xs ${warning ? "font-medium text-amber-800" : "text-zinc-500"}`}
                            >
                              {warning && (
                                <AlertIcon
                                  tone="warning"
                                  className="mt-px size-3.5 shrink-0 text-amber-600"
                                />
                              )}
                              <span>{warning || FIELD_HINTS[key]}</span>
                            </p>
                          )}
                        </div>
                      );
                    })}

                    <button
                      type="submit"
                      disabled={loading}
                      className="mt-1 rounded-md bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
                    >
                      Υποβολή
                    </button>
                  </form>
                </>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

const STEPS = ["Ανέβασε τον λογαριασμό", "Έλεγξε και διόρθωσε", "Υπόβαλε"];

function Stepper({ current, done }: { current: number; done: boolean }) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const complete = n < current || (done && n === current);
        const active = n === current && !done;
        return (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && (
              <span
                aria-hidden
                className={`h-px w-6 ${n <= current ? "bg-blue-600" : "bg-zinc-300"}`}
              />
            )}
            <span
              aria-current={active ? "step" : undefined}
              className="flex items-center gap-2"
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  complete
                    ? "bg-blue-600 text-white"
                    : active
                      ? "border-2 border-blue-600 text-blue-700"
                      : "border border-zinc-300 text-zinc-400"
                }`}
              >
                {complete ? "✓" : n}
              </span>
              <span
                className={`${active ? "font-medium text-zinc-900" : complete ? "text-zinc-700" : "text-zinc-400"} ${active ? "" : "hidden md:inline"}`}
              >
                {label}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StatusBanner({
  status,
  error,
  elapsed,
  warningCount,
  onRetry,
  onNewFile,
}: {
  status: Status;
  error: string | null;
  elapsed: number;
  warningCount: number;
  onRetry?: () => void;
  onNewFile?: () => void;
}) {
  if (status === "idle") return null;

  if (status === "loading") {
    return (
      <Alert tone="info" busy title="Διαβάζω τον λογαριασμό…">
        <span className="tabular-nums">{elapsed}</span> δευτ. · συνήθως 2–5
      </Alert>
    );
  }

  if (status === "error") {
    return (
      <Alert
        tone="error"
        title={
          onRetry
            ? "Η ανάγνωση δεν ολοκληρώθηκε"
            : "Αυτό το αρχείο δεν μπορεί να διαβαστεί"
        }
        action={
          (onRetry || onNewFile) && (
            <>
              {onRetry && (
                <AlertButton tone="error" onClick={onRetry}>
                  Δοκίμασε ξανά
                </AlertButton>
              )}
              {onNewFile && (
                <AlertButton tone="error" onClick={onNewFile}>
                  Άλλο αρχείο
                </AlertButton>
              )}
            </>
          )
        }
      >
        <p>{error}</p>
        <p className="mt-1">Μπορείς και να συμπληρώσεις τη φόρμα με το χέρι.</p>
      </Alert>
    );
  }

  if (warningCount) {
    return (
      <Alert
        tone="warning"
        title={
          warningCount === 1
            ? "1 πεδίο θέλει έλεγχο"
            : `${warningCount} πεδία θέλουν έλεγχο`
        }
      >
        Είναι σημειωμένα με πορτοκαλί. Σύγκρινέ τα με τον λογαριασμό πριν την
        υποβολή.
      </Alert>
    );
  }

  return (
    <Alert tone="success" title="Η φόρμα συμπληρώθηκε">
      Έλεγξε τα στοιχεία με τον λογαριασμό πριν την υποβολή.
    </Alert>
  );
}

function SubmittedSummary({
  data,
  onEdit,
  onNew,
}: {
  data: BillFields;
  onEdit: () => void;
  onNew: () => void;
}) {
  return (
    <div role="status">
      <Alert tone="success" title="Τα στοιχεία υποβλήθηκαν">
        Ο ΤΚ και ο αριθμός παροχής αποθηκεύτηκαν μόνο με ψηφία.
      </Alert>

      <dl className="mt-4 divide-y divide-zinc-100 text-sm">
        {FIELD_ORDER.map((key) => (
          <div key={key} className="flex justify-between gap-4 py-2.5">
            <dt className="text-zinc-500">{FIELD_LABELS[key]}</dt>
            <dd
              className={`text-right font-medium ${MONO_FIELDS.includes(key) ? "font-mono" : ""}`}
            >
              {data[key]}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex gap-3">
        <button
          type="button"
          onClick={onEdit}
          className="flex-1 rounded-md border border-zinc-300 px-4 py-2.5 font-medium hover:bg-zinc-50"
        >
          Επεξεργασία
        </button>
        <button
          type="button"
          onClick={onNew}
          className="flex-1 rounded-md bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700"
        >
          Νέος λογαριασμός
        </button>
      </div>
    </div>
  );
}

function UploadIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className="size-10 text-zinc-400"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
      />
    </svg>
  );
}
