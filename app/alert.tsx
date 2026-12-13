// Ένα κοινό σχήμα για όλα τα μηνύματα της εφαρμογής: εικονίδιο, τίτλος,
// σύντομη εξήγηση και, όπου χρειάζεται, μια ενέργεια (π.χ. «Δοκίμασε ξανά»).
// Το χρώμα δεν είναι το μόνο σήμα: κάθε τόνος έχει και δικό του εικονίδιο.

type Tone = "info" | "success" | "warning" | "error";

const TONES: Record<
  Tone,
  { box: string; icon: string; title: string; text: string }
> = {
  info: {
    box: "border-blue-200 bg-blue-50",
    icon: "text-blue-600",
    title: "text-blue-950",
    text: "text-blue-900/80",
  },
  success: {
    box: "border-emerald-200 bg-emerald-50",
    icon: "text-emerald-600",
    title: "text-emerald-950",
    text: "text-emerald-900/80",
  },
  warning: {
    box: "border-amber-200 bg-amber-50",
    icon: "text-amber-600",
    title: "text-amber-950",
    text: "text-amber-900/80",
  },
  error: {
    box: "border-red-200 bg-red-50",
    icon: "text-red-600",
    title: "text-red-950",
    text: "text-red-900/80",
  },
};

export function Alert({
  tone,
  title,
  children,
  action,
  busy = false,
}: {
  tone: Tone;
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  busy?: boolean; // αντί για εικονίδιο, ένδειξη ότι κάτι τρέχει
}) {
  const t = TONES[tone];
  return (
    <div
      // Τα σφάλματα διαβάζονται αμέσως από τους screen readers· τα υπόλοιπα ευγενικά.
      role={tone === "error" ? "alert" : "status"}
      className={`flex gap-3 rounded-lg border p-3 ${t.box}`}
    >
      <span className={`mt-px shrink-0 ${t.icon}`}>
        {busy ? (
          <span className="block size-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <AlertIcon tone={tone} />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${t.title}`}>{title}</p>
        {children && (
          <div className={`mt-0.5 text-sm ${t.text}`}>{children}</div>
        )}
        {action && <div className="mt-2.5 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

// Κουμπί μέσα σε μήνυμα: λευκό, με το περίγραμμα του τόνου.
export function AlertButton({
  tone,
  onClick,
  children,
}: {
  tone: Tone;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const border = {
    info: "border-blue-300 text-blue-900 hover:bg-blue-100",
    success: "border-emerald-300 text-emerald-900 hover:bg-emerald-100",
    warning: "border-amber-300 text-amber-900 hover:bg-amber-100",
    error: "border-red-300 text-red-900 hover:bg-red-100",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border bg-white px-3 py-1.5 text-sm font-medium shadow-sm ${border}`}
    >
      {children}
    </button>
  );
}

export function AlertIcon({
  tone,
  className = "size-5",
}: {
  tone: Tone;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {tone === "success" && (
        <>
          <circle cx="10" cy="10" r="7.5" />
          <path d="m6.8 10.3 2.2 2.2 4.3-4.6" />
        </>
      )}
      {tone === "warning" && (
        <>
          <path d="M8.6 3.4 2.2 14.6a1.6 1.6 0 0 0 1.4 2.4h12.8a1.6 1.6 0 0 0 1.4-2.4L11.4 3.4a1.6 1.6 0 0 0-2.8 0Z" />
          <path d="M10 7.6v3.6" />
          <path d="M10 14h.01" strokeWidth={2.2} />
        </>
      )}
      {tone === "error" && (
        <>
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 6.4v4.2" />
          <path d="M10 13.6h.01" strokeWidth={2.2} />
        </>
      )}
      {tone === "info" && (
        <>
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 9.2v4.4" />
          <path d="M10 6.4h.01" strokeWidth={2.2} />
        </>
      )}
    </svg>
  );
}
