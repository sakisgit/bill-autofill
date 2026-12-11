import Image from "next/image";
import BillForm from "./bill-form";

export default function Home() {
  return (
    <div className="flex-1 bg-zinc-50">
      <BillForm
        logo={
          <h1>
            <Image
              src="/logo.svg"
              alt="bill-autofill"
              width={244}
              height={40}
              priority
            />
          </h1>
        }
      />
    </div>
  );
}
