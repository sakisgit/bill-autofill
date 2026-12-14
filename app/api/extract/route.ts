// Δέχεται τον λογαριασμό, τον στέλνει στο κύριο μοντέλο (Gemini) ή στο εφεδρικό
// (Claude) και επιστρέφει τα 5 πεδία.
// Το κλειδί μένει εδώ, στον server: ο browser δεν το βλέπει ποτέ.

import {
  ExtractError,
  extractBill,
  sniffMimeType,
  toFields,
} from "@/lib/extract";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/upload";

// Στο Vercel: περιθώριο για αργή απάντηση του μοντέλου.
export const maxDuration = 60;

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return Response.json({ error: "Δεν στάλθηκε αρχείο." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json(
      { error: `Το αρχείο είναι μεγαλύτερο από ${MAX_UPLOAD_LABEL}.` },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = sniffMimeType(bytes);
  if (!mimeType) {
    return Response.json(
      { error: "Δεκτά αρχεία: PDF, JPG, PNG." },
      { status: 415 },
    );
  }

  try {
    const result = await extractBill(bytes, mimeType, {
      signal: request.signal,
    });
    if (!result.extraction.isBill) {
      return Response.json(
        { error: "Το αρχείο δεν μοιάζει με λογαριασμό ρεύματος." },
        { status: 422 },
      );
    }
    const { model, attempts, ms, usage } = result;
    return Response.json({
      fields: toFields(result.extraction),
      meta: { model, attempts, ms, ...usage },
    });
  } catch (err) {
    if (err instanceof ExtractError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
