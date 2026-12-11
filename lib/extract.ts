// Ανάγνωση λογαριασμού ρεύματος με γλωσσικό μοντέλο: Gemini (Google) ή Claude
// (Anthropic). Ο πάροχος βγαίνει από το όνομα του μοντέλου («claude-…» → Claude,
// αλλιώς Gemini). Ίδιο σχήμα, ίδιες οδηγίες και ίδιος έλεγχος για όλα.
// Χωρίς εξαρτήσεις από το Next.js, ώστε να το χρησιμοποιεί αυτούσιο και το
// script μετρήσεων. Τρέχει ΜΟΝΟ στον server: διαβάζει τα κλειδιά API.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import type { BillFields } from "./fields";

// Γρήγορο και φθηνό, χωρίς thinking: στους 3 λογαριασμούς έβγαλε 3/3 σε 1–5 δευτ.
// Τα gemini-2.5-* δεν δίνονται πλέον σε νέους χρήστες (404).
// Αλλάζει χωρίς αλλαγή κώδικα με τη μεταβλητή AI_MODEL.
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
// Αν το κύριο είναι υπερφορτωμένο (503). Κι αυτό έβγαλε σωστά πεδία στη δοκιμή.
// Μπορεί να είναι και μοντέλο άλλης εταιρείας (AI_FALLBACK_MODEL=claude-haiku-5-5).
export const FALLBACK_MODEL = "gemini-3.1-flash-lite";

// Παροδικά σφάλματα: αξίζει νέα προσπάθεια. Τα 4xx (π.χ. 429, 400) όχι.
// 529 = «overloaded» της Anthropic (αντίστοιχο του 503 της Google).
const RETRYABLE = new Set([500, 502, 503, 504, 529]);

const isClaude = (model: string) => model.startsWith("claude-");
const providerOf = (model: string) => (isClaude(model) ? "Claude" : "Gemini");
const keyOf = (model: string) =>
  isClaude(model) ? "ANTHROPIC_API_KEY" : "GEMINI_API_KEY";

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
    .describe(
      "Postal code (ΤΚ) of the supply address, from the same line or box as the supply street: 5 digits.",
    ),
  city: z
    .string()
    .describe(
      "City or area of the supply address, from the same line or box as the supply street (never from the envelope recipient block), in the nominative case as it would be written on a form (e.g. ΠΑΤΡΑ, not ΠΑΤΡΩΝ). Abbreviations kept as printed (e.g. ΑΓ.ΑΝΑΡΓΥΡΟΙ).",
    ),
  supplyNumber: z
    .string()
    .describe(
      "Αριθμός παροχής (HEDNO/ΔΕΔΔΗΕ supply number), 11 or 12 digits, e.g. '1 23456789-01 2'. Copy exactly as printed, separators included.",
    ),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

// Το $schema του Zod δεν χρειάζεται στο Gemini. (Το Claude παίρνει το σχήμα
// μέσω zodOutputFormat, από το ίδιο ExtractionSchema.)
const { $schema: _unused, ...responseJsonSchema } =
  z.toJSONSchema(ExtractionSchema);
void _unused;

const SYSTEM_INSTRUCTION = `You extract customer data from Greek electricity bills (ΔΕΗ, nrg, Protergia, Heron, Elpedison and others). The document may be a scan or a phone photo.

Rules:
- The bill can show two addresses: the supply address (διεύθυνση παροχής, where the electricity is consumed) and a mailing address (διεύθυνση αποστολής / αλληλογραφίας). Always return the SUPPLY address, its postal code and its city. Use the only address shown if there is just one.
- Take the postal code and the city from the supply address itself (the same line or box as the supply street). Never take them from the recipient block printed for the envelope, even when the street is the same: the city there can differ.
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
  modelVersion: string; // αυτό που δηλώνει ο πάροχος ότι έτρεξε (μπορεί να δρομολογεί αλλού)
  attempts: number;
  ms: number; // συνολικός χρόνος, μαζί με τις επαναλήψεις
  usage: {
    inputTokens: number;
    outputTokens: number; // απάντηση + thinking: χρεώνονται και τα δύο ως output
    thinkingTokens: number | null; // null: ο πάροχος δεν τα δίνει χωριστά (Claude)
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

// Ό,τι χρειαζόμαστε από την απάντηση, ίδιο για τους δύο παρόχους.
type RawResponse = {
  text: string;
  modelVersion: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number | null;
};

type CallOptions = {
  signal?: AbortSignal;
  timeoutMs: number;
  thinkingLevel?: ThinkingLevel;
};

let gemini: GoogleGenAI | null = null;

async function callGemini(
  model: string,
  bytes: Uint8Array,
  mimeType: string,
  { signal, timeoutMs, thinkingLevel }: CallOptions,
): Promise<RawResponse> {
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = await gemini.models.generateContent({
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
      ...(thinkingLevel && { thinkingConfig: { thinkingLevel } }),
      abortSignal: signal,
      // Ανά προσπάθεια. Το Flash-Lite απαντά σε 1–5 δευτ.· μοντέλα με thinking
      // θέλουν περισσότερο (το script μετρήσεων δίνει 60 δευτ.).
      httpOptions: { timeout: timeoutMs },
    },
  });
  const u = response.usageMetadata;
  const thinkingTokens = u?.thoughtsTokenCount ?? 0;
  return {
    text: response.text ?? "",
    modelVersion: response.modelVersion ?? model,
    inputTokens: u?.promptTokenCount ?? 0,
    outputTokens: (u?.candidatesTokenCount ?? 0) + thinkingTokens,
    thinkingTokens,
  };
}

let anthropic: Anthropic | null = null;

async function callClaude(
  model: string,
  bytes: Uint8Array,
  mimeType: string,
  { signal, timeoutMs }: CallOptions,
): Promise<RawResponse> {
  // maxRetries 0: τις επαναλήψεις και το εφεδρικό τα κάνει το extractBill,
  // ίδια για τους δύο παρόχους.
  anthropic ??= new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    maxRetries: 0,
  });
  const data = Buffer.from(bytes).toString("base64");
  const file =
    mimeType === "application/pdf"
      ? ({
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data },
        } as const)
      : ({
          type: "image",
          source: {
            type: "base64",
            media_type: mimeType as "image/jpeg" | "image/png",
            data,
          },
        } as const);
  const response = await anthropic.messages.create(
    {
      model,
      // Η απάντηση είναι ~100 tokens· το περιθώριο είναι για το thinking.
      max_tokens: 4000,
      system: SYSTEM_INSTRUCTION,
      messages: [
        {
          role: "user",
          content: [file, { type: "text", text: "Extract the fields from this bill." }],
        },
      ],
      // Structured output από το ίδιο Zod σχήμα. Effort low: απλή εξαγωγή,
      // λίγο thinking, πιο γρήγορη και φθηνότερη απάντηση.
      output_config: {
        format: zodOutputFormat(ExtractionSchema),
        effort: "low",
      },
    },
    { signal, timeout: timeoutMs },
  );
  if (response.stop_reason === "refusal") {
    throw new ExtractError("Το AI αρνήθηκε να διαβάσει το αρχείο.", 422);
  }
  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  return {
    text,
    modelVersion: response.model,
    inputTokens: response.usage.input_tokens,
    // Στο Claude τα output_tokens περιλαμβάνουν ήδη το thinking.
    outputTokens: response.usage.output_tokens,
    thinkingTokens: null,
  };
}

function toExtractError(err: unknown, model: string): ExtractError {
  if (err instanceof ExtractError) return err;
  const status = (err as { status?: number }).status;
  if (status === 429) {
    return new ExtractError(
      "Το όριο κλήσεων του AI εξαντλήθηκε. Δοκίμασε σε λίγο.",
      429,
    );
  }
  if (
    status === 504 ||
    (err as Error).name === "AbortError" ||
    err instanceof Anthropic.APIConnectionTimeoutError ||
    err instanceof Anthropic.APIUserAbortError
  ) {
    return new ExtractError("Το AI άργησε να απαντήσει. Δοκίμασε ξανά.", 504);
  }
  console.error(`${providerOf(model)} call failed:`, err);
  return new ExtractError("Η υπηρεσία AI δεν απάντησε.", 502);
}

export async function extractBill(
  bytes: Uint8Array,
  mimeType: string,
  options: {
    model?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
    thinkingLevel?: ThinkingLevel;
  } = {},
): Promise<ExtractResult> {
  const primary = options.model ?? process.env.AI_MODEL ?? DEFAULT_MODEL;
  // Χωρίς options.model (εφαρμογή): 2 προσπάθειες στο κύριο, 1 στο εφεδρικό.
  // Με options.model (μετρήσεις): μόνο αυτό το μοντέλο, για καθαρή σύγκριση.
  const plan = options.model
    ? [primary, primary]
    : [primary, primary, process.env.AI_FALLBACK_MODEL ?? FALLBACK_MODEL];
  // Το εφεδρικό το χρειαζόμαστε μόνο αν υπάρχει το κλειδί του.
  const usable = plan.filter((m) => process.env[keyOf(m)]);
  if (!usable.length) {
    throw new ExtractError(`Λείπει το ${keyOf(primary)} στον server.`, 500);
  }

  const callOptions: CallOptions = {
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? 15_000,
    thinkingLevel: options.thinkingLevel,
  };
  const started = performance.now();
  let response: RawResponse | undefined;
  let model = usable[0];
  let attempts = 0;
  for (const candidate of usable) {
    model = candidate;
    attempts++;
    try {
      response = isClaude(candidate)
        ? await callClaude(candidate, bytes, mimeType, callOptions)
        : await callGemini(candidate, bytes, mimeType, callOptions);
      break;
    } catch (err) {
      const status = (err as { status?: number }).status;
      const aborted = options.signal?.aborted;
      const last = attempts === usable.length;
      if (aborted || last || !RETRYABLE.has(status ?? 0)) {
        throw toExtractError(err, candidate);
      }
      console.warn(`${providerOf(candidate)} ${candidate} ${status}, retrying…`);
      await new Promise((r) => setTimeout(r, 500 * attempts));
    }
  }
  if (!response) throw new ExtractError("Η υπηρεσία AI δεν απάντησε.", 502);
  const ms = Math.round(performance.now() - started);

  let extraction: Extraction;
  try {
    extraction = ExtractionSchema.parse(JSON.parse(response.text));
  } catch (err) {
    console.error(`Invalid ${providerOf(model)} response:`, response.text, err);
    throw new ExtractError("Το AI έδωσε απάντηση που δεν διαβάζεται.", 502);
  }

  const { modelVersion, inputTokens, outputTokens, thinkingTokens } = response;
  return {
    extraction,
    model,
    modelVersion,
    attempts,
    ms,
    usage: { inputTokens, outputTokens, thinkingTokens },
  };
}

export function toFields(e: Extraction): BillFields {
  const { fullName, address, postalCode, city, supplyNumber } = e;
  return { fullName, address, postalCode, city, supplyNumber };
}
