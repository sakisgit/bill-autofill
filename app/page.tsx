import BillForm from "./bill-form";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Αυτόματη συμπλήρωση από λογαριασμό ρεύματος</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Ανέβασε τον λογαριασμό (PDF, JPG ή PNG). Η φόρμα συμπληρώνεται
          αυτόματα. Έλεγξε τα στοιχεία, διόρθωσε ό,τι χρειάζεται και υπόβαλε.
        </p>
      </header>
      <BillForm />
    </main>
  );
}
