// K13: calibrates a draft rubric on a synthetic offer before publishing. It
// supports the buyer while drafting; it never grades a real offer, ranks
// bidders or awards.

export type Grade = 0 | 50 | 100;

export type Comparability = {
  minMonths: number;
  maxMonths: number;
  // Same date and tax treatment, in millions of CLP.
  minAmount: number;
  maxAmount: number;
  tasks: readonly string[];
  // Months that give the full experience score.
  fullMonths: number;
};

export type Contract = {
  id: string;
  // Inclusive months, as YYYY-MM.
  start: string;
  end: string;
  amount: number;
  tasks: readonly string[];
};

export type MethodologyRow = {
  name: string;
  evidence: string;
  weight: number;
  grade: Grade;
};

export type Weights = {
  price: number;
  experience: number;
  methodology: number;
};

export type CalibrationInput = {
  weights: Weights;
  priceScore: number;
  contracts: readonly Contract[];
  comparability: Comparability;
  methodology: readonly MethodologyRow[];
};

export type Calibration =
  | {
      status: "complete";
      experience: number;
      methodology: number;
      total: number;
    }
  | { status: "incomplete"; level: "general" | "methodology"; sum: number };

type Exclusion = "duration" | "amount" | "tasks";

const monthIndex = (value: string) => {
  const [year, month] = value.split("-").map(Number);
  return year * 12 + month - 1;
};

function exclusions(contract: Contract, rule: Comparability): Exclusion[] {
  const months = monthIndex(contract.end) - monthIndex(contract.start) + 1;
  const reasons: Exclusion[] = [];
  if (months < rule.minMonths || months > rule.maxMonths)
    reasons.push("duration");
  if (contract.amount < rule.minAmount || contract.amount > rule.maxAmount)
    reasons.push("amount");
  if (!rule.tasks.every((task) => contract.tasks.includes(task)))
    reasons.push("tasks");
  return reasons;
}

// Overlapping months of comparable contracts count once.
export function creditedExperience(
  contracts: readonly Contract[],
  rule: Comparability,
) {
  const counted = new Set<number>();
  const rows = [...contracts]
    .sort((a, b) => monthIndex(a.start) - monthIndex(b.start))
    .map((contract) => {
      const excluded = exclusions(contract, rule);
      let newMonths = 0;
      if (excluded.length === 0)
        for (
          let m = monthIndex(contract.start);
          m <= monthIndex(contract.end);
          m++
        )
          if (!counted.has(m)) {
            counted.add(m);
            newMonths++;
          }
      return { id: contract.id, newMonths, excluded };
    });
  const months = counted.size;
  const score = (100 * Math.min(months, rule.fullMonths)) / rule.fullMonths;
  return { months, score, contracts: rows };
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

// Whole positive percentages that sum 100. A missing remainder is never spread.
const complete = (values: readonly number[]) =>
  sum(values) === 100 && values.every((v) => Number.isInteger(v) && v > 0);

export function calibrate(input: CalibrationInput): Calibration {
  const general = [
    input.weights.price,
    input.weights.experience,
    input.weights.methodology,
  ];
  if (!complete(general))
    return { status: "incomplete", level: "general", sum: sum(general) };
  const inner = input.methodology.map((row) => row.weight);
  if (!complete(inner))
    return { status: "incomplete", level: "methodology", sum: sum(inner) };

  const methodology =
    sum(input.methodology.map((row) => row.weight * row.grade)) / 100;
  const { score: experience } = creditedExperience(
    input.contracts,
    input.comparability,
  );
  const total =
    (input.priceScore * input.weights.price +
      experience * input.weights.experience +
      methodology * input.weights.methodology) /
    100;
  return { status: "complete", experience, methodology, total };
}

const tasks = [
  "acceso restringido",
  "maquinaria",
  "retiro controlado de residuos",
];

// The approved synthetic example of the brief. Weights and ranges are a
// proposal to discuss, valid only for this test.
export const calibrationExample: CalibrationInput = {
  weights: { price: 40, experience: 25, methodology: 35 },
  // 100 × 360 ÷ 400: the cheapest admissible offer over the evaluated one.
  priceScore: 90,
  comparability: {
    minMonths: 18,
    maxMonths: 30,
    minAmount: 320,
    maxAmount: 480,
    tasks,
    fullMonths: 60,
  },
  contracts: [
    { id: "A", start: "2022-01", end: "2023-12", amount: 380, tasks },
    { id: "B", start: "2023-07", end: "2025-06", amount: 420, tasks },
    {
      id: "C",
      start: "2021-01",
      end: "2021-12",
      amount: 120,
      tasks: ["acceso restringido"],
    },
  ],
  methodology: [
    {
      name: "Contratación y dotación",
      evidence: "Plan de dotación · § 1",
      weight: 10,
      grade: 100,
    },
    {
      name: "Capacitación",
      evidence: "Programa de formación · § 2",
      weight: 10,
      grade: 50,
    },
    {
      name: "Seguridad operacional",
      evidence: "Plan de emergencias · § 3",
      weight: 20,
      grade: 100,
    },
    {
      name: "Gestión de calidad",
      evidence: "Plan de calidad · § 4",
      weight: 15,
      grade: 50,
    },
    {
      name: "Control de ejecución",
      evidence: "Plan de seguimiento · § 5",
      weight: 15,
      grade: 100,
    },
    {
      name: "Políticas y procedimientos",
      evidence: "Manual de trabajo · § 6",
      weight: 10,
      grade: 50,
    },
    {
      name: "Organización del contrato",
      evidence: "Matriz de funciones · § 7",
      weight: 10,
      grade: 100,
    },
    {
      name: "Recursos y alianzas",
      evidence: "Plan de continuidad · § 8",
      weight: 10,
      grade: 50,
    },
  ],
};
