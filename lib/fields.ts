// Τα 5 πεδία της φόρμας και οι γενικοί έλεγχοι που κάνουμε στις τιμές τους.
// Οι έλεγχοι δεν εξαρτώνται από τον πάροχο: ισχύουν για κάθε ελληνικό λογαριασμό.

export type BillFields = {
  fullName: string;
  address: string;
  postalCode: string;
  city: string;
  supplyNumber: string;
};

export const FIELD_LABELS: Record<keyof BillFields, string> = {
  fullName: "Ονοματεπώνυμο",
  address: "Διεύθυνση (οδός και αριθμός)",
  postalCode: "ΤΚ",
  city: "Πόλη / Περιοχή",
  supplyNumber: "Αριθμός παροχής",
};

// Σύντομη βοήθεια κάτω από κάθε πεδίο: πού να κοιτάξει ο χρήστης στον λογαριασμό.
export const FIELD_HINTS: Partial<Record<keyof BillFields, string>> = {
  fullName: "Του δικαιούχου του λογαριασμού.",
  address: "Της παροχής (του ακινήτου), όχι της αλληλογραφίας.",
  city: "Της διεύθυνσης παροχής.",
};

export const FIELD_ORDER: (keyof BillFields)[] = [
  "fullName",
  "address",
  "postalCode",
  "city",
  "supplyNumber",
];

export const EMPTY_FIELDS: BillFields = {
  fullName: "",
  address: "",
  postalCode: "",
  city: "",
  supplyNumber: "",
};

// Ο αριθμός παροχής του ΔΕΔΔΗΕ γράφεται διαφορετικά σε κάθε πάροχο:
//   ΔΕΗ        "1 00527419-03 6"  → 12 ψηφία
//   nrg        "1-07214837-09"    → 11 ψηφία (χωρίς το τελευταίο ψηφίο)
//   Protergia  "221849307-02 5"   → 12 ψηφία
// Δομή: 1 + 8 + 2 ψηφία, και προαιρετικά 1 ακόμα στο τέλος. Άρα 11 ή 12.
export const SUPPLY_NUMBER_DIGITS = [11, 12];

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

// Επιστρέφει μια προειδοποίηση για το πεδίο, ή null αν η τιμή φαίνεται σωστή.
// Οι προειδοποιήσεις δεν μπλοκάρουν την υποβολή: ο χρήστης έχει τον λογαριασμό
// μπροστά του και αποφασίζει εκείνος.
export function fieldWarning(
  key: keyof BillFields,
  value: string,
): string | null {
  const v = value.trim();
  if (!v) return "Δεν βρέθηκε στον λογαριασμό. Συμπλήρωσέ το.";

  switch (key) {
    case "postalCode":
      if (!/^\d{5}$/.test(v.replace(/\s/g, "")))
        return "Ο ΤΚ πρέπει να έχει 5 ψηφία.";
      return null;
    case "supplyNumber": {
      const n = digitsOnly(v).length;
      if (!SUPPLY_NUMBER_DIGITS.includes(n))
        return `Έχει ${n} ψηφία, ενώ συνήθως έχει 11 ή 12. Έλεγξέ τον.`;
      return null;
    }
    case "address":
      if (!/\d/.test(v)) return "Λείπει ο αριθμός της οδού;";
      return null;
    default:
      return null;
  }
}
