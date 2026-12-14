// Μετρήσεις: τρέχει τους λογαριασμούς σε κάθε μοντέλο, μετράει χρόνο, tokens,
// κόστος σε € και ακρίβεια (σε σχέση με το eval/expected.json) και γράφει το
// results.json. Χρησιμοποιεί ΤΟ ΙΔΙΟ lib/extract.ts με την εφαρμογή.
//
// Τρέχει από τον φάκελο του project, με το κλειδί από το .env.local:
//   npm run measure                    # λογαριασμοί στο eval/bills
//   npm run measure -- --bills ./bills --runs 3 --pause 6
//   npm run measure -- --models gemini-3.6-flash   # μόνο αυτά· τα άλλα μένουν
//                                                  # όπως είναι στο results.json
//   npm run measure -- --models claude-haiku-5-5,claude-sonnet-5-5
//   npm run measure -- --models none   # καμία κλήση: ξαναγράφει μόνο τις
//                                      # συνόψεις από το υπάρχον results.json

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_MODEL,
  extractBill,
  sniffMimeType,
  toFields,
} from "../lib/extract";
import { digitsOnly, FIELD_ORDER, type BillFields } from "../lib/fields";
import { costOf, PRICES, USD_PER_EUR, USD_PER_EUR_DATE } from "../lib/pricing";

const MODELS = [
  { id: "gemini-3.5-flash-lite", role: "Προεπιλογή της εφαρμογής" },
  { id: "gemini-3.6-flash", role: "Σύγκριση: δυνατότερο, με thinking" },
  {
    id: "gemini-3.1-flash-lite",
    role: "Σύγκριση: παλαιότερο, φθηνότερο Flash-Lite",
  },
  { id: "claude-haiku-5-5", role: "Σύγκριση, άλλη εταιρεία: φθηνό Claude" },
  {
    id: "claude-sonnet-5-5",
    role: "Εφεδρικό της εφαρμογής: άλλη εταιρεία, δυνατό Claude",
  },
];
// Οι 3 λογαριασμοί της άσκησης (οι 4–10 είναι δικοί μας, για περισσότερες περιπτώσεις).
const EXERCISE_BILLS = [
  "logariasmos_1.pdf",
  "logariasmos_2.pdf",
  "logariasmos_3.pdf",
];
const BILLS_PER_DAY = 1000;
const DAYS_PER_MONTH = 30;

function arg(name: string, fallback: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const billsDir = arg("bills", "eval/bills");
const runs = Number(arg("runs", "3"));
const pauseMs = Number(arg("pause", "6")) * 1000;
const only = arg("models", "").split(",").filter(Boolean);

type Expected = Record<
  string,
  {
    fields: BillFields;
    acceptable: Partial<Record<keyof BillFields, string[]>>;
  }
>;
const { _note: _ignored, ...expected } = JSON.parse(
  readFileSync("eval/expected.json", "utf8"),
) as Expected & { _note: unknown };
void _ignored;

// Σύγκριση χωρίς να μετράνε τόνοι, πεζά/κεφαλαία, στίξη και κενά. Για ΤΚ και αριθμό
// παροχής μετράνε μόνο τα ψηφία (η φόρμα τα κανονικοποιεί έτσι στην υποβολή).
function normalize(key: keyof BillFields, value: string) {
  if (key === "postalCode" || key === "supplyNumber") return digitsOnly(value);
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ") // στίξη = κενό: «ΑΓ.ΝΙΚΟΛΑΟΣ» = «ΑΓ. ΝΙΚΟΛΑΟΣ»
    .trim();
}

function isCorrect(file: string, key: keyof BillFields, value: string) {
  const exp = expected[file];
  const accepted = [exp.fields[key], ...(exp.acceptable[key] ?? [])];
  return accepted.some((a) => normalize(key, a) === normalize(key, value));
}

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const files = Object.keys(expected);
  // Με --models κρατάμε τις υπόλοιπες μετρήσεις από το υπάρχον results.json.
  const previous =
    only.length && existsSync("results.json")
      ? JSON.parse(readFileSync("results.json", "utf8")).models
      : {};
  const output: Record<string, unknown> = {};

  for (const { id, role } of MODELS) {
    if (only.length && !only.includes(id)) {
      if (previous[id]) output[id] = previous[id];
      continue;
    }
    const results = [];
    for (const file of files) {
      const bytes = new Uint8Array(readFileSync(join(billsDir, file)));
      const mimeType = sniffMimeType(bytes)!;
      for (let run = 1; run <= runs; run++) {
        process.stdout.write(`${id} ${file} #${run} … `);
        try {
          const r = await extractBill(bytes, mimeType, {
            model: id,
            timeoutMs: 120_000,
          });
          const fields = toFields(r.extraction);
          const correct = Object.fromEntries(
            FIELD_ORDER.map((k) => [k, isCorrect(file, k, fields[k])]),
          ) as Record<keyof BillFields, boolean>;
          const score = Object.values(correct).filter(Boolean).length;
          const cost = costOf(id, r.usage.inputTokens, r.usage.outputTokens);
          results.push({
            file,
            run,
            ok: true as const,
            responseTimeMs: r.ms,
            attempts: r.attempts,
            modelVersion: r.modelVersion,
            inputTokens: r.usage.inputTokens,
            outputTokens: r.usage.outputTokens,
            thinkingTokens: r.usage.thinkingTokens,
            costEur: round(cost.eur, 7),
            costCalculation: cost.calculation,
            fields,
            // Βοηθητικό πεδίο: η γραμμή της παροχής από την οποία βγήκαν
            // διεύθυνση, ΤΚ και πόλη. Μόνο για έλεγχο, δεν πάει στη φόρμα.
            supplyAddressLine: r.extraction.supplyAddressLine,
            correct,
            score: `${score}/${FIELD_ORDER.length}`,
          });
          console.log(`${r.ms}ms ${score}/5`);
        } catch (err) {
          results.push({
            file,
            run,
            ok: false as const,
            error: (err as Error).message,
          });
          console.log(`FAIL ${(err as Error).message}`);
        }
        // Το δωρεάν κλειδί του Gemini έχει όριο κλήσεων ανά λεπτό.
        if (!id.startsWith("claude-")) await sleep(pauseMs);
      }
    }

    const ok = results.filter((r) => r.ok) as Extract<
      (typeof results)[number],
      { ok: true }
    >[];
    if (!ok.length) {
      output[id] = {
        role,
        runsPerBill: runs,
        priceUsdPer1M: PRICES[id],
        summary: { calls: results.length, failed: results.length },
        results,
      };
      continue;
    }
    const fieldsTotal = ok.length * FIELD_ORDER.length;
    const fieldsCorrect = ok.reduce(
      (n, r) => n + Object.values(r.correct).filter(Boolean).length,
      0,
    );
    const avgIn = avg(ok.map((r) => r.inputTokens));
    const avgOut = avg(ok.map((r) => r.outputTokens));
    const perBill = costOf(id, avgIn, avgOut).eur;
    const monthly = (key: string) =>
      round(costOf(key, avgIn, avgOut).eur * BILLS_PER_DAY * DAYS_PER_MONTH, 2);

    output[id] = {
      role,
      runsPerBill: runs,
      priceUsdPer1M: PRICES[id],
      measuredAt: new Date().toISOString(),
      summary: {
        calls: results.length,
        failed: results.length - ok.length,
        accuracy: `${fieldsCorrect}/${fieldsTotal} πεδία`,
        wrongFields: ok.flatMap((r) =>
          FIELD_ORDER.filter((k) => !r.correct[k]).map(
            (k) => `${r.file} #${r.run} ${k}: «${r.fields[k]}»`,
          ),
        ),
        responseTimeMs: {
          avg: round(avg(ok.map((r) => r.responseTimeMs))),
          min: Math.min(...ok.map((r) => r.responseTimeMs)),
          max: Math.max(...ok.map((r) => r.responseTimeMs)),
        },
        avgInputTokens: round(avgIn),
        avgOutputTokens: round(avgOut),
        // null: ο πάροχος δεν τα δίνει χωριστά (Claude: μέσα στα output).
        avgThinkingTokens: ok.every((r) => r.thinkingTokens !== null)
          ? round(avg(ok.map((r) => r.thinkingTokens ?? 0)))
          : null,
        avgCostPerBillEur: round(perBill, 7),
        monthlyCostEur_1000billsPerDay: monthly(id),
        ...(PRICES[`${id}@2027`] && {
          monthlyCostEur_1000billsPerDay_from2027: monthly(`${id}@2027`),
        }),
      },
      results,
    };
  }

  // Αυτό που ζητά η άσκηση: για καθέναν από τους 3 λογαριασμούς, χρόνος,
  // tokens και € με τον υπολογισμό, με το μοντέλο της εφαρμογής.
  type Row = {
    file: string;
    run: number;
    ok: boolean;
    responseTimeMs?: number;
    inputTokens?: number;
    outputTokens?: number;
    costEur?: number;
    costCalculation?: string;
    fields?: BillFields;
    score?: string;
  };
  const primary = output[DEFAULT_MODEL] as
    | { measuredAt?: string; results: Row[] }
    | undefined;
  const exerciseBills = {
    _note: `Τα αποτελέσματα που ζητά η άσκηση για τους 3 λογαριασμούς της, με το μοντέλο της εφαρμογής (${DEFAULT_MODEL}). Πρώτη επιτυχής κλήση ανά λογαριασμό. Όλες οι κλήσεις και τα άλλα μοντέλα: πιο κάτω, στο models.`,
    model: DEFAULT_MODEL,
    measuredAt: primary?.measuredAt,
    bills: EXERCISE_BILLS.map((file) => {
      const r = primary?.results.find((x) => x.file === file && x.ok);
      if (!r) return { file, error: "Δεν υπάρχει επιτυχής κλήση." };
      return {
        file,
        responseTimeMs: r.responseTimeMs,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        costEur: r.costEur,
        costCalculation: r.costCalculation,
        fields: r.fields,
        correctFields: r.score,
      };
    }),
  };

  // Σύγκριση των μοντέλων σε μία ματιά (λεπτομέρειες στο models).
  const comparison = Object.fromEntries(
    Object.entries(output).map(([id, m]) => {
      const { role, runsPerBill, summary, note } = m as {
        role: string;
        runsPerBill: number;
        summary: Record<string, unknown>;
        note?: string;
      };
      const time = summary.responseTimeMs as { avg: number } | undefined;
      return [
        id,
        {
          role,
          runsPerBill,
          calls: summary.calls,
          failed: summary.failed,
          accuracy: summary.accuracy ?? null,
          avgResponseTimeMs: time?.avg ?? null,
          avgCostPerBillEur: summary.avgCostPerBillEur ?? null,
          monthlyCostEur_1000billsPerDay:
            summary.monthlyCostEur_1000billsPerDay ?? null,
          ...(note && { note }),
        },
      ];
    }),
  );

  const report = {
    generatedAt: new Date().toISOString(),
    exerciseBills,
    comparison,
    method: {
      bills: files,
      responseTime:
        "Χρόνος της κλήσης στο μοντέλο από τον server, μαζί με τυχόν επαναλήψεις (attempts). Δεν περιλαμβάνει το ανέβασμα από τον browser.",
      tokens:
        "Από την ίδια την απάντηση: usageMetadata (Gemini) / usage (Claude). outputTokens = απάντηση + thinking (χρεώνονται και τα δύο ως output). Το Claude δεν δίνει χωριστά τα thinking tokens (thinkingTokens: null). Ίδιες οδηγίες και ίδιο σχήμα σε όλα τα μοντέλα· Claude με effort low.",
      cost: `κόστος = inputTokens × τιμή input/1M + outputTokens × τιμή output/1M, σε USD, ÷ ${USD_PER_EUR} (ισοτιμία ΕΚΤ ${USD_PER_EUR_DATE}) για €. Τιμές από https://ai.google.dev/gemini-api/docs/pricing (Standard tier) και https://platform.claude.com/docs/en/about-claude/pricing (11/12/2026). Με το δωρεάν κλειδί Gemini της άσκησης το πραγματικό κόστος ήταν 0 €.`,
      accuracy:
        "Σύγκριση με eval/expected.json, χωρίς τόνους, πεζά/κεφαλαία, στίξη και περιττά κενά. ΤΚ και αριθμός παροχής: μόνο ψηφία. Δεκτές και οι εναλλακτικές του acceptable.",
      monthlyCost: `${BILLS_PER_DAY} λογαριασμοί/ημέρα × ${DAYS_PER_MONTH} ημέρες × μέσο κόστος ανά λογαριασμό.`,
    },
    models: output,
  };

  writeFileSync("results.json", JSON.stringify(report, null, 2) + "\n");
  console.log("\nΓράφτηκε το results.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
