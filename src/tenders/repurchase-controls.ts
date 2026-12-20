import { chileanHolidays } from "./holidays";
import { procedureTiers, repealedDecree } from "./norm";
import { decreeIn } from "./review";
import { datesIn, statedNumbers } from "./stated";

const legal = "Legal",
  procurement = "Abastecimiento",
  finance = "Abastecimiento y Finanzas";
function note(
  id: string,
  article: string,
  role: string,
  reason: string,
  proposal?: string,
) {
  return { id, article: "D.S. 661/2024, " + article, role, reason, proposal };
}
type Observation = ReturnType<typeof note>;
function decree(line: string) {
  const matches = Array.from(line.matchAll(repealedDecree.cited), (m) =>
    decreeIn(line.slice(m.index), m[0]),
  );
  const notes: Observation[] = [];
  if (matches.includes("repealed"))
    notes.push(
      note(
        "repealed",
        "artículo segundo y quinto transitorio",
        legal,
        "El D.S. 250 de Hacienda de 2004 fue derogado. Conserva el antecedente si las Bases se aprobaron antes del 12 de diciembre de 2024. Revisa cada artículo para el nuevo llamado.",
        "Rigen la Ley 19.886 y el D.S. 661 de 2024 de Hacienda en la versión aplicable al proceso.",
      ),
    );
  if (matches.includes("unclear"))
    notes.push(
      note(
        "unclear",
        "artículo segundo",
        legal,
        "Faltan emisor, fecha o materia del Decreto 250. Identifica la norma antes de sustituirla.",
      ),
    );
  return notes;
}
const amountIn = (context: string) => {
  const matches = [...context.matchAll(/(\d[\d.,]*)\s*UTM\b/gi)];
  if (
    matches.length !== 1 ||
    /adjudicado anterior.{0,24}\d[\d.]*\s*UTM/i.test(context)
  )
    return;
  return statedNumbers(matches[0][1])[0];
};
function analysis(context: string) {
  const amount = amountIn(context);
  if (/evaluación de gran complejidad/i.test(context))
    return "Por gran complejidad el análisis técnico y económico es obligatorio.";
  if (amount === undefined)
    return "Falta el monto estimado actual. No uses la adjudicación anterior.";
  return amount > 5000 ||
    /5\.?000 UTM (?:más|\+) (?:un peso|\$?1\b)/i.test(context)
    ? "El análisis técnico y económico es obligatorio sobre 5.000 UTM."
    : "El monto no supera 5.000 UTM. Verifica la complejidad de la evaluación.";
}
function payment(line: string, context: string) {
  if (
    !/pago se acordará posteriormente/i.test(line) ||
    /pago.{0,80}días.{0,80}factura/i.test(context)
  )
    return [];
  return [
    note(
      "payment",
      "art. 41",
      finance,
      "Verifica los 12 numerales aplicables. Faltan condiciones de pago respaldadas.",
      "Tras la recepción conforme se pagará por [medio], en [plazo], contra [antecedentes].",
    ),
  ];
}
function bid(line: string, context: string) {
  if (!/garantía de seriedad/i.test(line)) return [];
  const law = "arts. 32 y 52 y Ley 19.886, art. 11";
  if (/inestimable|imposible estimar/i.test(context))
    return [
      note(
        "estimate",
        law,
        legal,
        "Revisa la regla especial para monto inestimable. No apliques un porcentaje por defecto.",
      ),
    ];
  const notes: Observation[] = [];
  const percentage = /seriedad[^%]*?([\d,]+)\s*%/i.exec(line);
  if (percentage && statedNumbers(percentage[1])[0] > 3)
    notes.push(
      note(
        "bid-cap",
        law,
        legal,
        "El " +
          percentage[1] +
          " % excede el máximo general del 3 % para un monto estimable.",
      ),
    );
  if (!/interés público/i.test(context))
    notes.push(
      note(
        "bid-basis",
        law,
        legal,
        "Verifica el monto superior a 5.000 UTM y la justificación excepcional de interés público.",
        "Si procede, se exigirá [monto validado y unidad], con [vigencia y devolución].",
      ),
    );
  return notes;
}
function performance(context: string) {
  const amount = amountIn(context);
  if (amount === undefined)
    return "Falta verificar el monto y las excepciones.";
  return amount <= 1000
    ? "Hasta 1.000 UTM, revisa el riesgo y fundamento."
    : "Regla general de 5 % del precio final neto. Revisa excepciones y cobertura laboral.";
}
function employment(context: string) {
  if (/emergencia aislada/i.test(context))
    return "Una emergencia aislada no acredita habitualidad. Revisa el puntaje por mero cumplimiento.";
  if (/permanente|habitual y peri[oó]dic/i.test(context))
    return "Verifica periodicidad y evalúa mejoras acreditadas de empleo y remuneración. No premies el mínimo legal.";
  return "Confirma habitualidad y periodicidad antes de aplicar el régimen de empleo. No premies el mero cumplimiento.";
}
function evaluation(line: string, context: string) {
  const notes: Observation[] = [];
  const articles = "arts. 41 y 55";
  const weights = Array.from(
    line.matchAll(/([\d,]+)\s*%/g),
    (m) => statedNumbers(m[1])[0],
  );
  const total = weights.reduce((sum, n) => sum + n, 0);
  if (/precio|experiencia/i.test(line) && weights.length > 1 && total !== 100)
    notes.push(
      note(
        "weights",
        articles,
        procurement,
        "La pauta suma " +
          total +
          " %. El proyecto requiere 100 %. Verifica ponderaciones y fórmulas.",
      ),
    );
  if (/comisión decidirá los empates|sin desempate/i.test(line))
    notes.push(
      note(
        "tie",
        articles,
        procurement,
        "Falta definir el desempate.",
        "Los empates se resolverán mediante [mecanismo aprobado].",
      ),
    );
  if (
    /sin evaluar la oferta económica|todo el puntaje a la experiencia/i.test(
      line,
    )
  )
    notes.push(
      note(
        "economic",
        articles,
        procurement,
        "Falta evaluar la oferta económica. Revisa la evidencia y la fórmula de cada criterio.",
        "Se evaluarán metodología y oferta económica según [fuente, fórmulas y ponderaciones].",
      ),
    );
  if (/precio.*(?:campo|anexo)/i.test(line))
    notes.push(
      note(
        "price-source",
        articles,
        procurement,
        "Verifica que el campo citado exista y corresponda al precio de la oferta.",
      ),
    );
  if (/puntos.*cumplir.*obligaciones laborales/i.test(line))
    notes.push(
      note(
        "employment",
        "art. 55 y Ley 19.886, art. 6",
        "Legal y Abastecimiento",
        employment(context),
      ),
    );
  return notes;
}
function rest(date: string) {
  const weekday = new Date(date).getUTCDay();
  return weekday === 0 || weekday === 6 || chileanHolidays.holidays.has(date);
}
export function closingRisk(date: string, hour: number) {
  const previous = new Date(Date.parse(date) - 86400000)
    .toISOString()
    .slice(0, 10);
  if (previous < chileanHolidays.from || date > chileanHolidays.to)
    return undefined;
  return rest(date) || (rest(previous) && hour < 15);
}
function closing(line: string) {
  const date = datesIn(line)[0];
  const hour = /(\d{1,2}):\d{2}/.exec(line);
  if (!date || !hour) return [];
  const risk = closingRisk(date.value, Number(hour[1]));
  if (risk === false) return [];
  return [
    note(
      "closing",
      "art. 46",
      procurement,
      risk
        ? "Cierra en día hábil. El lunes o tras un día inhábil, desde las 15 h."
        : "Falta el calendario de feriados aplicable.",
    ),
  ];
}
function term(line: string, context: string) {
  if (!/recepción|cierre/i.test(line)) return [];
  const amount = amountIn(context);
  const days = /(\d+) días corridos/i.exec(line);
  if (amount === undefined || !days) return closing(line);
  const tier = procedureTiers.findLast((t) => amount >= t.fromUtm);
  if (!tier || Number(days[1]) >= tier.minDays) return closing(line);
  return [
    ...closing(line),
    note(
      "term",
      "art. 46",
      procurement,
      "El mínimo general es de " +
        tier.minDays +
        " días corridos. Verifica si procede una reducción y revisa feriados y hora de cierre.",
    ),
  ];
}
function specifications(line: string, context: string) {
  const notes: Observation[] = [];
  if (/omite el análisis de costos|repite el monto adjudicado/i.test(line))
    notes.push(
      note(
        "analysis",
        "arts. 31 y 32",
        finance,
        analysis(context) +
          " Documenta necesidades, precios y costos actuales antes de elaborar las Bases.",
      ),
    );
  if (/exclusiv.*marca|marca.*exclusiv/i.test(line))
    notes.push(
      note(
        "brand",
        "art. 41, n.º 2",
        "Requirente",
        "La exclusividad impide comparar alternativas. Conserva las prestaciones acreditadas.",
        "Se admitirán equipos equivalentes que cumplan los requisitos de desempeño y seguridad de la ficha técnica.",
      ),
    );
  if (/garantía de cumplimiento/i.test(line))
    notes.push(
      note(
        "performance",
        "art. 121 y Ley 19.886, art. 11",
        legal,
        performance(context) +
          " En servicios revisa obligaciones laborales y sociales y vigencia hasta 60 días hábiles después del término.",
      ),
    );
  const cap = /multas?.*?tope (?:acumulado )?de ([\d,]+)\s*%/i.exec(line);
  if (cap && statedNumbers(cap[1])[0] > 30)
    notes.push(
      note(
        "fine",
        "arts. 135 a 137",
        legal,
        "El tope acumulado supera el 30 %. Revisa por separado tasa diaria, proporcionalidad, descargos e impugnación.",
        "Las multas acumuladas no excederán [tope aprobado, máximo 30 % del precio del contrato].",
      ),
    );
  return notes;
}
export function observations(line: string, context: string) {
  return [
    ...decree(line),
    ...payment(line, context),
    ...bid(line, context),
    ...evaluation(line, context),
    ...term(line, context),
    ...specifications(line, context),
  ];
}
