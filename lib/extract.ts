// Ανάγνωση λογαριασμού ρεύματος με το Gemini.
// Χωρίς εξαρτήσεις από το Next.js, ώστε να το χρησιμοποιεί αυτούσιο και το
// script μετρήσεων (Βήμα 7). Τρέχει ΜΟΝΟ στον server: διαβάζει το GEMINI_API_KEY.

import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { BillFields } from "./fields";

// Γρήγορο και φθηνό, χωρίς thinking: στους 3 λογαριασμούς έβγαλε 3/3 σε 1–5 δευτ.
// Τα gemini-2.5-* δεν δίνονται πλέον σε νέους χρήστες (404).
// Αλλάζει χωρίς deploy κώδικα με τη μεταβλητή GEMINI_MODEL.
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
// Αν το κύριο είναι υπερφορτωμένο (503). Κι αυτό έβγαλε σωστά πεδία στη δοκιμή.
export const FALLBACK_MODEL = "gemini-3.1-flash-lite";

// Παροδικά σφάλματα: αξίζει νέα προσπάθεια. Τα 4xx (π.χ. 429, 400) όχι.
const RETRYABLE = new Set([500, 502, 503, 504]);

// Ένα σχήμα, δύο χρήσεις: (α) γίνεται JSON Schema και λέει στο Gemini τι
// ακριβώς να επιστρέψει (structured output), (β) ελέγχει την απάντηση πριν
// φτάσει στη φόρμα. Τα describe() είναι οδηγίες προς το μοντέλο ανά πεδίο.
export const ExtractionSchema = z.object({
  isBill: z
    .boolean()
    .describe(
      "true only if the document is a Greek electricity bill (λογαριασμός ρεύματος). Otherwise false and every other field empty.",
    ),
  fullName: z
    .string()
    .describe(
      "Account holder's full name, exactly as printed, same word order (surname first if printed so). No titles.",
    ),
  address: z
    .string()
    .describe(
      "Street name and number of the SUPPLY address (διεύθυνση παροχής / ακινήτου / κατανάλωσης). Not the mailing address. No postal code, no city.",
    ),
  postalCode: z
    .string()
    .describe("Postal code (ΤΚ) of the supply address: 5 digits."),
  city: z
    .string()
    .describe(
      "City or area of the supply address, in the nominative case as it would be written on a form (e.g. ΠΑΤΡΑ, not ΠΑΤΡΩΝ). Abbreviations kept as printed (e.g. ΑΓ.ΑΝΑΡΓΥΡΟΙ).",
    ),
  supplyNumber: z
    .string()
    .describe(
      "Αριθμός παροχής (HEDNO/ΔΕΔΔΗΕ supply number), 11 or 12 digits, e.g. '1 23456789-01 2'. Copy exactly as printed, separators included.",
    ),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

// Το $schema του Zod δεν χρειάζεται στο Gemini.
const { $schema: _unused, ...responseJsonSchema } =
  z.toJSONSchema(ExtractionSchema);
void _unused;

const SYSTEM_INSTRUCTION = `You extract customer data from Greek electricity bills (ΔΕΗ, nrg, Protergia, Heron, Elpedison and others). The document may be a scan or a phone photo.

Rules:
- The bill can show two addresses: the supply address (διεύθυνση παροχής, where the electricity is consumed) and a mailing address (διεύθυνση αποστολής / αλληλογραφίας). Always return the SUPPLY address, its postal code and its city. Use the only address shown if there is just one.
- The supply number (αριθμός παροχής) is NOT the meter number (αριθμός μετρητή), the account or invoice number (αριθμός λογαριασμού / Α/Α), the contract or customer number (αριθμός σύμβασης / πελάτη) or the payment code (κωδικός ηλεκτρονικής πληρωμής, RF...).
- Copy values as printed. Do not translate, expand abbreviations, reorder names or reformat numbers. Only exception: write the city in the nominative case (ΠΑΤΡΑ, not ΠΑΤΡΩΝ).
- If a value is not on the document or is unreadable, return an empty string. Never guess.
- If the document is not an electricity bill, set isBill to false and leave every field empty.`;

// Ελέγχουμε το πραγματικό περιεχόμενο, όχι μόνο το Content-Type του browser.
export function sniffMimeType(bytes: Uint8Array): string | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "application/pdf"; // %PDF
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  return null;
}

export type ExtractResult = {
  extraction: Extraction;
  model: string; // αυτό που ζητήσαμε και τελικά απάντησε
  modelVersion: string; // αυτό που δηλώνει η Google ότι έτρεξε (μπορεί να δρομολογεί αλλού)
  attempts: number;
  ms: number; // συνολικός χρόνος, μαζί με τις επαναλήψεις
  usage: {
    inputTokens: number;
    outputTokens: number; // απάντηση + thinking: χρεώνονται και τα δύο ως output
    thinkingTokens: number;
  };
};

export class ExtractError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let client: GoogleGenAI | null = null;

function callGemini(
  model: string,
  bytes: Uint8Array,
  mimeType: string,
  signal?: AbortSignal,
  timeoutMs = 15_000,
) {
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType,
              data: Buffer.from(bytes).toString("base64"),
            },
          },
          { text: "Extract the fields from this bill." },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema,
      temperature: 0,
      abortSignal: signal,
      // Ανά προσπάθεια. Το Flash-Lite απαντά σε 1–5 δευτ.· μοντέλα με thinking
      // θέλουν περισσότερο (το script μετρήσεων δίνει 60 δευτ.).
      httpOptions: { timeout: timeoutMs },
    },
  });
}

function toExtractError(err: unknown): ExtractError {
  const status = (err as { status?: number }).status;
  if (status === 429) {
    return new ExtractError(
      "Το όριο κλήσεων του Gemini εξαντλήθηκε. Δοκίμασε σε λίγο.",
      429,
    );
  }
  if (status === 504 || (err as Error).name === "AbortError") {
    return new ExtractError("Το AI άργησε να απαντήσει. Δοκίμασε ξανά.", 504);
  }
  console.error("Gemini call failed:", err);
  return new ExtractError("Η υπηρεσία AI δεν απάντησε.", 502);
}

export async function extractBill(
  bytes: Uint8Array,
  mimeType: string,
  options: { model?: string; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<ExtractResult> {
  if (!process.env.GEMINI_API_KEY) {
    throw new ExtractError("Λείπει το GEMINI_API_KEY στον server.", 500);
  }
  const primary = options.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL;
  // Χωρίς options.model (εφαρμογή): 2 προσπάθειες στο κύριο, 1 στο εφεδρικό.
  // Με options.model (μετρήσεις): μόνο αυτό το μοντέλο, για καθαρή σύγκριση.
  const plan = options.model
    ? [primary, primary]
    : [primary, primary, process.env.GEMINI_FALLBACK_MODEL ?? FALLBACK_MODEL];

  const started = performance.now();
  let response;
  let model = primary;
  let attempts = 0;
  for (const candidate of plan) {
    model = candidate;
    attempts++;
    try {
      response = await callGemini(
        candidate,
        bytes,
        mimeType,
        options.signal,
        options.timeoutMs,
      );
      break;
    } catch (err) {
      const status = (err as { status?: number }).status;
      const aborted = options.signal?.aborted;
      const last = attempts === plan.length;
      if (aborted || last || !RETRYABLE.has(status ?? 0)) {
        throw toExtractError(err);
      }
      console.warn(`Gemini ${candidate} ${status}, retrying…`);
      await new Promise((r) => setTimeout(r, 500 * attempts));
    }
  }
  if (!response) throw new ExtractError("Η υπηρεσία AI δεν απάντησε.", 502);
  const ms = Math.round(performance.now() - started);

  let extraction: Extraction;
  try {
    extraction = ExtractionSchema.parse(JSON.parse(response.text ?? ""));
  } catch (err) {
    console.error("Invalid Gemini response:", response.text, err);
    throw new ExtractError("Το AI έδωσε απάντηση που δεν διαβάζεται.", 502);
  }

  const u = response.usageMetadata;
  const thinkingTokens = u?.thoughtsTokenCount ?? 0;
  return {
    extraction,
    model,
    modelVersion: response.modelVersion ?? model,
    attempts,
    ms,
    usage: {
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: (u?.candidatesTokenCount ?? 0) + thinkingTokens,
      thinkingTokens,
    },
  };
}

export function toFields(e: Extraction): BillFields {
  const { fullName, address, postalCode, city, supplyNumber } = e;
  return { fullName, address, postalCode, city, supplyNumber };
}
