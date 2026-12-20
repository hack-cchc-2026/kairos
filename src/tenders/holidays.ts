export type HolidayCalendar = {
  from: string;
  to: string;
  holidays: ReadonlySet<string>;
};

const nationalHolidays = [
  { date: "2026-01-01", name: "Año Nuevo" },
  { date: "2026-04-03", name: "Viernes Santo" },
  { date: "2026-04-04", name: "Sábado Santo" },
  { date: "2026-05-01", name: "Día Nacional del Trabajo" },
  { date: "2026-05-21", name: "Día de las Glorias Navales" },
  { date: "2026-06-21", name: "Día Nacional de los Pueblos Indígenas" },
  { date: "2026-06-29", name: "San Pedro y San Pablo" },
  { date: "2026-07-16", name: "Día de la Virgen del Carmen" },
  { date: "2026-08-15", name: "Asunción de la Virgen" },
  { date: "2026-09-18", name: "Independencia Nacional" },
  { date: "2026-09-19", name: "Día de las Glorias del Ejército" },
  { date: "2026-10-12", name: "Encuentro de Dos Mundos" },
  {
    date: "2026-10-31",
    name: "Día de las Iglesias Evangélicas y Protestantes",
  },
  { date: "2026-11-01", name: "Día de Todos los Santos" },
  { date: "2026-12-08", name: "Inmaculada Concepción" },
  { date: "2026-12-25", name: "Navidad" },
  { date: "2027-01-01", name: "Año Nuevo" },
  { date: "2027-03-26", name: "Viernes Santo" },
  { date: "2027-03-27", name: "Sábado Santo" },
  { date: "2027-05-01", name: "Día Nacional del Trabajo" },
  { date: "2027-05-21", name: "Día de las Glorias Navales" },
  { date: "2027-06-21", name: "Día Nacional de los Pueblos Indígenas" },
  { date: "2027-06-28", name: "San Pedro y San Pablo" },
  { date: "2027-07-16", name: "Día de la Virgen del Carmen" },
  { date: "2027-08-15", name: "Asunción de la Virgen" },
  { date: "2027-09-17", name: "Feriado adicional de Fiestas Patrias" },
  { date: "2027-09-18", name: "Independencia Nacional" },
  { date: "2027-09-19", name: "Día de las Glorias del Ejército" },
  { date: "2027-10-11", name: "Encuentro de Dos Mundos" },
  {
    date: "2027-10-31",
    name: "Día de las Iglesias Evangélicas y Protestantes",
  },
  { date: "2027-11-01", name: "Día de Todos los Santos" },
  { date: "2027-12-08", name: "Inmaculada Concepción" },
  { date: "2027-12-25", name: "Navidad" },
  { date: "2028-01-01", name: "Año Nuevo" },
  { date: "2028-04-14", name: "Viernes Santo" },
  { date: "2028-04-15", name: "Sábado Santo" },
  { date: "2028-05-01", name: "Día Nacional del Trabajo" },
  { date: "2028-05-21", name: "Día de las Glorias Navales" },
  { date: "2028-06-20", name: "Día Nacional de los Pueblos Indígenas" },
  { date: "2028-06-26", name: "San Pedro y San Pablo" },
  { date: "2028-07-16", name: "Día de la Virgen del Carmen" },
  { date: "2028-08-15", name: "Asunción de la Virgen" },
  { date: "2028-09-18", name: "Independencia Nacional" },
  { date: "2028-09-19", name: "Día de las Glorias del Ejército" },
  { date: "2028-10-09", name: "Encuentro de Dos Mundos" },
  {
    date: "2028-10-27",
    name: "Día de las Iglesias Evangélicas y Protestantes",
  },
  { date: "2028-11-01", name: "Día de Todos los Santos" },
  { date: "2028-12-08", name: "Inmaculada Concepción" },
  { date: "2028-12-25", name: "Navidad" },
] as const;

export const chileanHolidays: HolidayCalendar = {
  from: "2026-01-01",
  to: "2028-12-31",
  holidays: new Set(nationalHolidays.map((holiday) => holiday.date)),
};
