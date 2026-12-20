import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "../src/server/db";
import { classifyProcedure, utmValue } from "../src/tenders/planning";
import { instant, money, pendingFor } from "../src/tenders/schema";

const row = z.object({
  date: z.iso.date().nullable(),
  source: z.httpUrl().nullable(),
  clp: z.string().nullable(),
});
const missing = pendingFor(
  "finance",
  "Falta la tasa del SII para la fecha y unidad solicitadas.",
);

export async function conversion(
  unit: string,
  at: string | null,
  amount = "1",
) {
  const timestamp = instant.nullable().parse(at);
  const decimal = z
    .string()
    .regex(/^\d+(\.\d+)?$/)
    .parse(amount);
  const result = await db.execute(sql`
 with local_day as (select (${timestamp}::timestamptz at time zone 'America/Santiago')::date as day)
 select day::text as date, r.source_url as source,
 kai.convert_amount(${decimal}::numeric,${unit},'CLP',day)::text as clp
 from local_day left join kai.daily_rates r on r.local_date=day and r.unit=${unit}
 `);
  const rate = row.parse(result.rows[0]);
  if (rate.clp === null) return { unit, ...rate, ...missing };
  return { unit, ...rate, clp: rate.clp.replace(/(\.\d{2,}?)0+$/, "$1") };
}

export async function demoClassification(amount: number, at: string) {
  const rate = await conversion("UTM", at);
  const input = {
    referenceBudget: money.parse(amount),
    publication: new Date(at),
    greatComplexity: false,
  };
  const value = rate.clp === null ? missing : utmValue.parse(Number(rate.clp));
  return { rate, ...classifyProcedure(input, value) };
}
