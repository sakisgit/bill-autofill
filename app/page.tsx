import Image from "next/image";
import BillForm from "./bill-form";

export default function Home() {
  return (
    <div className="flex-1 bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <h1>
            <Image
              src="/logo.svg"
              alt="bill-autofill"
              width={244}
              height={40}
              priority
            />
          </h1>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <BillForm />
      </main>
    </div>
  );
}
