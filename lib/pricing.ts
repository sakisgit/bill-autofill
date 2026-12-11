// Τιμές Gemini API (Standard / πληρωμένο tier) σε USD ανά 1M tokens.
// Πηγή: https://ai.google.dev/gemini-api/docs/pricing (ελέγχθηκε 11/12/2026).
// Τα thinking tokens χρεώνονται ως output. Τα PDF/εικόνες χρεώνονται όπως το
// κείμενο στα μοντέλα αυτά (μία τιμή εισόδου για text / image / video).
// Στο δωρεάν tier οι κλήσεις κοστίζουν 0 €: τα νούμερα εδώ είναι το κόστος
// σε πραγματική λειτουργία, με πληρωμένο κλειδί.

export type ModelPrice = {
  inputPerM: number;
  outputPerM: number;
  note?: string;
};

export const PRICES: Record<string, ModelPrice> = {
  "gemini-3.5-flash-lite": { inputPerM: 0.3, outputPerM: 2.5 },
  "gemini-3.6-flash": {
    inputPerM: 0.75,
    outputPerM: 3.75,
    note: "Τιμή έως 31/12/2026. Από 1/1/2027: $1.50 input, $7.50 output.",
  },
  "gemini-3.6-flash@2027": { inputPerM: 1.5, outputPerM: 7.5 },
  "gemini-3.1-flash-lite": { inputPerM: 0.25, outputPerM: 1.5 },
};

// Ισοτιμία αναφοράς ΕΚΤ, 10/12/2026: 1 EUR = 1.0855 USD.
// Πηγή: https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
export const USD_PER_EUR = 1.0855;
export const USD_PER_EUR_DATE = "2026-12-10";

export function costOf(
  priceKey: string,
  inputTokens: number,
  outputTokens: number,
) {
  const p = PRICES[priceKey];
  if (!p) throw new Error(`Δεν υπάρχει τιμή για ${priceKey}`);
  const usd =
    (inputTokens * p.inputPerM) / 1_000_000 +
    (outputTokens * p.outputPerM) / 1_000_000;
  const eur = usd / USD_PER_EUR;
  return {
    usd,
    eur,
    calculation:
      `${inputTokens} × $${p.inputPerM}/1M + ${outputTokens} × $${p.outputPerM}/1M` +
      ` = $${usd.toFixed(6)} ÷ ${USD_PER_EUR} = €${eur.toFixed(6)}`,
  };
}
