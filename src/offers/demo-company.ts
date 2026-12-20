// Demo Ficha de empresa: a synthetic builder with machinery, made up for the demo.
// It is not a real company. Names, RUT, amounts and dates are example data.
import type { CompanyProfile } from "./company";

export const demoCompany = {
  identity: {
    legalName: "Constructora Cordillera de Ejemplo SpA (datos de ejemplo)",
    rut: "76.000.000-0",
    legalRepresentative: "Representante de ejemplo",
    phone: "+56 2 0000 0000",
  },
  amountRange: { min: 80000000, max: 600000000 },
  regions: ["Región Metropolitana", "Región de Valparaíso"],
  experience: [
    {
      id: "e1",
      client: "Municipalidad de ejemplo A",
      service: "Limpieza de cauces y quebradas",
      amount: 145000000,
      finishedOn: "2025-11-30",
    },
    {
      id: "e2",
      client: "Municipalidad de ejemplo B",
      service: "Roce y despeje de vegetación en taludes",
      amount: 98000000,
      finishedOn: "2024-08-15",
    },
    {
      id: "e3",
      client: "Municipalidad de ejemplo C",
      service: "Limpieza de canales de aguas lluvia",
      amount: 210000000,
      finishedOn: "2023-03-31",
    },
  ],
  machinery: [
    { id: "m1", equipment: "Camión tolva 10 m3", quantity: 3, owned: true },
    { id: "m2", equipment: "Retroexcavadora", quantity: 2, owned: true },
    { id: "m3", equipment: "Minicargador", quantity: 1, owned: false },
  ],
  legalDocuments: [
    {
      id: "d1",
      name: "Inscripción en el Registro de Proveedores",
      expiresOn: "2027-06-30",
    },
    {
      id: "d2",
      name: "Certificado de vigencia de la sociedad",
      expiresOn: "2027-02-28",
    },
    {
      id: "d3",
      name: "Certificado de cumplimiento de obligaciones laborales (F30)",
      expiresOn: "2027-01-10",
    },
  ],
  costs: [
    {
      id: "k1",
      kind: "labor",
      description: "Jornal de operario de limpieza",
      unit: "día",
      amount: 42000,
    },
    {
      id: "k2",
      kind: "labor",
      description: "Jornal de chofer de camión",
      unit: "día",
      amount: 55000,
    },
    {
      id: "k3",
      kind: "equipment",
      description: "Hora de camión tolva propio, con combustible",
      unit: "hora",
      amount: 38000,
    },
    {
      id: "k4",
      kind: "equipment",
      description: "Hora de retroexcavadora propia, con combustible",
      unit: "hora",
      amount: 45000,
    },
  ],
} satisfies CompanyProfile;
