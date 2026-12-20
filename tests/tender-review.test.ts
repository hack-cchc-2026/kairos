import { describe, expect, it } from "vitest";
import { demoTender } from "../src/tenders/demo";
import { draftBases, draftingInput, type Draft } from "../src/tenders/drafting";
import { regulationArticle } from "../src/tenders/norm";
import { citedText, type Finding } from "../src/tenders/passages";
import { approvalList, reviewTender } from "../src/tenders/review";
import {
  applyTenderWrite,
  checkPublish,
  publishIssues,
  Rejected,
} from "../src/tenders/rules";
import {
  tenderDocument,
  tenderParts,
  type TenderDocument,
  type TenderWrite,
} from "../src/tenders/schema";
import { linkedOnlyTo } from "./unlinked";

type Schedule = NonNullable<TenderDocument["schedule"]>;
type Clause = NonNullable<TenderDocument["bases"]>["technical"][number];
type Criterion = NonNullable<TenderDocument["criteria"]>["items"][number];
type Approval = NonNullable<TenderDocument["approvals"]>[number];

const now = new Date("2026-12-18T09:00:00-03:00");

const review = (data: TenderDocument) => reviewTender(data, now);

type Summary = Pick<Finding, "id" | "severity" | "role" | "article"> & {
  paths: string[];
};

const summary = (data: TenderDocument): Summary[] =>
  review(data).map(({ id, severity, role, article, citations }) => ({
    id,
    severity,
    role,
    article,
    paths: citations.map((citation) => citation.path),
  }));

const [guaranteeClause, finesClause] = demoTender.bases.administrative;
const [scopeClause, disposalClause] = demoTender.bases.technical;
const [economic, experience, technical] = demoTender.criteria.items;
const [identification, offerRequisite, machinery, priceRequisite, bond] =
  demoTender.requisites;
const [firstItem, ...otherItems] = demoTender.items;

const withSchedule = (changes: Partial<Schedule>): TenderDocument => ({
  ...demoTender,
  schedule: { ...demoTender.schedule, ...changes },
});

const withAdministrative = (...administrative: Clause[]): TenderDocument => ({
  ...demoTender,
  bases: { ...demoTender.bases, administrative },
});

const withTechnical = (...technical: Clause[]): TenderDocument => ({
  ...demoTender,
  bases: { ...demoTender.bases, technical },
});

const withCriteria = (...items: Criterion[]): TenderDocument => ({
  ...demoTender,
  criteria: { ...demoTender.criteria, items },
});

const article = regulationArticle;

const clause = (id: string, title: string, text: string): Clause => ({
  id,
  title,
  text,
  origin: { kind: "requirement" },
});

const waiver = clause(
  "a3",
  "Garantía de fiel cumplimiento",
  "No se exigirá garantía de fiel cumplimiento.",
);

const withSpecification = (specifications: string): TenderDocument => ({
  ...demoTender,
  items: [{ ...firstItem, specifications }, ...otherItems],
});

const withClause = (text: string) =>
  withAdministrative(
    guaranteeClause,
    finesClause,
    clause("a3", "Condiciones de la oferta", text),
  );

const [identificationForm, experienceForm, startForm] = demoTender.annexes;

const withOfferAnnex = (text: string): TenderDocument => ({
  ...withClause(text),
  annexes: [
    identificationForm,
    experienceForm,
    { ...startForm, title: "Oferta económica" },
  ],
});

const withFines = (text: string) =>
  withAdministrative(guaranteeClause, { ...finesClause, text });

const ninetyPercent = withCriteria(economic, experience, {
  ...technical,
  weight: 5,
});

const shortTerm = withSchedule({ closing: "2027-01-12T15:00:00-03:00" });

const cases: [string, TenderDocument, Summary[]][] = [
  [
    "a missing Requisito list breaks the minimum content",
    { ...demoTender, requisites: [] },
    [
      {
        id: "minimum-content-1",
        severity: "blocking",
        article: article(41),
        paths: [],
      },
    ],
  ],
  [
    "missing Anexos break the minimum content",
    { ...demoTender, annexes: undefined },
    [
      {
        id: "minimum-content-1",
        severity: "blocking",
        article: article(41),
        paths: [],
      },
    ],
  ],
  [
    "for the Requirente, technical Bases that only defer their content",
    withTechnical(
      clause(
        "t1",
        "Especificaciones técnicas",
        "El detalle será informado tras la adjudicación.",
      ),
    ),
    [
      {
        id: "minimum-content-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["bases.technical.t1.text"],
      },
    ],
  ],
  [
    "for Abastecimiento, payment terms left for after the contract",
    {
      ...demoTender,
      general: {
        ...demoTender.general,
        contract: {
          ...demoTender.general.contract,
          paymentTerms:
            "La forma de pago se definirá una vez firmado el contrato.",
        },
      },
    },
    [
      {
        id: "minimum-content-1",
        severity: "warning",
        role: "procurement",
        article: article(41),
        paths: ["general.contract.paymentTerms"],
      },
    ],
  ],
  [
    "for the Requirente, a Partida whose specifications only defer them",
    withSpecification(
      "Las especificaciones serán informadas tras la adjudicación.",
    ),
    [
      {
        id: "minimum-content-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "weights that sum 90 cite every weight",
    ninetyPercent,
    [
      {
        id: "criteria-total-1",
        severity: "blocking",
        article: article(55),
        paths: [
          "criteria.items.c-economic.weight",
          "criteria.items.c-experience.weight",
          "criteria.items.c-technical.weight",
        ],
      },
    ],
  ],
  [
    "a missing tie-break rule",
    { ...demoTender, criteria: { items: demoTender.criteria.items } },
    [
      {
        id: "tie-break-1",
        severity: "blocking",
        article: article(55),
        paths: [],
      },
    ],
  ],
  [
    "no criterion weighs the price",
    withCriteria(
      {
        ...economic,
        name: "Plazo de inicio",
        formula: "(plazo mínimo ofertado / plazo de la oferta) × 100",
      },
      experience,
      technical,
    ),
    [
      {
        id: "economic-criterion-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: [
          "criteria.items.c-economic.formula",
          "criteria.items.c-experience.formula",
          "criteria.items.c-technical.formula",
        ],
      },
    ],
  ],
  [
    "for Abastecimiento, every Criterio formula a ratio of an offered value other than the price",
    withCriteria(
      {
        ...economic,
        name: "Plazo de inicio",
        formula: "(plazo mínimo ofertado / plazo de la oferta) × 100",
      },
      experience,
      {
        ...technical,
        formula: "(garantía de la oferta / máxima garantía ofertada) × 100",
      },
    ),
    [
      {
        id: "economic-criterion-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: [
          "criteria.items.c-economic.formula",
          "criteria.items.c-experience.formula",
          "criteria.items.c-technical.formula",
        ],
      },
    ],
  ],
  [
    "a criterion that says it does not consider the price",
    withCriteria(
      {
        ...economic,
        name: "Plazo de inicio",
        formula:
          "(plazo mínimo / plazo de la oferta) × 100. No se considera el precio.",
      },
      experience,
      technical,
    ),
    [
      {
        id: "economic-criterion-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: [
          "criteria.items.c-economic.formula",
          "criteria.items.c-experience.formula",
          "criteria.items.c-technical.formula",
        ],
      },
    ],
  ],
  [
    "for Abastecimiento, an economic criterion whose formula scores no price",
    withCriteria(
      { ...economic, formula: "puntaje asignado por la comisión sobre 100" },
      experience,
      technical,
    ),
    [
      {
        id: "economic-criterion-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: ["criteria.items.c-economic.formula"],
      },
    ],
  ],
  [
    "a criterion scores compliance with formal requirements",
    withCriteria(
      economic,
      experience,
      { ...technical, weight: 10 },
      {
        id: "c-formal",
        name: "Cumplimiento de requisitos formales",
        weight: 5,
        formula: "100 si presenta todos los antecedentes, 0 si no",
      },
    ),
    [
      {
        id: "compliance-score-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: [
          "criteria.items.c-formal.name",
          "criteria.items.c-formal.formula",
        ],
      },
    ],
  ],
  [
    "a criterion that gives points for a municipal license",
    withCriteria(
      economic,
      experience,
      { ...technical, weight: 10 },
      {
        id: "c-formal",
        name: "Antecedentes",
        weight: 5,
        formula: "20 puntos por presentar patente municipal vigente",
      },
    ),
    [
      {
        id: "compliance-score-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: ["criteria.items.c-formal.formula"],
      },
    ],
  ],
  [
    "for Abastecimiento, a criterion that names a legal document without saying how it scores",
    withCriteria(
      economic,
      experience,
      { ...technical, weight: 10 },
      {
        id: "c-formal",
        name: "Antecedentes",
        weight: 5,
        formula: "puntaje de la comisión sobre 100",
        description: "Se revisa la patente municipal vigente.",
      },
    ),
    [
      {
        id: "compliance-score-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: ["criteria.items.c-formal.description"],
      },
    ],
  ],
  [
    "for Legal, a closing date 25 days after publication in an LR tender",
    shortTerm,
    [
      {
        id: "minimum-term-1",
        severity: "warning",
        role: "legal",
        article: article(46),
        paths: ["schedule.publication", "schedule.closing"],
      },
    ],
  ],
  [
    "for Legal, a procedure type that does not match its amount in UTM",
    { ...demoTender, procedure: { ...demoTender.procedure, type: "LP" } },
    [
      {
        id: "procedure-tier-1",
        severity: "warning",
        role: "legal",
        article: undefined,
        paths: ["procedure.type", "procedure.utm"],
      },
    ],
  ],
  [
    "for Legal, an LR tender without a performance guarantee",
    {
      ...withAdministrative(finesClause),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["procedure.utm"],
      },
    ],
  ],
  [
    "for Legal, a performance guarantee below 5%, and its contradiction",
    withAdministrative(
      { ...guaranteeClause, text: guaranteeClause.text.replace("5%", "2%") },
      finesClause,
    ),
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text"],
      },
      {
        id: "guarantee-2",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "requisites.r5.description"],
      },
    ],
  ],
  [
    "for Legal, a clause titled for a guarantee and a Requisito that state different amounts",
    {
      ...demoTender,
      requisites: [
        identification,
        offerRequisite,
        machinery,
        priceRequisite,
        { ...bond, description: bond.description.replace("5%", "10%") },
      ],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "requisites.r5.description"],
      },
    ],
  ],
  [
    "for Legal, fines that may reach 40% of the contract",
    withAdministrative(guaranteeClause, {
      ...finesClause,
      text: finesClause.text.replace("30%", "40%"),
    }),
    [
      {
        id: "fine-cap-1",
        severity: "warning",
        role: "legal",
        article: article(136),
        paths: ["bases.administrative.a2.text"],
      },
    ],
  ],
  [
    "for Legal, fines without a cap",
    withAdministrative(guaranteeClause, {
      ...finesClause,
      text: "Las multas se aplican después de oír los descargos del adjudicado.",
    }),
    [
      {
        id: "fine-cap-1",
        severity: "warning",
        role: "legal",
        article: article(136),
        paths: ["bases.administrative.a2.text"],
      },
    ],
  ],
  [
    "for Legal, a waived performance guarantee in an LR tender",
    {
      ...withAdministrative(finesClause, waiver),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["procedure.utm", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, a waiver of the guarantee a clause titled for it requires",
    {
      ...withAdministrative(guaranteeClause, finesClause, waiver),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, a clause that waives the performance guarantee a Requisito names without a verb",
    withAdministrative(finesClause, waiver),
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["requisites.r5.description", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, a clause that waives the performance guarantee another clause requires",
    withAdministrative(
      clause(
        "a1",
        "Garantía de fiel cumplimiento",
        "El adjudicado deberá entregar una garantía de fiel cumplimiento por el 5% del precio neto del contrato.",
      ),
      finesClause,
      waiver,
    ),
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, an LR tender that waives both guarantees in coordinated sentences",
    {
      ...withAdministrative(
        finesClause,
        clause(
          "a3",
          "Garantías",
          "No se exige garantía de seriedad de la oferta ni de fiel cumplimiento. No se exigen las garantías de fiel cumplimiento y de seriedad de la oferta.",
        ),
      ),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: [
          "procedure.utm",
          "bases.administrative.a3.text",
          "bases.administrative.a3.text",
        ],
      },
    ],
  ],
  [
    "for Legal, two bid bonds, in CLP and in pesos, that disagree",
    {
      ...withAdministrative(
        guaranteeClause,
        finesClause,
        clause(
          "a3",
          "Garantía de seriedad de la oferta",
          "La garantía de seriedad de la oferta es de $1.000.000.",
        ),
      ),
      requisites: [
        ...demoTender.requisites,
        {
          id: "r6",
          stage: "offer",
          category: "administrative",
          description:
            "Se exige una garantía de seriedad de la oferta por 500.000 CLP.",
        },
      ],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(52),
        paths: ["bases.administrative.a3.text", "requisites.r6.description"],
      },
    ],
  ],
  [
    "for Legal, a bid bond amount a Requisito names without a verb",
    {
      ...withAdministrative(
        guaranteeClause,
        finesClause,
        clause(
          "a3",
          "Garantía de seriedad de la oferta",
          "La garantía de seriedad de la oferta es de $2.000.000 y se devuelve tras la adjudicación.",
        ),
      ),
      requisites: [
        ...demoTender.requisites,
        {
          id: "r6",
          stage: "offer",
          category: "administrative",
          description: "Garantía de seriedad de la oferta por $1.000.000",
        },
      ],
    },
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(52),
        paths: ["bases.administrative.a3.text", "requisites.r6.description"],
      },
    ],
  ],
  [
    "for Legal, a guarantee that states no amount",
    withAdministrative(
      guaranteeClause,
      finesClause,
      clause(
        "a3",
        "Garantía de seriedad de la oferta",
        "Los oferentes entregan una garantía de seriedad de la oferta.",
      ),
    ),
    [
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(52),
        paths: ["bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, a fine stated in the payment clause",
    withAdministrative(
      guaranteeClause,
      finesClause,
      clause(
        "a3",
        "Forma de pago",
        "Del estado de pago se descuenta una multa diaria de 5% por atraso.",
      ),
    ),
    [
      {
        id: "legal-value-1",
        severity: "warning",
        role: "legal",
        article: undefined,
        paths: ["bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, a guarantee amount stated in the payment clause",
    withAdministrative(
      guaranteeClause,
      finesClause,
      clause(
        "a3",
        "Forma de pago",
        "Del primer estado de pago se retiene el 5% como garantía de fiel cumplimiento.",
      ),
    ),
    [
      {
        id: "legal-value-1",
        severity: "warning",
        role: "legal",
        article: undefined,
        paths: ["bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Abastecimiento, a score promised outside the evaluation",
    withClause(
      "Las ofertas que acrediten certificación de calidad obtendrán un mayor puntaje.",
    ),
    [
      {
        id: "evaluation-mention-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: ["bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Legal, fines of 1% a day with no cap in total",
    withFines(
      "Las multas son de 1% del precio del contrato por cada día de atraso.",
    ),
    [
      {
        id: "fine-cap-1",
        severity: "warning",
        role: "legal",
        article: article(136),
        paths: ["bases.administrative.a2.text"],
      },
    ],
  ],
  [
    "for Legal, a fine percentage that is neither a rate nor a cap",
    withFines("Las multas son de 5% del precio del contrato."),
    [
      {
        id: "fine-cap-1",
        severity: "warning",
        role: "legal",
        article: article(136),
        paths: ["bases.administrative.a2.text"],
      },
    ],
  ],
  [
    "for the Requirente, a specification that names a brand without an equivalent",
    withSpecification(
      "Se usa una retroexcavadora marca Caterpillar modelo 420F.",
    ),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for the Requirente, a specification that requires a named model without the word brand",
    withSpecification("Se exigirá una retroexcavadora Caterpillar 420."),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for the Requirente, a specification that names a model and refuses equivalents",
    withSpecification(
      "Se exige una retroexcavadora Caterpillar 420; no se aceptan equipos equivalentes.",
    ),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for the Requirente, a machine demanded with its maker's name",
    withSpecification("Se exige una retroexcavadora Caterpillar."),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for the Requirente, a model whose sentence opens equivalents only for another product",
    withSpecification(
      "Se exige una retroexcavadora Caterpillar 420. Se acepta un camión Volvo FH16 o equivalente.",
    ),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for the Requirente, a model named only as a reference",
    withSpecification(
      "Retroexcavadora tipo Caterpillar 420, a modo de referencia.",
    ),
    [
      {
        id: "brand-1",
        severity: "warning",
        role: "requester",
        article: article(41),
        paths: ["items.p1.specifications"],
      },
    ],
  ],
  [
    "for Legal, a clause that cites the repealed regulation",
    withAdministrative(
      {
        ...guaranteeClause,
        origin: { kind: "regulation", article: "D.S. N° 250, art. 68" },
      },
      finesClause,
    ),
    [
      {
        id: "repealed-norm-1",
        severity: "warning",
        role: "legal",
        article: undefined,
        paths: ["bases.administrative.a1.origin.article"],
      },
    ],
  ],
  [
    "for Legal, a Decreto N° 250 whose issuer the text does not name",
    withFines(
      "Las multas se aplican según el Decreto 250 y no superan en conjunto el 30% del precio del contrato.",
    ),
    [
      {
        id: "repealed-norm-1",
        severity: "warning",
        role: "legal",
        article: undefined,
        paths: ["bases.administrative.a2.text"],
      },
    ],
  ],
  [
    "for Abastecimiento, the previous tender's ID left in a clause",
    withTechnical(
      {
        ...scopeClause,
        text: "Las consultas de la licitación 2345-96-LR26 se responden en el foro.",
      },
      disposalClause,
    ),
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.technical.t1.text", "previousTender.code"],
      },
    ],
  ],
  [
    "for Abastecimiento, the previous tender's award date left in a clause",
    withTechnical(scopeClause, {
      ...disposalClause,
      text: "El servicio comienza el 23 de octubre de 2026.",
    }),
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.technical.t2.text", "previousTender.awardedOn"],
      },
    ],
  ],
  [
    "for Finanzas, the previous tender's estimated amount left in a clause",
    withClause("El monto estimado del servicio es de $500.000.000."),
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "finance",
        article: undefined,
        paths: [
          "bases.administrative.a3.text",
          "previousTender.estimatedAmount",
        ],
      },
    ],
  ],
  [
    "for Abastecimiento, the previous tender's closing date left in a clause",
    {
      ...withClause("El servicio se inicia el 20-08-2026."),
      previousTender: { ...demoTender.previousTender, closedOn: "2026-08-20" },
    },
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "previousTender.closedOn"],
      },
    ],
  ],
  [
    "for Finanzas, a previous amount after a previa that names no earlier tender",
    withClause(
      "Previa aprobación, se deberá actualizar el monto de $500.000.000.",
    ),
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "finance",
        article: undefined,
        paths: [
          "bases.administrative.a3.text",
          "previousTender.estimatedAmount",
        ],
      },
    ],
  ],
  [
    "the award date before the opening",
    withSchedule({ award: "2027-01-15T15:00:00-03:00" }),
    [
      {
        id: "schedule-order-1",
        severity: "blocking",
        article: undefined,
        paths: ["schedule.opening", "schedule.award"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that gives the contract another duration",
    withTechnical(
      {
        ...scopeClause,
        text:
          scopeClause.text +
          " El contrato dura 24 meses desde el acta de inicio.",
      },
      disposalClause,
    ),
    [
      {
        id: "contract-duration-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["general.contract.durationMonths", "bases.technical.t1.text"],
      },
    ],
  ],
  [
    "for Finanzas, a clause that states another available budget",
    withAdministrative(guaranteeClause, finesClause, {
      id: "a3",
      title: "Presupuesto",
      text: "El presupuesto disponible es de $450.000.000 impuestos incluidos.",
      origin: { kind: "requirement" },
    }),
    [
      {
        id: "budget-amount-1",
        severity: "warning",
        role: "finance",
        article: undefined,
        paths: ["budget.available", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that renews the contract after another initial term",
    withClause("El contrato dura 24 meses, renovable por 12 meses."),
    [
      {
        id: "contract-duration-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: [
          "general.contract.durationMonths",
          "bases.administrative.a3.text",
        ],
      },
    ],
  ],
  [
    "for Finanzas, a budget the clause does not call available",
    withClause("El presupuesto es de $450.000.000."),
    [
      {
        id: "budget-amount-1",
        severity: "warning",
        role: "finance",
        article: undefined,
        paths: ["budget.available", "bases.administrative.a3.text"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that states another closing day than the Cronograma",
    withClause(
      "El cierre de ofertas es el 22 de enero de 2027 a las 15:00 horas.",
    ),
    [
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that closes the offers at noon instead of 15:00",
    withClause("El cierre de ofertas será el 20 de enero de 2027 al mediodía."),
    [
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ],
  ],
  [
    "for Abastecimiento, a closing date carried over from the previous tender",
    {
      ...withClause(
        "Por continuidad con el proceso anterior, el cierre de ofertas es el 20-08-2026.",
      ),
      previousTender: { ...demoTender.previousTender, closedOn: "2026-08-20" },
    },
    [
      {
        id: "leftover-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "previousTender.closedOn"],
      },
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ],
  ],
  [
    "for Abastecimiento, a closing day the sentence does not bind to the milestone",
    withClause(
      "Las ofertas se reciben hasta el cierre de ofertas, el 22 de enero de 2027 a las 15:00 horas.",
    ),
    [
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ],
  ],
  [
    "for Abastecimiento, another closing day under a condition",
    withClause(
      "El cierre de ofertas es el 22 de enero de 2027, salvo que se publique una prórroga.",
    ),
    [
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that dates two milestones at once",
    withClause("La visita a terreno y la apertura son el 06-01-2027."),
    [
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.opening"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that sends the economic offer to another Anexo",
    withOfferAnnex(
      "La oferta económica se presenta en el formulario del Anexo 2.",
    ),
    [
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ],
  ],
  [
    "for Abastecimiento, a clause that sends the economic offer to Anexo N. 2",
    withOfferAnnex(
      "La oferta económica se presenta en el formulario del Anexo N. 2.",
    ),
    [
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ],
  ],
  [
    "for Abastecimiento, another Anexo's title the sentence does not bind",
    withOfferAnnex(
      "Según el Anexo 2, la experiencia se compara con la oferta económica.",
    ),
    [
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ],
  ],
  [
    "for Abastecimiento, an economic offer asked in an Anexo when no Anexo holds it",
    {
      ...withClause("La oferta económica se presenta en el Anexo N° 2."),
      annexes: [identificationForm, experienceForm],
      requisites: [
        identification,
        offerRequisite,
        machinery,
        {
          ...priceRequisite,
          description:
            "Ofertar un precio unitario neto por cada Partida en la oferta económica.",
        },
        bond,
      ],
    },
    [
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-2.title"],
      },
    ],
  ],
  [
    "for Abastecimiento, a reference to an Anexo that does not exist",
    withClause("Los equipos se declaran en el Anexo N° 7."),
    [
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text"],
      },
    ],
  ],
];

describe("reviewing a draft tender", () => {
  it("finds nothing in the demo tender", () => {
    expect(review(demoTender)).toEqual([]);
  });

  it("keeps a deliberate mention of the previous tender", () => {
    expect(demoTender.general.description).toContain("2345-96-LR26");
    expect(review(demoTender)).toEqual([]);
  });

  it.each(cases)("flags %s", (_, data, expected) => {
    expect(summary(data)).toEqual(expected);
  });

  it("states the sum of the weights and the term of the tier", () => {
    const [weights] = review(ninetyPercent);
    const [term] = review(shortTerm);

    expect(weights.description).toContain("90");
    expect(term.description).toContain("25");
    expect(term.description).toContain("30");
  });

  it("states each stand-in value as unconfirmed, for Legal", () => {
    const standIns = cases.flatMap(([, data]) =>
      review(data).filter((finding) =>
        finding.description.includes("provisional"),
      ),
    );

    expect(
      standIns.map(({ severity, role, description }) => ({
        severity,
        role,
        description,
      })),
    ).toEqual(
      [
        /plazo provisional del tramo LR es de 30 días .*, que el corpus aún no confirma/,
        /umbrales provisionales de los tramos, que el corpus aún no confirma/,
        /umbral provisional de 1\.000 UTM, que el corpus aún no confirma/,
        /rango provisional de 5% a 30% .*, que el corpus aún no confirma/,
        /tope provisional de 30%, que el corpus aún no confirma/,
        /umbral provisional de 1\.000 UTM, que el corpus aún no confirma/,
        /umbral provisional de 1\.000 UTM, que el corpus aún no confirma/,
      ].map((pattern) => ({
        severity: "warning",
        role: "legal",
        description: expect.stringMatching(pattern),
      })),
    );
  });

  it("gives each guarantee in a clause its own amount", () => {
    const both = withAdministrative(
      {
        ...guaranteeClause,
        text: "Seriedad: 2% del monto ofertado. Fiel cumplimiento: 5% del precio neto del contrato.",
      },
      finesClause,
    );

    expect(review(both)).toEqual([]);
  });

  it("reads a per-day maximum as a daily rate, not as the total cap", () => {
    const [perDay] = review(
      withFines(
        "Las multas son de hasta 1% del precio del contrato por cada día de atraso.",
      ),
    );

    expect(perDay).toMatchObject({
      id: "fine-cap-1",
      severity: "warning",
      role: "legal",
      description: expect.stringContaining("sin un tope"),
    });
  });

  it("tells a daily fine without a cap from a fine it cannot resolve", () => {
    const [daily] = review(
      withFines(
        "Las multas son de 1% del precio del contrato por cada día de atraso.",
      ),
    );
    const [unresolved] = review(
      withFines("Las multas son de 5% del precio del contrato."),
    );
    const [capped] = review(
      withFines(
        "Las multas son de 1% del precio del contrato por cada día de atraso, con un tope de 20% del precio del contrato.",
      ),
    );

    expect(daily.description).toContain("sin un tope");
    expect(unresolved.description).toContain("5%");
    expect(unresolved.description).not.toContain("sin un tope");
    expect(capped).toBeUndefined();
  });

  it("tells a municipal Decreto N° 250 from the repealed regulation", () => {
    const citing = (text: string) =>
      review(withTechnical(scopeClause, { ...disposalClause, text })).map(
        ({ id, severity, role, description }) => ({
          id,
          severity,
          role,
          description,
        }),
      );

    expect(
      citing(
        "Los residuos se disponen según el Decreto N° 250 de la Municipalidad de Las Condes.",
      ),
    ).toEqual([]);
    expect(
      citing(
        "Los residuos se disponen según el D.S. N° 250, de 2004, de Hacienda.",
      ),
    ).toEqual([
      {
        id: "repealed-norm-1",
        severity: "warning",
        role: "legal",
        description: expect.stringContaining("Legal debe confirmar"),
      },
    ]);
  });

  it("identifies the repealed regulation by its number, year and issuer, for Legal", () => {
    const citing = (text: string) =>
      withTechnical(scopeClause, { ...disposalClause, text });
    const read = (text: string) =>
      review(citing(text)).map(({ id, severity, role, citations }) => ({
        id,
        severity,
        role,
        citations,
      }));
    const warned = (quote: string) => [
      {
        id: "repealed-norm-1",
        severity: "warning",
        role: "legal",
        citations: [{ path: "bases.technical.t2.text", quote }],
      },
    ];
    const repealed =
      "Los residuos se disponen según el D.S. N.º 250, de 2004, del Ministerio de Hacienda.";
    const undated = "Los residuos se disponen según el Decreto 250 de 2004.";

    expect(read(repealed)).toEqual(warned(repealed));
    expect(
      read(
        "Los residuos se disponen según el D.S. N° 250 de 2016 del Ministerio de Salud.",
      ),
    ).toEqual([]);
    expect(read(undated)).toEqual(warned(undated));
    expect(() =>
      checkPublish(
        {
          status: "draft",
          data: citing(repealed),
          confirmedAmount: demoTender.budget.available,
        },
        "kai",
        now,
      ),
    ).not.toThrow();
  });

  it("finds the price in a formula over the total amount offered", () => {
    const total = withCriteria(
      {
        ...economic,
        name: "Monto de la oferta",
        formula: "(monto total ofertado mínimo / monto total ofertado) × 100",
      },
      experience,
      technical,
    );

    expect(review(total)).toEqual([]);
  });

  it("accepts a statement that legal compliance earns no points", () => {
    const stated = withCriteria(economic, experience, {
      ...technical,
      description: "El cumplimiento de requisitos formales no otorga puntaje.",
    });

    expect(review(stated)).toEqual([]);
  });

  it("never blocks on a stand-in value alone", () => {
    const blocking = cases.flatMap(([, data]) =>
      review(data).filter(
        (finding) =>
          finding.severity === "blocking" &&
          (finding.id.startsWith("procedure-tier") ||
            finding.id.startsWith("minimum-term") ||
            ((finding.article === article(121) ||
              finding.article === article(136)) &&
              finding.citations.length < 2)),
      ),
    );

    expect(blocking).toEqual([]);
  });

  it("blocks only on structured data and an expired closing date", () => {
    const structured = new Set([
      "minimum-content",
      "criteria-total",
      "tie-break",
      "schedule-order",
      "closing-date",
    ]);
    const blocking = cases.flatMap(([, data]) =>
      review(data).flatMap((finding) =>
        finding.severity === "blocking"
          ? [finding.id.replace(/-\d+$/, "")]
          : [],
      ),
    );

    expect(blocking.length).toBeGreaterThan(0);
    expect(blocking.filter((rule) => !structured.has(rule))).toEqual([]);
  });

  it("states each milestone on its day in Chile, not in UTC", () => {
    const described = (data: TenderDocument, at = now) =>
      reviewTender(data, at).map(({ id, description }) => ({
        id,
        description,
      }));
    const sameEvening = withSchedule({
      publication: "2026-12-18T08:00:00-03:00",
      questionsStart: "2026-12-18T08:00:00-03:00",
      questionsEnd: "2026-12-18T12:00:00-03:00",
      siteVisit: "2026-12-18T13:00:00-03:00",
      answersPublication: "2026-12-18T14:00:00-03:00",
      closing: "2026-12-19T01:00:00Z",
      opening: "2026-12-19T02:00:00Z",
    });

    expect(described(sameEvening)).toEqual([
      {
        id: "minimum-term-1",
        description: expect.stringContaining(
          "El cierre de ofertas (18-12-2026) no deja plazo",
        ),
      },
    ]);
    expect(
      described(sameEvening, new Date("2026-12-19T09:00:00-03:00")),
    ).toEqual([
      {
        id: "closing-date-1",
        description: expect.stringContaining(
          "El cierre de ofertas (18-12-2026)",
        ),
      },
    ]);
    expect(described(withSchedule({ award: "2027-01-20T02:00:00Z" }))).toEqual([
      {
        id: "schedule-order-1",
        description:
          "La adjudicación (19-01-2027) queda antes de la apertura (20-01-2027).",
      },
    ]);
  });

  it("counts the minimum term from the review when publication already passed", () => {
    const late = new Date("2026-12-25T09:00:00-03:00");

    expect(reviewTender(demoTender, late).map((finding) => finding.id)).toEqual(
      ["minimum-term-1"],
    );
  });

  it("accepts a clause that repeats the Cronograma's closing date", () => {
    expect(
      review(withClause("El cierre de ofertas es el 20 de enero de 2027.")),
    ).toEqual([]);
  });

  it("binds each date to its own subject before comparing it", () => {
    expect(
      review(
        withClause(
          "A diferencia del proceso anterior del 21 de julio, el cierre de ofertas es el 20 de enero de 2027 a las 15:00 horas.",
        ),
      ),
    ).toEqual([]);
  });

  it("states the stated and the scheduled time", () => {
    const [noon] = review(
      withClause(
        "El cierre de ofertas será el 20 de enero de 2027 al mediodía.",
      ),
    );

    expect(noon.description).toContain("12:00");
    expect(noon.description).toContain("15:00");
  });

  it("does not read a deferred bank account as missing payment terms", () => {
    expect(
      review({
        ...demoTender,
        general: {
          ...demoTender.general,
          contract: {
            ...demoTender.general.contract,
            paymentTerms:
              "El pago se hará por transferencia a la cuenta bancaria que se informará tras la adjudicación.",
          },
        },
      }),
    ).toEqual([]);
  });

  it("does not read an invoice or an advance in the payment clause as a guarantee", () => {
    expect(
      review(
        withAdministrative(
          guaranteeClause,
          finesClause,
          clause(
            "a3",
            "Forma de pago",
            "Cada estado de pago se paga a 30 días contra boleta o factura, con un anticipo de 10%.",
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("reads evaluation words only outside the evaluation clause", () => {
    expect(
      review(
        withAdministrative(
          guaranteeClause,
          finesClause,
          clause(
            "a3",
            "Evaluación de las ofertas",
            "Las ofertas se evalúan con el puntaje de los Criterios de evaluación.",
          ),
          clause(
            "a4",
            "Puntos de entrega",
            "Los residuos se llevan a los 2 puntos de acopio autorizados.",
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("keeps a Hallazgo about a very long value within the findings schema", () => {
    const code = "ID-" + "7".repeat(19950);
    const sentence = `Ver ${code}.`;
    const findings = review({
      ...withClause(sentence),
      previousTender: { ...demoTender.previousTender, code },
    });

    expect(tenderParts.findings.safeParse(findings).success).toBe(true);
    expect(findings.flatMap(({ citations }) => citations)).toContainEqual({
      path: "bases.administrative.a3.text",
      quote: sentence,
    });
  });

  it("accepts a deferred detail next to technical content", () => {
    expect(
      review(
        withTechnical(scopeClause, {
          ...disposalClause,
          text: "El calendario de retiro será informado tras la adjudicación.",
        }),
      ),
    ).toEqual([]);
  });

  it("reads a previous amount only where the text states money", () => {
    expect(
      review({
        ...withClause("Cada camión aljibe transporta 500 litros de agua."),
        previousTender: { ...demoTender.previousTender, unitAmounts: 500 },
      }),
    ).toEqual([]);
  });

  it("accepts a confirmed budget equal to the previous estimate", () => {
    const confirmed = (data: TenderDocument): TenderDocument => ({
      ...data,
      budget: { available: 500000000 },
    });

    expect(review(confirmed(demoTender))).toEqual([]);
    expect(
      review(
        confirmed(withClause("El presupuesto disponible es de $500.000.000.")),
      ),
    ).toEqual([]);
  });

  it("compares the initial term of the contract, not its renewal", () => {
    expect(
      review(withClause("El contrato dura 12 meses, renovable por 6 meses.")),
    ).toEqual([]);
  });

  it("reads only the term and the budget their sentence states", () => {
    expect(
      review(
        withClause("El contrato dura 12 meses y se factura cada 3 meses."),
      ),
    ).toEqual([]);
    expect(
      review(
        withClause(
          "Del presupuesto disponible, se reserva $20.000.000 para imprevistos.",
        ),
      ),
    ).toEqual([]);
  });

  it("compares the available total, not a reference amount or a share of it", () => {
    expect(
      review(
        withClause(
          "El presupuesto disponible es de $480.000.000 y el monto referencial es de $450.000.000.",
        ),
      ),
    ).toEqual([]);
    expect(
      review(
        withClause(
          "El presupuesto disponible total es de $480.000.000, de los cuales $400.000.000 corresponden al primer año.",
        ),
      ),
    ).toEqual([]);
  });

  it("reads a sentence whole across N., art. and D.S.", () => {
    const sentence =
      "Según el art. 5 del D.S. N° 594, los equipos se declaran en el Anexo N. 7.";

    expect(review(withClause(sentence))).toEqual([
      expect.objectContaining({
        id: "annex-reference-1",
        citations: [{ path: "bases.administrative.a3.text", quote: sentence }],
      }),
    ]);
  });

  it("accepts an Anexo that holds the form its sentence names", () => {
    const declaration = {
      id: "declaracion",
      label: "Declaración jurada de no estar afecto a inhabilidades",
      type: "boolean" as const,
      required: true,
    };

    expect(
      review({
        ...withClause("La declaración jurada se adjunta en el Anexo N° 1."),
        annexes: [
          {
            ...identificationForm,
            fields: [...identificationForm.fields, declaration],
          },
          { ...experienceForm, title: "Declaración jurada" },
          demoTender.annexes[2],
        ],
      }),
    ).toEqual([]);
  });

  it("resolves each Anexo by its number, not its place in the list", () => {
    expect(
      review({ ...demoTender, annexes: [...demoTender.annexes].reverse() }),
    ).toEqual([]);
  });

  it("accepts a brand followed by o equivalente", () => {
    expect(
      review(
        withSpecification("Retroexcavadora marca Caterpillar o equivalente."),
      ),
    ).toEqual([]);
  });

  it("accepts equivalents stated later in the same requirement", () => {
    expect(
      review(
        withSpecification(
          "Se exigirá una retroexcavadora marca Caterpillar modelo 420F. Se aceptan equipos equivalentes.",
        ),
      ),
    ).toEqual([]);
  });

  it("accepts a request to declare the brand offered", () => {
    expect(
      review(
        withSpecification("Indique la marca y el modelo del equipo ofrecido."),
      ),
    ).toEqual([]);
  });

  it("does not read a brand the text waives as demanded", () => {
    expect(
      review(withSpecification("No se exige la marca Caterpillar.")),
    ).toEqual([]);
  });

  it("does not read a protection code as a named product", () => {
    expect(
      review(
        withSpecification("El tablero debe tener protección IP 67 e IK 10."),
      ),
    ).toEqual([]);
  });

  it("does not read an Anexo or a law as a named product", () => {
    expect(
      review(
        withSpecification(
          "Se exige detallar el equipo en el formulario del Anexo 2, según la norma NCh 1430.",
        ),
      ),
    ).toEqual([]);
  });
});

describe("reading a draft whose parts carry what the bases-writer adds", () => {
  const stored = (data: object): TenderDocument =>
    JSON.parse(JSON.stringify(data));
  const rubric = {
    pending: {
      role: "procurement",
      reason: "Definir la pauta del Criterio Propuesta técnica.",
    },
  };

  it("reads a pending formula as unresolved and an unknown origin field as absent", () => {
    const data = stored({
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        items: [economic, experience, { ...technical, formula: rubric }],
      },
      bases: {
        ...demoTender.bases,
        technical: [
          scopeClause,
          {
            ...disposalClause,
            origin: {
              kind: "previous-tender",
              repealed: {
                cited: "Decreto 250",
                article: {
                  pending: { role: "legal", reason: "Indicar el artículo." },
                },
              },
            },
          },
        ],
      },
    });

    expect(review(data)).toEqual([]);
    expect(
      citedText(data, "criteria.items.c-technical.formula"),
    ).toBeUndefined();
  });

  it("defers the compliance reading of a Criterio until its formula is resolved", () => {
    const data = stored({
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        items: [
          economic,
          experience,
          { ...technical, name: "Patente municipal vigente", formula: rubric },
        ],
      },
    });

    expect(review(data)).toEqual([]);
  });

  it("leaves a pending economic formula to its Pendiente", () => {
    const data = stored({
      ...demoTender,
      criteria: {
        ...demoTender.criteria,
        items: [{ ...economic, formula: rubric }, experience, technical],
      },
    });

    expect(review(data)).toEqual([]);
  });
});

describe("reviewing the Pendientes the bases-writer records", () => {
  const legal = (reason: string) => ({
    pending: { role: "legal" as const, reason },
  });

  it("leaves a pending guarantee or fine clause to its Pendiente", () => {
    const data = {
      ...withAdministrative(
        {
          ...guaranteeClause,
          text: legal("Fijar el monto de la garantía de fiel cumplimiento."),
        },
        { ...finesClause, text: legal("Fijar las multas y su tope.") },
      ),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    };

    expect(review(data)).toEqual([]);
    expect(publishIssues(data, now).map((issue) => issue.path)).toEqual([
      "bases.administrative.0.text",
      "bases.administrative.1.text",
    ]);
  });

  it("reads the Requerimiento's clause next to its pending legal value", () => {
    const data = withAdministrative(
      guaranteeClause,
      { ...guaranteeClause, id: "a3", text: legal("Fijar el monto.") },
      finesClause,
    );

    expect(review(data)).toEqual([]);
  });

  it("counts pending technical Bases as content the Pendiente holds", () => {
    const data = withTechnical({
      ...scopeClause,
      text: {
        pending: {
          role: "requester" as const,
          reason: "Describir el alcance del servicio.",
        },
      },
    });

    expect(review(data)).toEqual([]);
  });

  it("leaves pending weights to the Pendiente of Abastecimiento", () => {
    const data = {
      ...demoTender,
      criteria: {
        items: [],
        tieBreak: {
          pending: {
            role: "procurement" as const,
            reason: "No hay ponderadores. Fijar los de los Criterios.",
          },
        },
      },
    };

    expect(review(data)).toEqual([]);
  });
});

describe("the findings of a review", () => {
  const findings = cases.flatMap(([, data]) =>
    review(data).map((finding) => ({ data, finding })),
  );

  it("are valid Hallazgos for the reviewer to store", () => {
    cases.forEach(([, data]) => {
      expect(tenderParts.findings.safeParse(review(data)).success).toBe(true);
    });
  });

  it("open the text they quote at the path they cite", () => {
    findings.forEach(({ data, finding }) => {
      finding.citations.forEach((citation) => {
        expect(citedText(data, citation.path)).toContain(citation.quote);
      });
    });
  });

  it("open two texts or the article they break, or name who must check them", () => {
    const unopened = findings.flatMap(({ finding }) => {
      const opened =
        finding.severity === "blocking"
          ? finding.article !== undefined || finding.citations.length >= 2
          : finding.role !== undefined;

      return opened ? [] : [finding.id];
    });

    expect(findings.length).toBeGreaterThan(cases.length);
    expect(unopened).toEqual([]);
  });
});

describe("publishing a reviewed tender", () => {
  const priorYear = withSchedule({
    publication: "2024-12-18T12:00:00-03:00",
    questionsStart: "2024-12-18T12:00:00-03:00",
    questionsEnd: "2025-01-04T15:00:00-03:00",
    siteVisit: "2025-01-06T10:00:00-03:00",
    answersPublication: "2025-01-11T15:00:00-03:00",
    closing: "2025-01-20T15:00:00-03:00",
    opening: "2025-01-20T16:00:00-03:00",
    award: "2025-02-19T15:00:00-03:00",
  });
  const store = (data: TenderDocument, reviewedAt = now) =>
    applyTenderWrite({ status: "draft", data }, "consistency-reviewer", {
      part: "findings",
      value: reviewTender(data, reviewedAt),
    });
  const publishing = (data: TenderDocument) =>
    publishIssues(data, now).map((issue) => issue.path);
  const closed = {
    id: "closing-date-1",
    severity: "blocking",
    article: article(46),
    paths: ["schedule.closing"],
  };

  it("flags a closing date of the previous year in any tier", () => {
    const quick = {
      ...priorYear,
      procedure: { ...demoTender.procedure, type: "LQ" as const },
    };

    expect(summary(priorYear)).toEqual([closed]);
    expect(summary(quick)).toEqual([closed]);
  });

  it("refuses a closing date of the previous year after a fresh review", () => {
    expect(publishing(store(priorYear))).toEqual([
      "schedule.closing",
      "findings.closing-date-1",
    ]);
  });

  it("refuses a closing date of the previous year with no review", () => {
    expect(publishing(priorYear)).toEqual([
      "schedule.closing",
      "findings.closing-date-1",
    ]);
  });

  it("refuses a closing date that passed after a clean review", () => {
    const reviewedAt = new Date("2024-12-17T09:00:00-03:00");
    const stale = store(priorYear, reviewedAt);

    expect(stale.findings).toEqual([]);
    expect(publishing(stale)).toEqual([
      "schedule.closing",
      "findings.closing-date-1",
    ]);
  });

  it("publishes the demo tender after a clean review", () => {
    expect(publishIssues(store(demoTender), now)).toEqual([]);
  });

  describe("reviews the current draft, whatever Hallazgos it stores", () => {
    const contradicted = withSchedule({ award: "2027-01-15T15:00:00-03:00" });
    const refused = ["findings.schedule-order-1"];

    it("with no Hallazgos", () => {
      expect(contradicted.findings).toBeUndefined();
      expect(publishing(contradicted)).toEqual(refused);
    });

    it("with an empty list of Hallazgos", () => {
      expect(publishing({ ...contradicted, findings: [] })).toEqual(refused);
    });

    it("with the Hallazgos of an earlier draft", () => {
      const stale = { ...contradicted, findings: store(demoTender).findings };

      expect(stale.findings).toEqual([]);
      expect(publishing(stale)).toEqual(refused);
    });

    it("with a blocking Hallazgo the draft has since corrected", () => {
      const corrected = {
        ...store(contradicted),
        schedule: demoTender.schedule,
      };

      expect(corrected.findings?.map((finding) => finding.id)).toEqual([
        "schedule-order-1",
      ]);
      expect(publishing(corrected)).toEqual([]);
    });

    it("at the instant the publisher passes", () => {
      const draft = {
        status: "draft" as const,
        data: contradicted,
        confirmedAmount: demoTender.budget.available,
      };

      expect(() =>
        checkPublish(
          {
            ...draft,
            data: demoTender,
            confirmedAmount: demoTender.budget.available,
          },
          "kai",
          now,
        ),
      ).not.toThrow();
      expect(() => checkPublish(draft, "kai", now)).toThrow(Rejected);
    });
  });
});

describe("comparing instants finer than a millisecond", () => {
  const publishing = (data: TenderDocument, at = now) =>
    publishIssues(data, at).map((issue) => issue.path);
  const closingClock = new Date("2027-01-20T18:00:00.000Z");

  it("refuses an opening a fraction of a millisecond before the closing", () => {
    expect(
      publishing(
        withSchedule({
          closing: "2027-01-20T15:00:00.0009-03:00",
          opening: "2027-01-20T18:00:00.0001Z",
        }),
      ),
    ).toEqual(["findings.schedule-order-1"]);
  });

  it("publishes an opening at or after the closing, whatever digits it writes", () => {
    expect(
      publishing(
        withSchedule({
          closing: "2027-01-20T18:00:00.0001Z",
          opening: "2027-01-20T18:00:00.00010Z",
        }),
      ),
    ).toEqual([]);
    expect(
      publishing(
        withSchedule({
          closing: "2027-01-20T18:00:00.00009Z",
          opening: "2027-01-20T18:00:00.0001Z",
        }),
      ),
    ).toEqual([]);
  });

  it("keeps open a closing a fraction of a millisecond after the clock", () => {
    expect(
      publishing(
        withSchedule({ closing: "2027-01-20T18:00:00.0001Z" }),
        closingClock,
      ),
    ).toEqual(["procedure.utmValue", "schedule.closing"]);
  });

  it("refuses a closing at the clock's instant, whatever digits it writes", () => {
    expect(
      publishing(
        withSchedule({ closing: "2027-01-20T18:00:00.0000Z" }),
        closingClock,
      ),
    ).toEqual([
      "procedure.utmValue",
      "schedule.closing",
      "findings.closing-date-1",
    ]);
  });

  it("counts a term a fraction of a millisecond short of thirty days as twenty-nine", () => {
    const term = (closing: string) =>
      review(
        withSchedule({
          publication: "2026-12-18T15:00:00.0009Z",
          questionsStart: "2026-12-18T15:00:00.0009Z",
          closing,
        }),
      ).map(({ id, description }) => ({ id, description }));

    expect(term("2027-01-17T15:00:00.0001Z")).toEqual([
      {
        id: "minimum-term-1",
        description: expect.stringContaining(
          "Entre la publicación y el cierre de ofertas hay 29 días",
        ),
      },
    ]);
    expect(term("2027-01-17T15:00:00.0009Z")).toEqual([]);
  });
});

describe("publishing a draft whose free text disagrees with its data", () => {
  const publish = (data: TenderDocument) => () =>
    checkPublish(
      { status: "draft", data, confirmedAmount: demoTender.budget.available },
      "kai",
      now,
    );
  const scheduleWarning = {
    id: "schedule-reference-1",
    severity: "warning",
    role: "procurement",
    article: undefined,
    paths: ["bases.administrative.a3.text", "schedule.closing"],
  };

  describe("a milestone the Bases assert with a time", () => {
    const utcClosing = (text: string): TenderDocument => ({
      ...withClause(text),
      schedule: {
        ...demoTender.schedule,
        closing: "2027-01-21T01:00:00Z",
        opening: "2027-01-21T02:00:00Z",
      },
    });

    it("compares the Cronograma's instant in Chile time", () => {
      const data = utcClosing(
        "El cierre de ofertas es el 20 de enero de 2027 a las 22:00 horas de Chile.",
      );

      expect(review(data)).toEqual([]);
      expect(publish(data)).not.toThrow();
    });

    it("warns Abastecimiento on a time with no zone, read as Chile time", () => {
      const data = utcClosing(
        "El cierre de ofertas es el 21 de enero de 2027 a las 01:00 horas.",
      );

      expect(summary(data)).toEqual([scheduleWarning]);
      expect(review(data)[0].description).toContain("20-01-2027 a las 22:00");
      expect(publish(data)).not.toThrow();
    });

    it("warns Abastecimiento on a time stated with a numeric offset", () => {
      const data = utcClosing(
        "El cierre de ofertas es el 21 de enero de 2027 a las 01:00 horas (+00:00).",
      );

      expect(summary(data)).toEqual([scheduleWarning]);
      expect(publish(data)).not.toThrow();
    });

    it("warns Abastecimiento on a time whose minutes are written in words", () => {
      const data = {
        ...withClause(
          "El cierre de ofertas será el 20 de enero de 2027 a las 15 horas con 30 minutos.",
        ),
        schedule: { ...demoTender.schedule, closing: "2027-01-20T18:30:00Z" },
      };

      expect(summary(data)).toEqual([scheduleWarning]);
      expect(publish(data)).not.toThrow();
    });

    it("warns Abastecimiento on a time stated in another zone", () => {
      const data = utcClosing(
        "El cierre de ofertas es el 21 de enero de 2027 a las 01:00 horas UTC.",
      );

      expect(summary(data)).toEqual([
        {
          id: "schedule-reference-1",
          severity: "warning",
          role: "procurement",
          article: undefined,
          paths: ["bases.administrative.a3.text", "schedule.closing"],
        },
      ]);
      expect(publish(data)).not.toThrow();
    });

    it("does not read a time in the 12-hour form", () => {
      const data = withClause(
        "El cierre de ofertas es el 20 de enero de 2027 a las 3 de la tarde.",
      );

      expect(review(data)).toEqual([]);
      expect(publish(data)).not.toThrow();
    });

    it("warns Abastecimiento on another day stated with a time it does not read", () => {
      const data = withClause(
        "El cierre de ofertas es el 22 de enero de 2027 a las 3 p.m.",
      );

      expect(summary(data)).toEqual([
        {
          id: "schedule-reference-1",
          severity: "warning",
          role: "procurement",
          article: undefined,
          paths: ["bases.administrative.a3.text", "schedule.closing"],
        },
      ]);
      expect(publish(data)).not.toThrow();
    });
  });

  it.each([
    "El cierre de ofertas es el 19 de enero de 2027 o el día hábil siguiente.",
    "El cierre de ofertas será el 19 de enero de 2027, tentativamente.",
  ])("warns Abastecimiento on a milestone day stated as %s", (text) => {
    const data = withClause(text);

    expect(summary(data)).toEqual([
      {
        id: "schedule-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "schedule.closing"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Abastecimiento on a milestone day that holds only under a contingency", () => {
    const data = withClause(
      "El cierre de ofertas será el 21 de enero de 2027 a las 15:00 horas únicamente ante una interrupción certificada de Mercado Público. En condiciones normales rige el Cronograma.",
    );

    expect(summary(data)).toEqual([scheduleWarning]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Abastecimiento on an Anexo of another set of Bases", () => {
    const data = withOfferAnnex(
      "En las bases tipo, la oferta económica se presenta en el Anexo N° 2. En esta licitación se usa el formulario económico del portal.",
    );

    expect(summary(data)).toEqual([
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Abastecimiento on an Anexo number the submission verb does not take", () => {
    const data = withOfferAnnex(
      "La oferta económica se presenta en el Anexo indicado por Abastecimiento, y el Anexo N° 2 contiene la declaración jurada.",
    );

    expect(summary(data)).toEqual([
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Abastecimiento on an Anexo number that belongs to another document", () => {
    const data = withOfferAnnex(
      "La oferta económica se presenta en el Anexo N° 2 de la Resolución Exenta N° 123.",
    );

    expect(summary(data)).toEqual([
      {
        id: "annex-reference-1",
        severity: "warning",
        role: "procurement",
        article: undefined,
        paths: ["bases.administrative.a3.text", "annexes.anexo-3.title"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Legal on a guarantee a sentence mentions next to its waiver", () => {
    const data = {
      ...withAdministrative(
        finesClause,
        clause(
          "a3",
          "Garantía de fiel cumplimiento",
          "No se exige garantía de fiel cumplimiento. La regulación contempla la garantía de fiel cumplimiento como mecanismo de resguardo.",
        ),
      ),
      requisites: [identification, offerRequisite, machinery, priceRequisite],
    };

    expect(summary(data)).toEqual([
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a3.text", "bases.administrative.a3.text"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Legal on a waived request about a required guarantee", () => {
    const data = withAdministrative(
      clause(
        "a1",
        "Garantía de fiel cumplimiento",
        "Se exige garantía de fiel cumplimiento por el 5% del precio neto del contrato.",
      ),
      finesClause,
      clause(
        "a3",
        "Devolución de la garantía",
        "Para la devolución de la garantía de fiel cumplimiento no se exige una solicitud del contratista.",
      ),
    );

    expect(summary(data)).toEqual([
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "bases.administrative.a3.text"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Legal on guarantee percentages of different bases", () => {
    const data = withAdministrative(
      clause(
        "a1",
        "Garantía de fiel cumplimiento",
        "La garantía de fiel cumplimiento es del 5,95% del valor neto del contrato.",
      ),
      finesClause,
      clause(
        "a3",
        "Garantía de fiel cumplimiento",
        "La garantía de fiel cumplimiento es del 5% del valor bruto del contrato, IVA incluido.",
      ),
    );

    expect(summary(data)).toEqual([
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "bases.administrative.a3.text"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Legal on a waiver scoped to some contracts", () => {
    const data = withAdministrative(
      clause(
        "a1",
        "Garantía de fiel cumplimiento",
        "El adjudicado deberá entregar una garantía de fiel cumplimiento por el 5% del precio neto del contrato.",
      ),
      finesClause,
      clause(
        "a3",
        "Excepciones",
        "No se exige garantía de fiel cumplimiento a los contratos inferiores a 1.000 UTM.",
      ),
    );

    expect(summary(data)).toEqual([
      {
        id: "guarantee-1",
        severity: "warning",
        role: "legal",
        article: article(121),
        paths: ["bases.administrative.a1.text", "bases.administrative.a3.text"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });

  it("warns Abastecimiento on a Criterio formula that does not name the price", () => {
    const data = linkedOnlyTo(
      withCriteria({
        id: "c-amount",
        name: "Cuantía",
        weight: 100,
        formula: "(cuantía mínima / cuantía de la oferta) × 100",
      }),
      "c-amount",
    );

    expect(summary(data)).toEqual([
      {
        id: "economic-criterion-1",
        severity: "warning",
        role: "procurement",
        article: article(55),
        paths: ["criteria.items.c-amount.formula"],
      },
    ]);
    expect(publish(data)).not.toThrow();
  });
});

describe("the Visaciones of a tender", () => {
  const withApprovals = (...approvals: Approval[]): TenderDocument => ({
    ...demoTender,
    approvals,
  });

  it("lists each role that must approve with its recorded state", () => {
    expect(approvalList(demoTender)).toEqual([
      { role: "requester", status: "requested" },
      { role: "legal", status: "approved" },
      { role: "finance", status: "approved" },
      { role: "internal-control", status: "requested" },
    ]);
  });

  it("keeps the latest state of a role and any other role recorded", () => {
    const data = withApprovals(
      { role: "legal", status: "requested" },
      { role: "authority", status: "approved" },
      { role: "legal", status: "objected", note: "Revisar el tope de multas." },
    );

    expect(approvalList(data)).toEqual([
      { role: "requester", status: "requested" },
      { role: "legal", status: "objected", note: "Revisar el tope de multas." },
      { role: "finance", status: "requested" },
      { role: "internal-control", status: "requested" },
      { role: "authority", status: "approved" },
    ]);
  });

  it("never blocks publishing, even with an objection", () => {
    const data = withApprovals({
      role: "legal",
      status: "objected",
      note: "Revisar el tope de multas.",
    });

    expect(review(data)).toEqual([]);
    expect(publishIssues(data, now)).toEqual([]);
  });
});

describe("reviewing a Ficha that leaves the name and the Partidas pending", () => {
  const unresolved = {
    pending: { role: "requester", reason: "Falta en la Ficha." },
  } as const;
  const ficha: TenderDocument = {
    ...demoTender,
    general: { ...demoTender.general, name: unresolved },
    items: demoTender.items.map((item) => ({
      ...item,
      description: unresolved,
    })),
  };

  it("cites no Pendiente as a text it read", () => {
    expect(citedText(ficha, "general.name")).toBeUndefined();
    expect(citedText(ficha, "items.p1.description")).toBeUndefined();
  });

  it("leaves the pending Partidas to their Pendientes instead of reporting them missing", () => {
    expect(summary(ficha)).toEqual(summary(demoTender));
    expect(publishIssues(ficha, now).map((issue) => issue.path)).toEqual([
      "general.name",
      ...demoTender.items.map((_, index) => "items." + index + ".description"),
    ]);
  });
});

describe("reviewing what the bases-writer drafts, parsed by the merged schema", () => {
  const drafted = (rubric?: unknown) =>
    draftBases(
      draftingInput.parse({
        weights: { economic: 60, experience: 20, technical: 20 },
        rubric,
        requirement: { ...demoTender.requirement, clauses: [] },
        items: demoTender.items,
        previous: { clauses: [], annexes: [] },
      }),
    );
  const written = ({ parts }: Draft) =>
    (
      [
        { part: "requisites", value: parts.requisites },
        { part: "criteria", value: parts.criteria },
        { part: "bases", value: parts.bases },
        { part: "annexes", value: parts.annexes },
        { part: "technicalOffer", value: parts.technicalOffer },
      ] satisfies TenderWrite[]
    ).reduce<TenderDocument>(
      (data, write) =>
        applyTenderWrite({ status: "draft", data }, "bases-writer", write),
      demoTender,
    );
  const rubric = [
    {
      factor: "Maquinaria",
      points: 50,
      evidence: "la maquinaria propia destinada al servicio",
      source: { kind: "annex-field", id: "maquinaria" },
      award: { kind: "binary" },
    },
    {
      factor: "Metodología",
      points: 50,
      evidence: "la secuencia de faenas y los recursos de cada Partida",
      source: { kind: "technical-section", id: "metodologia" },
      award: { kind: "binary" },
    },
  ];

  it("reads a pending formula as unresolved and leaves publishing to the Pendientes", () => {
    const tender = written(drafted());

    expect(tenderDocument.safeParse(tender).success).toBe(true);
    expect(tender.criteria?.items[2].formula).toMatchObject({
      pending: { role: "procurement" },
    });
    expect(summary(tender)).toEqual([]);
    expect(publishIssues(tender, now).map((issue) => issue.path)).toEqual([
      "criteria.items.2.formula",
      "bases.administrative.0.text",
      "bases.administrative.1.text",
      "bases.administrative.2.text",
    ]);
  });

  it("reads typed evidence places and a clause that refers to the Partidas without a Hallazgo", () => {
    const tender = written(drafted(rubric));
    const technical = tender.criteria?.items.find(
      (item) => item.id === "c-technical",
    );

    expect(tenderDocument.safeParse(tender).success).toBe(true);
    expect(technical?.sources).toEqual([
      { kind: "annex-field", id: "maquinaria" },
      { kind: "technical-section", id: "metodologia" },
    ]);
    expect(tender.bases?.technical).toContainEqual(
      expect.objectContaining({ refersTo: "items" }),
    );
    expect(summary(tender)).toEqual([]);
  });

  it("reads a clause written in decomposed Unicode as the composed text the schema stores", () => {
    const sentence =
      "La oferta económica se presenta en el formulario del Anexo 2.";
    const composed = withOfferAnnex(sentence);
    const stored = applyTenderWrite(
      { status: "draft", data: composed },
      "bases-writer",
      {
        part: "bases",
        value: {
          ...demoTender.bases,
          administrative: [
            guaranteeClause,
            finesClause,
            clause("a3", "Condiciones de la oferta", sentence.normalize("NFD")),
          ],
        },
      },
    );

    expect(stored.bases).toEqual(composed.bases);
    expect(summary(stored)).toEqual(summary(composed));
    expect(summary(stored)).toHaveLength(1);
  });
});
