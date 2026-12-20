import { z } from "zod";
import type { Issue } from "./rules";
import {
  id,
  placeKinds,
  placeRef,
  type PlaceRef,
  type TenderDocument,
} from "./schema";

type Format = Required<Pick<TenderDocument, "annexes" | "technicalOffer">>;

type Kind = PlaceRef["kind"];

const holders: Record<Kind, (key: string, format: Format) => number> = {
  "technical-section": (key, { technicalOffer }) =>
    technicalOffer.filter((section) => section.id === key).length,
  annex: (key, { annexes }) =>
    annexes.filter((annex) => annex.id === key).length,
  "annex-field": (key, { annexes }) =>
    annexes.filter((annex) => annex.fields.some((field) => field.id === key))
      .length,
};

export const placeText: Record<Kind, (key: string) => string> = {
  "technical-section": (key) => "la sección «" + key + "» de la oferta técnica",
  annex: (key) => "el Anexo «" + key + "»",
  "annex-field": (key) => "el campo «" + key + "» de los Anexos",
};

const fromPlace: Record<Kind, (key: string) => string> = {
  "technical-section": (key) =>
    "de la sección «" + key + "» de la oferta técnica",
  annex: (key) => "del Anexo «" + key + "»",
  "annex-field": (key) => "del campo «" + key + "» de los Anexos",
};

export const resolves = (place: PlaceRef, format: Format) =>
  holders[place.kind](place.id, format) === 1;

const reference = z.union([
  placeRef,
  id.transform((key) => ({ kind: "untyped" as const, id: key })),
]);

export const typedPlace = (source: PlaceRef | string) => {
  const place = reference.parse(source);

  return place.kind === "untyped" ? undefined : place;
};

function placeIssue(source: PlaceRef | string, format: Format) {
  const place = reference.parse(source);

  if (place.kind === "untyped")
    return (
      "toma evidencia de «" +
      place.id +
      "» sin decir si es un campo de Anexo, un Anexo o una sección de la oferta técnica."
    );

  const found = holders[place.kind](place.id, format);

  if (found === 1) return undefined;

  return (
    "toma evidencia " +
    fromPlace[place.kind](place.id) +
    (found === 0
      ? ", que la Licitación no tiene."
      : ", que está en más de un Anexo.")
  );
}

const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const mentions = placeKinds.map((kind) => {
  const [before, after] = placeText[kind]("\0").split("\0");

  return {
    kind,
    pattern: new RegExp(escaped(before) + "([^»]*)" + escaped(after), "g"),
  };
});

const key = (place: PlaceRef) => place.kind + " " + place.id;

function namedIn(formula: string): PlaceRef[] {
  const found = mentions
    .flatMap(({ kind, pattern }) =>
      [...formula.matchAll(pattern)].map((match) => ({
        at: match.index,
        place: { kind, id: match[1] },
      })),
    )
    .toSorted((a, b) => a.at - b.at);

  return [...new Map(found.map(({ place }) => [key(place), place])).values()];
}

export function sourceIssues({
  criteria,
  annexes = [],
  technicalOffer = [],
}: TenderDocument): Issue[] {
  return (criteria?.items ?? []).flatMap((criterion, index) => {
    const path = "criteria.items." + index;
    const named = "El Criterio «" + criterion.name + "» ";

    if (criterion.sources?.length === 0)
      return [
        {
          path: path + ".sources",
          message:
            named +
            "no nombra ningún lugar donde la oferta acredite su evidencia.",
        },
      ];

    const sources = criterion.sources ?? [];
    const listed = new Set(
      sources.flatMap((source) => {
        const place = typedPlace(source);

        return place === undefined ? [] : [key(place)];
      }),
    );
    const unlisted = namedIn(
      z.string().safeParse(criterion.formula).data ?? "",
    ).flatMap((place) =>
      listed.has(key(place)) ? [] : [placeText[place.kind](place.id)],
    );

    return [
      ...sources.flatMap((source, position) => {
        const issue = placeIssue(source, { annexes, technicalOffer });

        return issue === undefined
          ? []
          : [{ path: path + ".sources." + position, message: named + issue }];
      }),
      ...(unlisted.length === 0
        ? []
        : [
            {
              path: path + ".formula",
              message:
                named +
                "nombra en su fórmula " +
                new Intl.ListFormat("es").format(unlisted) +
                ", que no lista con ese tipo en sus fuentes.",
            },
          ]),
    ];
  });
}
