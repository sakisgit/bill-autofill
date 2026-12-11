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

// Ο αριθμός παροχής του ΔΕΔΔΗΕ γράφεται διαφορετικά σε κάθε πάροχο
// (π.χ. "221849307-02 5"), αλλά τα ψηφία του είναι πάντα 12.
// Θα το επιβεβαιώσουμε και στους 3 λογαριασμούς (Βήμα 4).
export const SUPPLY_NUMBER_DIGITS = 12;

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
      if (n !== SUPPLY_NUMBER_DIGITS)
        return `Έχει ${n} ψηφία, ενώ συνήθως έχει ${SUPPLY_NUMBER_DIGITS}. Έλεγξέ τον.`;
      return null;
    }
    case "address":
      if (!/\d/.test(v)) return "Λείπει ο αριθμός της οδού;";
      return null;
    default:
      return null;
  }
}
