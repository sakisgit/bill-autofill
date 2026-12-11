// ΠΡΟΣΩΡΙΝΟ STUB: επιστρέφει δοκιμαστικά στοιχεία ώστε να δουλεύει το UI.
// Στο Βήμα 5 εδώ μπαίνει η κλήση στο Gemini (το κλειδί μένει στον server).

import type { BillFields } from "@/lib/fields";

const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return Response.json({ error: "Δεν στάλθηκε αρχείο." }, { status: 400 });
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    return Response.json(
      { error: "Δεκτά αρχεία: PDF, JPG, PNG." },
      { status: 415 },
    );
  }
  if (file.size > MAX_BYTES) {
    return Response.json(
      { error: "Το αρχείο είναι μεγαλύτερο από 10 MB." },
      { status: 413 },
    );
  }

  // Προσομοίωση του χρόνου που θα κάνει το μοντέλο.
  await new Promise((resolve) => setTimeout(resolve, 2000));

  const fields: BillFields = {
    fullName: "ΔΟΚΙΜΑΣΤΙΚΟΣ ΠΕΛΑΤΗΣ",
    address: "ΜΑΚΕΔΟΝΙΑΣ 41",
    postalCode: "55134",
    city: "ΘΕΣΣΑΛΟΝΙΚΗ",
    supplyNumber: "221849307-02 5",
  };

  return Response.json({ fields });
}
