// Τιμές σε USD ανά 1M tokens, ελέγχθηκαν 11/12/2026.
// Gemini (Standard / πληρωμένο tier): https://ai.google.dev/gemini-api/docs/pricing
//   Τα thinking tokens χρεώνονται ως output. Τα PDF/εικόνες χρεώνονται όπως το
//   κείμενο (μία τιμή εισόδου για text / image / video). Στο δωρεάν tier οι
//   κλήσεις κοστίζουν 0 €: τα νούμερα εδώ είναι το κόστος με πληρωμένο κλειδί.
// Claude: https://platform.claude.com/docs/en/about-claude/pricing
//   Τα PDF/εικόνες μετράνε ως input tokens (το usage τα δίνει ήδη μετρημένα).
//   Τα output_tokens περιλαμβάνουν το thinking.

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
  "claude-haiku-5-5": {
    inputPerM: 0.1,
    outputPerM: 0.5,
    note: "Για prompts έως 100.000 tokens (εδώ ~2–5 χιλ.). Πάνω από αυτό: $0.50 / $2.50.",
  },
  "claude-sonnet-5-5": { inputPerM: 2, outputPerM: 10 },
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
