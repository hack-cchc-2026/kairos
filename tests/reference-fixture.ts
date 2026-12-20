const processCode = "123-1-LR25";
export const labor = {
  family: "mano de obra",
  specification: "ayudante",
  unit: "jornada",
  scope: "8 h",
  conditions: "día",
};
const concrete = {
  family: "hormigón",
  specification: "G25",
  unit: "m³",
  scope: "con despacho",
  conditions: "neto",
};
export const fence = {
  family: "cerco",
  specification: "malla",
  unit: "m",
  scope: "instalado",
  conditions: "neto",
};
export const web = [30000, 34000].map((amount) => ({
  ...fence,
  amount,
  source: {
    kind: "web" as const,
    url: "https://example.invalid/" + amount,
    date: "2026-05-10",
  },
}));
const bidders = ["A", "B", "C", "D"];
export const authorized = bidders.map((bidder) => ({
  bidder,
  file: bidder + ".pdf",
}));
export const plan = {
  process: processCode,
  authorized,
  supplies: [
    { id: "jornal", ...labor },
    { id: "hormigon", ...concrete },
    { id: "cerco", ...fence },
  ],
};
export const offers = (bidder: string) => ({
  process: processCode,
  bidder,
  date: "2026-05-07",
  quotes: [
    {
      ...labor,
      specification: bidder === "B" ? "soldador" : "ayudante",
      amount: [42000, 39000, 44000, 49000][bidders.indexOf(bidder)],
    },
    {
      ...concrete,
      scope: bidder === "B" ? concrete.scope : "sin despacho",
      amount: 95000,
    },
    { ...fence, scope: "sin montaje", amount: 25000 },
  ],
});
export const pricingFiles = () => [
  { id: "plan", name: "apu.txt", pages: [JSON.stringify(plan)] },
  ...authorized.map(({ bidder, file }) => ({
    id: bidder,
    name: file,
    pages: ["", "", "", "", "", JSON.stringify(offers(bidder))],
  })),
];
