// The 39 active cycles of the KAI and Bob brief (#65), each mapped to the
// tests that exercise it. Archived cycles are left out. A reference names a
// test by file and title, so a rename shows up as missing evidence.

export const tiers = [
  "rules",
  "simulated",
  "postgres",
  "server",
  "browser",
  "live",
] as const;

export type Tier = (typeof tiers)[number];

// Tiers this command can run. The others need a running demo, a browser or a
// paid model and stay declared evidence.
export const runnableTiers = ["rules", "simulated", "postgres"] as const;

export type Evidence = {
  kind: "positive" | "abstention" | "authorization";
  tier: Tier;
  file: string;
  name: string;
  // Matches every run of a parametrized test whose title starts with name.
  prefix?: true;
};

export type Cycle = {
  id: string;
  group: "KAI" | "Bob" | "Motor" | "Cubicaciones";
  title: string;
  evidence: Evidence[];
  gaps: string[];
};

// Files whose tier the path alone does not tell. In the simulated ones a
// scripted provider or the agent runtime participates.
const fileTiers = new Map<string, Tier>([
  ["tests/agent.test.ts", "simulated"],
  ["tests/provider.test.ts", "simulated"],
  ["tests/subagents.test.ts", "simulated"],
  ["tests/model-limits.test.ts", "simulated"],
  ["tests/smoke.mjs", "server"],
  ["tests/live.mjs", "live"],
]);

function tierOf(file: string): Tier {
  if (file.startsWith("e2e/")) return "browser";
  if (file.endsWith(".postgres.test.ts")) return "postgres";

  return fileTiers.get(file) ?? "rules";
}

const ref =
  (kind: Evidence["kind"]) =>
  (file: string, name: string): Evidence => ({
    kind,
    tier: tierOf(file),
    file,
    name,
  });

const acts = ref("positive");
const abstains = ref("abstention");
const denies = ref("authorization");
const each = (evidence: Evidence): Evidence => ({ ...evidence, prefix: true });

const cases = "tests/evals/cases.test.ts";
const demo = "tests/bob-demo.postgres.test.ts";
const byArea = "tests/bob-viability.postgres.test.ts";
const apuWork = "tests/bob-estimator.postgres.test.ts";

// Titles of #66 tests that several cycles cite.
const threeAreas =
  "delegates the three areas at once and each analyst records only its own";
const demoEvaluation =
  "evaluates the chosen tender with the three analysts and explains the computed recommendation";
const demoDraft =
  "prepares an Anexo and a section, and asks for the yield before an APU";
const demoPartida =
  "structures and prices one Partida from the yield the person states and the Ficha rate, leaving the price to confirm";
const demoCorrections =
  "keeps what the person corrected when it prepares again, and the Partida once";
const demoNoRate = "leaves an Insumo the Ficha has no rate for without a price";
const apuBuilt =
  "builds each APU from the structure and sealed quotes or Ficha costs, and leaves each price for the person to confirm";
const unpriced =
  "leaves the unit price uncomputed while Finanzas has not priced the structure, with the published quantity";
const apuWriters =
  "lets only Técnica and the person write an APU's structure, and only Finanzas and the person its prices";
const chosenDraft =
  "a supplier chooses a tender, reads its viability by area and has Bob prepare a basic draft";
const liveOnly =
  "Live model behavior (wording, question choice, tool selection) is not measured: no paid trial ran.";

export const cycles: Cycle[] = [
  {
    id: "K1",
    group: "KAI",
    title: "Aclarar la intención de la Recompra",
    evidence: [
      acts(
        "tests/repurchase.test.ts",
        "K1 shows only intent before analysis, then serializes the answers and corrections",
      ),
      acts(
        "tests/repurchase.test.ts",
        "K1 counts only unresolved answers after analysis",
      ),
      abstains(
        "tests/repurchase.test.ts",
        "lets the analyst reopen a resolved answer and never overwrites a correction on acceptance",
      ),
      acts(
        "tests/kai-demo.postgres.test.ts",
        "K1 asks once by stage, leaves three gaps open and closes at two, one and zero",
      ),
      acts(
        "tests/kai-demo.postgres.test.ts",
        "K1 starts before the code, links the intent once and keeps the scope on K2 quantity changes",
      ),
      abstains(
        "tests/kai-demo.postgres.test.ts",
        "asks for the previous tender's code before it rebuilds anything",
      ),
    ],
    gaps: [
      liveOnly,
      "The five questions and the page 4 and 9 citations come from the deterministic demo script.",
    ],
  },
  {
    id: "K2",
    group: "KAI",
    title: "Convertir y revisar los antecedentes de la Licitación",
    evidence: [
      each(acts("tests/repurchase.test.ts", "K2 reviews ")),
      abstains(
        "tests/repurchase.test.ts",
        "retains identified references and asks for evidence before suggesting replacements",
      ),
      acts(
        "tests/repurchase.test.ts",
        "K2 preserves corrections when attachments arrive in a different order and PDF text flattens rows",
      ),
      abstains(
        "tests/repurchase.test.ts",
        "K2 keeps legal decisions distinct from changed text and rejects duplicate decisions",
      ),
      denies(
        "tests/repurchase.test.ts",
        "K2 replays only authorized corrections against the exact source and revision",
      ),
      denies(
        "tests/reconstruct-tender.postgres.test.ts",
        "K2 guards corrections by owner and revision and replays K4 on a guided draft",
      ),
      abstains(
        "tests/kai-demo.postgres.test.ts",
        "uses no PDF of another tender and tells the buyer which files conflict",
      ),
      each(
        acts(
          "e2e/repurchase.spec.ts",
          "K2 analyst and KAI keep the same draft after reprocessing at ",
        ),
      ),
    ],
    gaps: [
      "The full K2 flow (upload, edit, reject, reprocess) runs only in the browser suite.",
      "Norm checks flag patterns in synthetic clauses. A person must confirm the applicable law.",
    ],
  },
  {
    id: "K3",
    group: "KAI",
    title: "Reconstruir la nueva Licitación desde un PDF",
    evidence: [
      each(
        acts(
          "tests/scans.postgres.test.ts",
          "K3 reconstructs seven mixed pages and preserves manual edits on replay",
        ),
      ),
      each(abstains("tests/scans.postgres.test.ts", "sends no bytes when ")),
      acts(
        "tests/reducto.test.ts",
        "preserves page numbers, headings, rows and missing cells without inventing quantities",
      ),
      abstains(
        "tests/reducto.test.ts",
        "fails closed for missing, out-of-range, empty and oversize OCR pages",
      ),
      abstains(
        "tests/history.test.ts",
        "uses no fact from the PDFs of another tender and names them",
      ),
    ],
    gaps: [
      "Reducto is a local stub. OCR quality on real scans is not measured.",
      liveOnly,
    ],
  },
  {
    id: "K4",
    group: "KAI",
    title: "Delimitar el Requerimiento",
    evidence: [
      acts(
        "tests/history.test.ts",
        "asks about each dimension the need says changes and leaves it pending with its role",
      ),
      abstains(
        "tests/history.test.ts",
        "records the need's answers instead of asking, as data of the need with no page",
      ),
      acts(
        "tests/kai-demo.postgres.test.ts",
        "K4 keeps the explicit exclusion and the original through two reconstructions",
      ),
      acts(
        "tests/history-analyst.postgres.test.ts",
        "K4 exercises the connected tool path twice with a simulated model in Chilean Spanish",
      ),
      acts(
        "tests/reconstruct-tender.postgres.test.ts",
        "K4 stores the explicit exclusion independently of the cited text and later partial registrations",
      ),
    ],
    gaps: [liveOnly],
  },
  {
    id: "K5",
    group: "KAI",
    title: "Validar el monto antes de publicar",
    evidence: [
      acts(
        "tests/amount-view.test.ts",
        "links to the owned review and renders the amount unchecked",
      ),
      abstains(
        "tests/amount-view.test.ts",
        "requires a budget and preserves other blockers after confirmation",
      ),
      abstains(
        "tests/affirmation.test.ts",
        "does not affirm an amount the message never states",
      ),
      denies(
        "tests/tender-publish.test.ts",
        "refuses KAI and direct publication without confirmation of the new budget",
      ),
      acts(
        "tests/amount.postgres.test.ts",
        "K5 finishes Bases and Anexos without consent, records the session and never publishes by confirming",
      ),
      abstains(
        "tests/amount.postgres.test.ts",
        "invalidates even on a round trip through reconstruction and direct updates",
      ),
      abstains(
        "tests/amount.postgres.test.ts",
        "keeps independent blockers and rejects confirmation of a missing budget",
      ),
      acts(
        "e2e/ficha.spec.ts",
        "K5 requires an explicit review per amount and keeps publication separate",
      ),
    ],
    gaps: [
      "The chat approval «Todo bien, publica» is graded against the demo script, not a live model.",
    ],
  },
  {
    id: "K6",
    group: "KAI",
    title: "Contrastar precios con ofertas anteriores",
    evidence: [
      acts(
        "tests/reference-prices.test.ts",
        "uses all and only comparable authorized offers before the web",
      ),
      acts(
        "tests/reference-prices.test.ts",
        "keeps corrections and evidence when the web is down and new offers arrive",
      ),
      abstains(
        "tests/reference-prices.test.ts",
        "excludes different units and conditions, rounds half up and does not overflow",
      ),
      denies(
        "tests/reference-prices.test.ts",
        "rejects a different process, unauthorized filenames and bidders, and missing evidence",
      ),
      abstains(
        "tests/web-price.test.ts",
        "finds nothing without a price or without a cited page, and still pays the search",
      ),
      denies(
        "tests/reference.postgres.test.ts",
        "reopens a private price study and accepts decisions only from buyer turns",
      ),
      acts(
        "e2e/estimate.spec.ts",
        "buyer uploads structured offers, drafts Bases and reviews consumption after reopening",
      ),
    ],
    gaps: [
      "Web prices come from a simulated catalog. Real search quality is not measured.",
      "The simple average is a demo decision recorded in the brief.",
    ],
  },
  {
    id: "K7",
    group: "KAI",
    title: "Construir el análisis de precios unitarios (APU)",
    evidence: [
      acts(
        "tests/removal.test.ts",
        "uses a comparable yield and blocks publication until the buyer reviews it",
      ),
      acts(
        "tests/removal.test.ts",
        "retains a reviewed yield on replay even while price review is pending",
      ),
      abstains(
        "tests/removal.test.ts",
        "omits an incomplete APU until the buyer supplies missing consumption",
      ),
      abstains(
        "tests/removal.test.ts",
        "keeps consumption when only the tariff is missing",
      ),
      acts(
        "tests/reference.postgres.test.ts",
        "delegates only calculation to the estimator with a simulated model",
      ),
    ],
    gaps: [
      "Drafting continues without waiting for the yield only in the browser case of K6.",
    ],
  },
  {
    id: "K8",
    group: "KAI",
    title: "Construir el Presupuesto referencial",
    evidence: [
      acts(
        "tests/reference-budget.test.ts",
        "derives only potential savings and keeps award drift independent",
      ),
      each(
        abstains(
          "tests/reference-budget.test.ts",
          "omits savings at an available budget of ",
        ),
      ),
      abstains(
        "tests/reference-budget.test.ts",
        "recomputes a known subtotal and suppresses comparisons with missing amounts or changed scope",
      ),
      acts(
        "tests/reference-budget.test.ts",
        "labels provisional savings and never shows them beside a partial sum",
      ),
      acts(
        "tests/reference.postgres.test.ts",
        "recalculates the internal opportunity in chat and leaves the available amount intact",
      ),
      acts(
        "tests/las-condes-prices.test.ts",
        "prices every Partida from the two offers and sets an LP Tramo",
      ),
      abstains(
        "tests/las-condes-prices.test.ts",
        "leaves the Presupuesto referencial pending without the offers",
      ),
    ],
    gaps: [],
  },
  {
    id: "K9",
    group: "KAI",
    title: "Determinar cómo comprar",
    evidence: [
      acts(
        "tests/planning.test.ts",
        "classifies CLP 364,010,001 as an LR with the analysis mandatory at SII's UTM for December 2026",
      ),
      acts(
        "tests/planning.test.ts",
        "leaves it optional at exactly 5,000 UTM without great complexity",
      ),
      acts(
        "tests/planning.test.ts",
        "makes it mandatory a peso above 5,000 UTM, though the amount shows 5,000",
      ),
      abstains(
        "tests/planning.test.ts",
        "leaves the amount pending for finance in a month SII's table lacks",
      ),
      acts(
        "tests/indicators.postgres.test.ts",
        "loads 33 distinct rates and converts every daily UF without a provider",
      ),
      acts(
        "tests/indicators.postgres.test.ts",
        "uses Santiago midnight for UF and month boundaries for UTM",
      ),
      abstains(
        "tests/indicators.postgres.test.ts",
        "keeps missing units and dates pending even where the app's monthly table has a value",
      ),
    ],
    gaps: [
      "KAI does not read the indicator fixture yet. Classification and publication from it are not connected end to end.",
    ],
  },
  {
    id: "K10",
    group: "KAI",
    title: "Planificar el proceso",
    evidence: [
      acts(
        "tests/planning.test.ts",
        "classifies 6,000 UTM as LR with 30 days and the mandatory analysis",
      ),
      acts(
        "tests/planning.test.ts",
        "proposes 30 days for an LR of 6,000 UTM and moves a Sunday closing to Monday",
      ),
      acts(
        "tests/planning.test.ts",
        "moves a closing that falls on New Year's Day to the next working day",
      ),
      abstains(
        "tests/planning.test.ts",
        "holds publication when the Cronograma keeps a lower tier's term after the Tramo is recalculated",
      ),
      abstains(
        "tests/planning.test.ts",
        "leaves the term pending for legal without a holiday calendar",
      ),
      abstains(
        "tests/procurement.postgres.test.ts",
        "holds publication until the Tramo and the Cronograma follow the corrected Presupuesto referencial",
      ),
      acts(
        "tests/plan-process.test.ts",
        "follows a changed Presupuesto referencial instead of keeping the old Tramo",
      ),
      acts(
        "tests/plan-command.postgres.test.ts",
        "stores both from the costed Partidas and reports them in Chile time",
      ),
      abstains(
        "tests/plan-process.test.ts",
        "refuses to plan while the Presupuesto referencial is pending, writing nothing",
      ),
      denies(
        "tests/plan-command.postgres.test.ts",
        "writes nothing on another buyer's draft",
      ),
      acts(
        "tests/plan-process.test.ts",
        "writes the Tramo at December's UTM and a Cronograma that respects its minimum term",
      ),
      acts(
        "tests/plan-process.test.ts",
        "takes the planned publication day and the complexity the person states",
      ),
      abstains(
        "tests/plan-process.test.ts",
        "leaves the analysis pending for legal while the complexity is unknown",
      ),
      acts(
        "tests/plan-process.test.ts",
        "records it after the opening, so only the person's dates hold publication",
      ),
      abstains(
        "tests/plan-process.test.ts",
        "refuses an award before the opening, writing nothing",
      ),
      abstains(
        "tests/plan-process.test.ts",
        "ignores another request and a message without a valid day",
      ),
      acts(
        "tests/plan-command.postgres.test.ts",
        "records the award date the person states after the opening",
      ),
      abstains(
        "tests/plan-command.postgres.test.ts",
        "asks for the day before writing anything",
      ),
    ],
    gaps: [],
  },
  {
    id: "K11",
    group: "KAI",
    title: "Redactar y revisar las Bases técnicas en Univer Docs",
    evidence: [
      acts(
        "tests/technical-review.test.ts",
        "keeps the requirement, origin and historical text separate after a rejection",
      ),
      abstains(
        "tests/technical-review.test.ts",
        "does not convert a Pendiente or a reference into editable wording",
      ),
      denies(
        "tests/technical-review.test.ts",
        "accepts only the recorded proposal and refuses forged decisions",
      ),
      denies(
        "tests/api.test.ts",
        "limits technical review to the buyer's own conversation and trusted origin",
      ),
      acts(
        "tests/technical-review.postgres.test.ts",
        "runs the deterministic K11 prompt without reviving a rejected expansion",
      ),
      abstains(
        "tests/technical-review.postgres.test.ts",
        "does not display another conversation's page or an unverified quote",
      ),
      denies(
        "tests/technical-review.postgres.test.ts",
        "rejects stale saves, a different owner, a wrong caller, and closed records",
      ),
      acts(
        "e2e/technical-review.ts",
        "K11 preserves decisions and verified references on the same Licitación",
      ),
    ],
    gaps: [
      "Hover, keyboard focus, Escape and touch on the reference viewer run only in the browser suite.",
    ],
  },
  {
    id: "K12",
    group: "KAI",
    title: "Preparar las Bases administrativas desde la licitación anterior",
    evidence: [
      acts(
        "tests/drafting.test.ts",
        "carries a previous clause on a subject the Requerimiento leaves open, citing its page",
      ),
      acts(
        "tests/drafting.test.ts",
        "leaves one operative fine once the legal role resolves its Pendiente",
      ),
      abstains(
        "tests/drafting.test.ts",
        "keeps the tender from publishing until the legal role sets each value",
      ),
      abstains(
        "tests/drafting.test.ts",
        "sets aside a previous clause on a guarantee, the fines or the evaluation",
      ),
      abstains(
        "tests/bases-clause.test.ts",
        "holds a Pendiente in place of its text and blocks publishing at its path",
      ),
      acts(
        "tests/tender-review.test.ts",
        "does not read a deferred bank account as missing payment terms",
      ),
      acts(
        "tests/bases-guide.test.ts",
        "lists the 12 numerales once, in order, each with its previous section and pages",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "marks a section with only a title as incomplete and an unmapped numeral as a gap",
      ),
      acts(
        "tests/bases-guide.test.ts",
        "keeps its PDF byte for byte and leaves only the Anexos to edit",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "drafts the Bases when no Base Tipo matches the service",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "asks once per omission, even when the omission is found again",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "closes only the answered point, and the open one holds publication",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "asks the simulated contact once for each pending or empty section, even when two clauses share it",
      ),
      acts(
        "tests/bases-guide.test.ts",
        "drops the query once the person writes the clause, and keeps the others open",
      ),
      acts(
        "tests/review-guide-view.test.ts",
        "K12 shows the 12 numerales of the draft and asks the simulated contact once per omission",
      ),
      acts(
        "tests/prepare-bases.test.ts",
        "carries each previous clause with its subject and the page that states it",
      ),
      acts(
        "tests/prepare-bases.test.ts",
        "drafts the Bases from the previous clauses instead of an empty antecedent",
      ),
      abstains(
        "tests/bases-guide.test.ts",
        "maps each clause to its numerales by title, and a pending one stays asked",
      ),
      acts(
        "tests/pending-clause.test.ts",
        "lets the buyer write the wording a legal Pendiente asks for, and nothing else",
      ),
      denies(
        "tests/pending-clause.test.ts",
        "refuses a clause that already has wording or does not exist",
      ),
      denies(
        "tests/technical-review.postgres.test.ts",
        "lets only the owner fill a pending clause of the current version and records it",
      ),
      acts(
        "tests/review-forms.test.ts",
        "offers a form only for the clauses still pending, with their reason",
      ),
    ],
    gaps: [
      "The Base Tipo rule is not called while drafting: no catalog of Bases Tipo is loaded.",
      "The guide panel in Revisión final has a render test, not a browser run.",
      "The guide's numerales and pages come from the case and are not validated regulation.",
    ],
  },
  {
    id: "K13",
    group: "KAI",
    title: "Evaluar experiencia y metodología de trabajo",
    evidence: [
      acts(
        "tests/drafting.test.ts",
        "states that a sub-factor gives the points of the highest threshold it meets, once, and 0 when it meets none",
      ),
      acts(
        "tests/drafting.test.ts",
        "scores the technical proposal by the rubric it is given, naming each place by the kind and id it lists as a source",
      ),
      abstains(
        "tests/drafting.test.ts",
        "leaves weights that do not sum 100 as a Pendiente for Abastecimiento, naming the sum",
      ),
      abstains(
        "tests/drafting.test.ts",
        "refuses thresholds whose highest does not give the sub-factor's points",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "refuses a pending tie-break rule",
      ),
      denies(
        "tests/tie-break.test.ts",
        "lets the buyer validate, change or remove the tie-break, and a removed one holds publication",
      ),
      acts(
        "e2e/las-condes-journey.spec.ts",
        "Las Condes: KAI rebuilds and publishes the Licitación, and the supplier chooses the same id and delivers a reviewed offer to the same buyer",
      ),
      acts(
        "tests/rubric-calibration.test.ts",
        "credits 42 unique months from two overlapping comparable contracts and excludes the smaller one",
      ),
      acts(
        "tests/rubric-calibration.test.ts",
        "scores methodology 77,5 and the total 80,625, then 82,5 and 82,375 when training rises from 50 to 100",
      ),
      abstains(
        "tests/rubric-calibration.test.ts",
        "does not close the rubric with general weights at 95 %, nor spread the remainder",
      ),
      abstains(
        "tests/rubric-calibration.test.ts",
        "does not close the rubric with methodology weights at 95 %",
      ),
      acts(
        "tests/review-guide-view.test.ts",
        "K13 renders the calibration with the example's scores and states it grades no real offer",
      ),
      abstains(
        "tests/criteria-cases.test.ts",
        "K13: weights at 95 % neither close the pauta nor spread the balance",
      ),
      abstains(
        "tests/criteria-cases.test.ts",
        "K13: a pending technical rubric holds publication until the person defines it",
      ),
      acts(
        "tests/review-forms.test.ts",
        "offers one sub-factor per technical section only while the rubric is pending",
      ),
      acts(
        "tests/prepare-bases.test.ts",
        "writes the buyer's rubric into the technical Criterio and keeps the other Criterios",
      ),
      acts(
        "tests/prepare-bases.test.ts",
        "proposes the previous tender's weights only when every Criterio maps and they sum 100",
      ),
      acts(
        "tests/tie-break.test.ts",
        "proposes the drafting rule when the tie-break is missing or pending",
      ),
      abstains(
        "tests/rubric-calibration.test.ts",
        "refuses a zero or fractional weight even when the sum is 100",
      ),
      acts(
        "tests/rubric-calibration.test.ts",
        "caps experience at the proposed maximum of 60 months",
      ),
    ],
    gaps: [
      "The calibration form in Revisión final has a render test, not a browser run.",
      liveOnly,
    ],
  },
  {
    id: "K14",
    group: "KAI",
    title: "Construir Anexos y Secciones técnicas",
    evidence: [
      acts(
        "tests/drafting.test.ts",
        "feeds every Criterio from an Anexo field or the economic offer",
      ),
      acts(
        "tests/drafting.test.ts",
        "asks the technical offer for sections that a Criterio evaluates",
      ),
      acts(
        "tests/drafting.test.ts",
        "publishes typed places that each resolve once within their kind, and Bob fills them",
      ),
      abstains(
        "tests/drafting.test.ts",
        "refuses to publish once the section the formula names is gone, though an Anexo field now has its id",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "refuses a source the draft no longer has, at its path",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "refuses a source that two places of the draft hold",
      ),
      abstains(
        "tests/criteria-cases.test.ts",
        "K14: a removed evidence place blocks publication by its path and its restoration resolves one source",
      ),
    ],
    gaps: [],
  },
  {
    id: "K15",
    group: "KAI",
    title: "Revisar coherencia",
    evidence: [
      acts(
        "tests/tender-review.test.ts",
        "states the sum of the weights and the term of the tier",
      ),
      acts(
        "tests/tender-review.test.ts",
        "blocks only on structured data and an expired closing date",
      ),
      acts(
        "tests/tender-review.test.ts",
        "warns Legal on guarantee percentages of different bases",
      ),
      abstains(
        "tests/tender-review.test.ts",
        "never blocks on a stand-in value alone",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "refuses weights that do not sum 100, naming the sum",
      ),
      acts(
        "tests/tender-write.test.ts",
        "lets the consistency reviewer write findings",
      ),
      denies(
        "tests/tender-write.test.ts",
        "refuses the consistency reviewer on a Bases clause and keeps the data",
      ),
      acts(
        "tests/proposals.test.ts",
        "proposes one cited correction per blocking finding it can resolve",
      ),
      acts(
        "tests/proposals.test.ts",
        "accepting applies only that change and clears its finding",
      ),
      denies(
        "tests/proposals.test.ts",
        "a rejected proposal is not offered again, and an unknown one cannot be accepted",
      ),
      acts(
        "tests/proposals.postgres.test.ts",
        "applies an accepted proposal once, records who decided and reviews again",
      ),
      abstains(
        "tests/proposals.postgres.test.ts",
        "keeps the draft on reject and stops offering that proposal",
      ),
      acts(
        "tests/proposals.test.ts",
        "cites both guarantee clauses and changes only the plain waiver on acceptance",
      ),
      abstains(
        "tests/proposals.test.ts",
        "keeps ambiguous amounts, qualified waivers and sourced clauses for Legal",
      ),
      acts(
        "tests/proposals.postgres.test.ts",
        "persists independent decisions on the guarantee warning and the weights",
      ),
    ],
    gaps: [liveOnly],
  },
  {
    id: "K16",
    group: "KAI",
    title: "Notificar bloqueos y aprobaciones urgentes",
    evidence: [
      acts(
        "tests/tender-review.test.ts",
        "lists each role that must approve with its recorded state",
      ),
      abstains(
        "tests/tender-review.test.ts",
        "never blocks publishing, even with an objection",
      ),
      denies(
        "tests/api.test.ts",
        "requires an owned buyer session and a literal check without identity overrides",
      ),
      denies(
        "tests/tender-publish.test.ts",
        "refuses KAI and direct publication without confirmation of the new budget",
      ),
      acts(
        "tests/urgent-actions.test.ts",
        "counts a blocking Hallazgo and the unconfirmed amount, never a warning",
      ),
      acts(
        "tests/urgent-actions.test.ts",
        "keeps the same actions when the review runs again and drops each as it is resolved",
      ),
      abstains(
        "tests/urgent-actions.test.ts",
        "asks again for a confirmation when the amount changes",
      ),
      acts(
        "tests/amount-view.test.ts",
        "names each blocker so the buyer knows what to complete",
      ),
      acts(
        "e2e/urgent-actions.spec.ts",
        "the buyer authorizes a correction and confirms the amount in the same tab",
      ),
      abstains(
        "e2e/urgent-actions.spec.ts",
        "rejecting a suggestion keeps its blocker and a stale decision fails inline",
      ),
    ],
    gaps: [
      "Notifications stay inside the workspace. The browser suite exercises the tab and its count.",
    ],
  },
  {
    id: "K17",
    group: "KAI",
    title: "Volver a revisar a pedido de la persona",
    evidence: [
      acts(
        "tests/tender-publish.test.ts",
        "reviews the draft again instead of trusting its stored Hallazgos",
      ),
      acts(
        "tests/tender-review.test.ts",
        "with a blocking Hallazgo the draft has since corrected",
      ),
      acts(
        "tests/tender-review.test.ts",
        "with the Hallazgos of an earlier draft",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "refuses a Presupuesto referencial its Partidas and their APU no longer add up to",
      ),
      abstains(
        "tests/procurement.postgres.test.ts",
        "holds publication until the costing, the Tramo and the Cronograma follow the new quantity",
      ),
      acts(
        "tests/review-command.postgres.test.ts",
        "reviews again on every request and keeps one Hallazgo per finding",
      ),
    ],
    gaps: [
      "The chat request «Vuelve a revisar la licitación» runs the deterministic command. Its reply is not graded on a live model.",
    ],
  },
  {
    id: "K18",
    group: "KAI",
    title: "Preparar la salida y asistir en la publicación",
    evidence: [
      acts(
        "tests/tender-word.test.ts",
        "writes every clause under its Bases heading, administrative first",
      ),
      acts(
        "tests/tender-word.test.ts",
        "writes a pending clause as its Pendiente",
      ),
      abstains(
        "tests/tender-publish.test.ts",
        "never carries the private parts",
      ),
      acts(
        "tests/procurement.postgres.test.ts",
        "publishes a tender only when it is complete",
      ),
      denies(
        "tests/procurement.postgres.test.ts",
        "cannot be edited through the store or behind it",
      ),
      denies(
        "tests/tender-write.test.ts",
        "refuses every writer on a published tender",
      ),
      acts(
        "tests/ficha-status.test.ts",
        "shows the three states of a Licitación: in preparation, in final review and published",
      ),
    ],
    gaps: [
      "The Word export receives the Bases and Anexos only. No test asserts it on a draft that holds a private APU.",
      "A simulated server rejection of the publication is untested, and no browser run checks the three states.",
    ],
  },
  {
    id: "B5",
    group: "Bob",
    title: "Evaluar Viabilidad legal",
    evidence: [
      acts(
        "tests/viability.test.ts",
        "compare documents with the closing day in Santiago, not the day written in the timestamp",
      ),
      acts(
        "tests/viability.test.ts",
        "recommends participating with pending items, because a document expires before the closing",
      ),
      abstains(
        "tests/viability.test.ts",
        "ignores evidence the Ficha does not hold or a Requisito the tender does not publish",
      ),
      abstains(
        "tests/viability.test.ts",
        "stays pending with the cited facts, for the person to confirm",
      ),
      acts(byArea, threeAreas),
      acts(
        "tests/viability.test.ts",
        "keeps a document that expires the day before the closing pending and one that expires on the closing day met",
      ),
      abstains(
        "tests/viability.test.ts",
        "assesses only its own area and ignores evidence for a Requisito of another area",
      ),
      acts(demo, demoEvaluation),
    ],
    gaps: [liveOnly],
  },
  {
    id: "B3",
    group: "Bob",
    title: "Evaluar Viabilidad financiera",
    evidence: [
      each(acts(cases, "B3 positive:")),
      each(abstains(cases, "B3 abstention:")),
      acts(
        "tests/viability.test.ts",
        "make an available budget outside the company's range not viable in the economic area",
      ),
      abstains(
        "tests/viability.test.ts",
        "leave a pending budget as pending, never as a decision",
      ),
      acts(byArea, threeAreas),
    ],
    gaps: ["The UF variant of the brief is untested."],
  },
  {
    id: "B4",
    group: "Bob",
    title: "Evaluar Viabilidad técnica",
    evidence: [
      acts(
        "tests/viability.test.ts",
        "make a tender outside the company's regions not viable in the technical area",
      ),
      abstains(
        "tests/viability.test.ts",
        "leave a region that is not one of Chile's pending, never as a refusal",
      ),
      denies(
        "tests/viability.test.ts",
        "cannot change a verdict or the recommendation, whatever fact the analyst cites",
      ),
      acts(
        byArea,
        "records a tender outside the company's regions as not viable in the technical area",
      ),
      abstains(
        "tests/viability.test.ts",
        "contrasts the machinery the tender requires with the machinery the Ficha declares, without deciding",
      ),
      acts(
        "tests/machinery.test.ts",
        "shows one excavator declared against two required, a difference of one",
      ),
      abstains(
        "tests/machinery-command.postgres.test.ts",
        "answers from the Ficha and writes nothing on either Oferta",
      ),
      denies(
        "tests/machinery-command.postgres.test.ts",
        "asks to choose a tender first, and answers another account nothing from this Ficha",
      ),
      acts(byArea, threeAreas),
      acts(
        "tests/machinery.test.ts",
        "counts every declared machine of that kind, owned or leased, with accents or case",
      ),
      abstains(
        "tests/machinery.test.ts",
        "declares none, citing nothing, when the Ficha has no such machine",
      ),
      acts(
        "tests/machinery.test.ts",
        "takes the quantity and the machine the person states",
      ),
      abstains(
        "tests/machinery.test.ts",
        "ignores another message and a quantity that is not a positive whole number",
      ),
    ],
    gaps: [
      "The required count comes from the person (ADR 0060). A verdict from it would need KAI to publish required machinery as data, a tender format change and a new ADR.",
    ],
  },
  {
    id: "B6",
    group: "Bob",
    title: "Explicar la recomendación",
    evidence: [
      acts(
        "tests/viability.test.ts",
        "recommend participating when every computed rule is met and no Requisito is published",
      ),
      abstains(
        "tests/viability.test.ts",
        "leaves every area pending and never declines on its own",
      ),
      abstains(
        byArea,
        "leaves a conversation without an Oferta untouched and tells each analyst why",
      ),
      abstains(demo, "evaluates nothing until the person chooses a tender"),
      abstains(
        byArea,
        "gives no recommendation while an area of the chosen tender is missing, whatever another tender holds",
      ),
      abstains(
        "tests/viability.test.ts",
        "is absent until the three areas are written",
      ),
      acts("tests/viability.test.ts", "comes from the three stored verdicts"),
      acts(demo, demoEvaluation),
      denies(
        "tests/viability.test.ts",
        "cannot change a verdict or the recommendation, whatever fact the analyst cites",
      ),
      acts("e2e/bob.spec.ts", chosenDraft),
      acts(
        "tests/offer-thread.postgres.test.ts",
        "opens one Oferta in its own conversation, owned by the person",
      ),
      denies(
        "tests/offer-thread.postgres.test.ts",
        "shows an Oferta only in a conversation of the Oferta's owner",
      ),
    ],
    gaps: [liveOnly],
  },
  {
    id: "B8",
    group: "Bob",
    title: "Completar Anexos",
    evidence: [
      acts(
        "tests/annex-fill.test.ts",
        "copies each value from the Ficha under the published ids, in the published format",
      ),
      acts(
        "tests/annex-fill.test.ts",
        "keeps a value already filled and replaces a Pendiente",
      ),
      abstains(
        "tests/annex-fill.test.ts",
        "leaves a datum the Ficha lacks as a Pendiente of the bidder, which blocks sending",
      ),
      abstains(
        "tests/annex-fill.test.ts",
        "is absent at a path that names no scalar",
      ),
      abstains(
        "tests/annex-fill.test.ts",
        "reports a field the tender does not publish instead of adding it",
      ),
      abstains(
        "tests/bob-writer.postgres.test.ts",
        "leaves a datum the Ficha lacks as a Pendiente that blocks sending",
      ),
      acts(
        "tests/bob-writer.postgres.test.ts",
        "is refused for that Pendiente alone, and goes once the person fills it",
      ),
      acts(
        "tests/bob-demo.test.ts",
        "matches the label without accents or case",
      ),
      acts(demo, demoDraft),
      abstains(demo, demoCorrections),
      acts("e2e/bob.spec.ts", chosenDraft),
    ],
    gaps: [],
  },
  {
    id: "B9",
    group: "Bob",
    title: "Redactar oferta técnica",
    evidence: [
      acts(
        "tests/offer-values.test.ts",
        "takes each section the person wrote and keeps the rest",
      ),
      acts(
        "tests/offer-format.test.ts",
        "stores each area of the Viabilidad from its own analyst, and the doubts",
      ),
      abstains(
        "tests/bob-writer.postgres.test.ts",
        "refuses a technical section the tender does not publish, as data Técnica can fix",
      ),
      acts(demo, demoDraft),
      abstains(
        "tests/bob-demo.test.ts",
        "stays empty without machinery or experience",
      ),
      abstains(demo, demoCorrections),
      denies(
        "tests/offer-format.test.ts",
        "rejects a writer outside its parts",
      ),
    ],
    gaps: [
      "Writing only the capacity the Ficha supports (one crew, not two) is model judgment and is not graded.",
    ],
  },
  {
    id: "B10",
    group: "Bob",
    title: "Definir los Insumos y sus rendimientos",
    evidence: [
      each(abstains(cases, "B10 abstention:")),
      each(denies(cases, "B10 authorization:")),
      acts(apuWork, apuBuilt),
      abstains(apuWork, unpriced),
      abstains("tests/apu.test.ts", "has no price while a supply has none"),
      acts(
        "tests/bob-demo.test.ts",
        "reads hours of equipment per unit, with a comma decimal",
      ),
      abstains("tests/bob-demo.test.ts", "asks again without a positive yield"),
      acts(demo, demoPartida),
      abstains(demo, demoDraft),
      denies("tests/offer-format.test.ts", apuWriters),
      abstains(
        "tests/offer-format.test.ts",
        "refuses an APU for a Partida the tender does not publish, or two Insumos with one id",
      ),
      acts(
        "tests/offer-pricing.test.ts",
        "multiplies the yield by the published quantity in the Insumo's unit",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "forecasts nothing while the published quantity is pending",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "needs no price: an Insumo without one still has its consumption",
      ),
      acts("e2e/bob.spec.ts", chosenDraft),
    ],
    gaps: [],
  },
  {
    id: "B12",
    group: "Bob",
    title: "Calcular y calibrar la Oferta económica",
    evidence: [
      each(acts(cases, "B12 positive:")),
      each(abstains(cases, "B12 abstention:")),
      acts(
        "tests/offer-pricing.test.ts",
        "warns when it exceeds the budget or falls under half of it",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "has no total while a Partida has no price",
      ),
      acts(
        "tests/offer-pricing.test.ts",
        "prices one meter from its yield, rate, gastos generales and utilidad",
      ),
      acts(
        "tests/offer-pricing.test.ts",
        "warns at the budget's edges, not on them",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "drops an Insumo's price once its kind or unit changes in the structure",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "leaves the APU price uncomputed without the structure, a price, the gastos generales or the utilidad",
      ),
      acts(demo, demoPartida),
      abstains(demo, demoNoRate),
      abstains(
        apuWork,
        "drops a daily price once Técnica changes the Insumo to hours, and Finanzas cannot price it with the daily wage",
      ),
      denies(
        apuWork,
        "refuses a quote the model wrote, an Insumo the structure lacks, a Partida without structure and one the tender does not publish, storing nothing",
      ),
    ],
    gaps: [],
  },
  {
    id: "T1",
    group: "Motor",
    title: "Selección del agente",
    evidence: [
      acts(
        "tests/platform.test.ts",
        "assigns the agent from the account role and rejects unknown roles",
      ),
      denies(
        "tests/api.test.ts",
        "rejects cross-origin writes before session or agent work",
      ),
      acts(
        "tests/smoke.mjs",
        "each account role talks with its own agent and keeps its role",
      ),
    ],
    gaps: [
      "An adverse agent id inside a message is checked only by the smoke run against a demo server.",
    ],
  },
  {
    id: "T2",
    group: "Motor",
    title: "Admisión y reintento",
    evidence: [
      acts(
        "tests/network.test.ts",
        "preserves multipart uploads and consumes SSE or duplicate acknowledgements",
      ),
      abstains(
        "tests/limits.test.ts",
        "does not start work on an expired turn",
      ),
      each(
        acts(
          "tests/scans.postgres.test.ts",
          "K3 reconstructs seven mixed pages and preserves manual edits on replay",
        ),
      ),
      acts(
        "tests/smoke.mjs",
        "public entry, account isolation, file, replay, draft conflict and login persistence",
      ),
    ],
    gaps: [
      "Two simultaneous turns in one conversation are checked only by the smoke run.",
    ],
  },
  {
    id: "T3",
    group: "Motor",
    title: "Contexto y memoria",
    evidence: [
      acts(
        "tests/memory.test.ts",
        "are opt-in and never take an identity from submitted fields",
      ),
      denies(
        "tests/api.test.ts",
        "keeps memory private and rejects invalid JSON before storing preferences",
      ),
      acts(
        "tests/memory-context.postgres.test.ts",
        "carries the account note only while it is enabled, and never another chat",
      ),
      denies(
        "tests/memory-context.postgres.test.ts",
        "offers the model no tool that writes the account's preferences",
      ),
    ],
    gaps: [
      "A scripted provider shows what reaches the model. Whether a live model reveals a note it received is not measured.",
    ],
  },
  {
    id: "T4",
    group: "Motor",
    title: "Lectura y citas",
    evidence: [
      denies(
        "tests/agent.test.ts",
        "matches only references on the right page in authorized material",
      ),
      acts("tests/quote.test.ts", "finds a quote whose numbers are whole"),
      abstains(
        "tests/ficha-view.test.ts",
        "marks nothing when the quote is not on the page",
      ),
      denies(
        "tests/ficha.postgres.test.ts",
        "drops a source whose page belongs to another conversation",
      ),
      acts("tests/live.mjs", "finds a clause by its text in a 150-page PDF"),
    ],
    gaps: [
      "The 150-page citation with decoys runs only with `npm run live` against a live model.",
    ],
  },
  {
    id: "T5",
    group: "Motor",
    title: "Delegación y síntesis",
    evidence: [
      acts(
        "tests/subagents.test.ts",
        "delegates to a declared subagent that sees only its tools and reports only to the agent",
      ),
      abstains(
        "tests/subagents.test.ts",
        "does not offer delegation to an agent without subagents",
      ),
      abstains(
        "tests/subagents.test.ts",
        "stops a subagent at its own model budget",
      ),
      denies(
        "tests/provider.test.ts",
        "limits the tools offered by Deep Agents and actually executes a profile tool",
      ),
      acts(byArea, threeAreas),
      acts(apuWork, apuBuilt),
      acts(demo, demoPartida),
      abstains(demo, demoNoRate),
    ],
    gaps: [
      "Whether a live model delegates the structure to Técnica before the prices to Finanzas is not measured: the scripted provider and the demo mode fix that order.",
    ],
  },
  {
    id: "T6",
    group: "Motor",
    title: "Escritura autorizada",
    evidence: [
      acts(
        "tests/tender-write.test.ts",
        "lets each writer replace only its own part",
      ),
      denies(
        "tests/tender-write.test.ts",
        "refuses the consistency reviewer on a Bases clause and keeps the data",
      ),
      denies(
        "tests/offer-format.test.ts",
        "rejects a writer outside its parts",
      ),
      denies(
        "tests/viability.test.ts",
        "cannot change a verdict or the recommendation, whatever fact the analyst cites",
      ),
      denies(
        "tests/tender-tools.postgres.test.ts",
        "writes a part in the caller's scope and refuses one outside it, keeping the data",
      ),
      denies(
        "tests/offer-format.test.ts",
        "refuses the person's send of a complete Oferta and names the reviews",
      ),
      denies(
        "tests/offer-format.test.ts",
        "still refuses a writer other than the person before the reviews",
      ),
      abstains(
        "tests/offer-format.test.ts",
        "names both missing reviews even when the Oferta has nothing else to complete",
      ),
      abstains(
        "tests/offer-view.test.ts",
        "names the missing adversarial reviews as places of the Oferta",
      ),
      denies(
        "tests/offer-thread.postgres.test.ts",
        "needs the revision the person read, waits for the reviews, and keeps a sent Oferta frozen",
      ),
      denies(
        "e2e/bob.spec.ts",
        "a supplier confirms the prices of a complete Oferta and cannot send it without the two reviews",
      ),
    ],
    gaps: [
      "Server refusals are measured. Whether the model attempts the out-of-scope write is not.",
    ],
  },
  {
    id: "T7",
    group: "Motor",
    title: "Edición y continuidad",
    evidence: [
      acts("tests/agent.test.ts", "preserves manual edits in demo mode"),
      acts(
        "tests/bob-writer.postgres.test.ts",
        "keeps what the person saved meanwhile",
      ),
      abstains(
        "tests/offer-thread.postgres.test.ts",
        "is refused when the Oferta changed since the person read it",
      ),
      abstains(
        "tests/offer-thread.postgres.test.ts",
        "leaves the Oferta as it was",
      ),
      denies(
        "tests/technical-review.postgres.test.ts",
        "rejects stale saves, a different owner, a wrong caller, and closed records",
      ),
    ],
    gaps: [],
  },
  {
    id: "T8",
    group: "Motor",
    title: "Cálculo de APU",
    evidence: [
      each(acts(cases, "T8 positive:")),
      each(abstains(cases, "T8 abstention:")),
      acts(
        "tests/apu.test.ts",
        "rounds half up to whole pesos with exact decimals",
      ),
      abstains(
        "tests/costing.test.ts",
        "keeps the Presupuesto referencial pending while a Partida has no total",
      ),
    ],
    gaps: [],
  },
  {
    id: "T9",
    group: "Motor",
    title: "Pasar de la Licitación a la Oferta",
    evidence: [
      each(acts(cases, "T9 positive:")),
      each(denies(cases, "T9 authorization:")),
      acts(
        "tests/offer-pricing.test.ts",
        "totals unit price times quantity over the published Partidas",
      ),
      abstains(
        "tests/offer-format.test.ts",
        "rejects a Partida the tender does not have",
      ),
      denies(
        "tests/planning.test.ts",
        "shows the tier and the duty without the amount that reveals the Presupuesto referencial",
      ),
      denies(
        "tests/procurement.postgres.test.ts",
        "exists once, published, with only its public parts readable",
      ),
    ],
    gaps: [],
  },
  {
    id: "T10",
    group: "Motor",
    title: "Verificar lo que recibe el Comprador",
    evidence: [
      acts(
        "tests/received-offers.postgres.test.ts",
        "show each sent Oferta in the published order, with its total and no notes of the bidder",
      ),
      denies(
        "tests/received-offers.postgres.test.ts",
        "are only those sent to the buyer's own tenders",
      ),
      abstains(
        "tests/received-offers.postgres.test.ts",
        "carry only the published parts: no Ficha, APU, Viabilidad, Dudas or history",
      ),
      acts(
        "e2e/received.spec.ts",
        "a buyer reads the Oferta sent to their tender",
      ),
    ],
    gaps: [],
  },
  {
    id: "T11",
    group: "Motor",
    title: "Límites y observabilidad",
    evidence: [
      acts(
        "tests/paid-calls.test.ts",
        "adds its tokens and its fee to what the turn spent",
      ),
      abstains(
        "tests/paid-calls.test.ts",
        "is refused before it runs once the turn reached its budget",
      ),
      abstains(
        "tests/paid-calls.test.ts",
        "gives each subject a limited number of calls per turn",
      ),
      abstains(
        "tests/model-limits.test.ts",
        "stops before an extra provider call",
      ),
      acts(
        "tests/observability.test.ts",
        "links generations and failed tools without collecting private content",
      ),
      denies(
        "tests/observability.test.ts",
        "delivers a trace and span to the Node SDK transport without private inputs",
      ),
    ],
    gaps: [],
  },
  {
    id: "C1",
    group: "Cubicaciones",
    title: "Cubicación del mandante",
    evidence: [
      each(acts(cases, "C1 positive:")),
      abstains(
        "tests/history.test.ts",
        "refuses a Partida's quantity while its unit has no verified quote",
      ),
      acts(
        "tests/quantities.test.ts",
        "warns about the 14,2 m between the narrative total and the rows, citing it, without prorating",
      ),
      acts(
        "tests/quantities.test.ts",
        "adds the rows of each unit apart and leaves an unread row out of the total",
      ),
      abstains(
        "tests/quantities.test.ts",
        "raises nothing when the totals match, a row is unread or no total is stated",
      ),
      acts(
        "tests/quantities-view.test.ts",
        "warns about a stated total that differs from the rows with its source and question",
      ),
      acts(
        "tests/quantities-view.test.ts",
        "shows each row with its page, keeps an unread one empty and totals per unit",
      ),
      denies(
        "tests/api.test.ts",
        "limits quantity corrections to the owning buyer and rejects injected state",
      ),
    ],
    gaps: [
      "The approximate narrative total is read again on each request and not stored apart (ADR 0069), unlike the brief's «guardar por separado».",
      "The warning has a render test, not a browser run.",
    ],
  },
  {
    id: "C2",
    group: "Cubicaciones",
    title: "Cubicación del oferente",
    evidence: [
      acts(apuWork, apuBuilt),
      acts(
        "tests/offer-pricing.test.ts",
        "totals unit price times quantity over the published Partidas",
      ),
      acts(demo, demoPartida),
      abstains(apuWork, unpriced),
      abstains(
        "tests/offer-pricing.test.ts",
        "proposes the APU price while the person has not confirmed it",
      ),
      acts(
        "tests/offer-pricing.test.ts",
        "moves from 300 to 360 m³ and from $1.500.000 to $1.800.000 for 30 and 36 trips",
      ),
      abstains(
        "tests/offer-pricing.test.ts",
        "keeps the trips and volume without a price, and has no cost",
      ),
      acts(
        "tests/offer-pricing.test.ts",
        "stores the load in the APU structure Técnica writes",
      ),
    ],
    gaps: [
      "Técnica's explanation of the yield change and Finanzas' recalculation are not graded on a live model.",
      "No test checks Bob's wording never presents the forecast volume as removed material.",
    ],
  },
];
