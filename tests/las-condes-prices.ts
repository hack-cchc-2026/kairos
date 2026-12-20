import { previous } from "../src/tenders/demo-previous";

// SYNTHETIC TEST DATA. Not prices of the real 2345-96-LR26: two invented prior
// offers and the buyer's apu.txt for the four Partidas the Las Condes PDFs
// rebuild. A buyer uploads the three files in one message with «Revisa los
// precios» to cost the Partidas, then asks for the Tramo and the Cronograma.
const process = previous.previousTender.code;
const [cauces, transporte, roce, rejillas] = previous.items;

const ayudante = {
  family: "mano de obra",
  specification: "ayudante",
  unit: "jornada",
  scope: "8 h",
  conditions: "día",
};
const sacos = {
  family: "material",
  specification: "saco de polipropileno",
  unit: "un",
  scope: "50 kg",
  conditions: "neto",
};
const camion = {
  family: "camión",
  specification: "tolva 10 m3",
  unit: "viaje",
  scope: "a disposición final autorizada",
  conditions: "neto",
};
const desbrozadora = {
  family: "equipo",
  specification: "desbrozadora con operador",
  unit: "jornada",
  scope: "8 h",
  conditions: "día",
};

const recipe = (item: (typeof previous.items)[number]) => ({
  id: item.id,
  description: item.description,
  unit: item.unit,
  overheadPct: 15,
  profitPct: 10,
});

export const lasCondesPlan = {
  process,
  authorized: [
    { file: "oferta-A.txt", bidder: "A" },
    { file: "oferta-B.txt", bidder: "B" },
  ],
  supplies: [
    {
      id: "ayudante-cauces",
      ...ayudante,
      use: { itemId: cauces.id, kind: "labor", rate: 0.02 },
    },
    {
      id: "sacos",
      ...sacos,
      use: { itemId: cauces.id, kind: "material", rate: 0.05 },
    },
    {
      id: "camion",
      ...camion,
      use: { itemId: transporte.id, kind: "equipment", rate: 0.1 },
    },
    {
      id: "desbrozadora",
      ...desbrozadora,
      use: { itemId: roce.id, kind: "equipment", rate: 0.02 },
    },
    {
      id: "ayudante-rejillas",
      ...ayudante,
      use: { itemId: rejillas.id, kind: "labor", rate: 0.5 },
    },
  ],
  recipes: [cauces, transporte, roce, rejillas].map(recipe),
};

const offer = (bidder: string, quotes: Record<string, number>) => ({
  process,
  bidder,
  date: "2025-08-04",
  quotes: [
    { ...ayudante, amount: quotes.ayudante },
    { ...sacos, amount: quotes.sacos },
    { ...camion, amount: quotes.camion },
    { ...desbrozadora, amount: quotes.desbrozadora },
  ],
});

// Each file as KAI reads it, one JSON object per page.
export const lasCondesPriceFiles = () => [
  { id: "apu", name: "apu.txt", pages: [JSON.stringify(lasCondesPlan)] },
  {
    id: "oferta-a",
    name: "oferta-A.txt",
    pages: [
      JSON.stringify(
        offer("A", {
          ayudante: 44000,
          sacos: 300,
          camion: 110000,
          desbrozadora: 90000,
        }),
      ),
    ],
  },
  {
    id: "oferta-b",
    name: "oferta-B.txt",
    pages: [
      JSON.stringify(
        offer("B", {
          ayudante: 46000,
          sacos: 340,
          camion: 130000,
          desbrozadora: 98000,
        }),
      ),
    ],
  },
];

// The same files as a browser uploads them.
export const lasCondesPriceUploads = () =>
  lasCondesPriceFiles().map(({ name, pages }) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(pages[0]),
  }));
