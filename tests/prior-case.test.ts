import { describe, expect, it } from "vitest";
import { priorRequest } from "../src/tenders/prior-case";

describe("priorRequest", () => {
  it("reads the distinctive subject of an explicit reuse request", () => {
    expect(
      priorRequest(
        "Prepara una nueva licitación con base a la anterior de limpieza de quebradas, con anexos editables",
      ),
    ).toEqual({ by: "subject", terms: ["quebradas"] });
  });

  it("prefers a tender code over the subject", () => {
    expect(
      priorRequest(
        "Reutiliza la licitación anterior 2345-96-lr26 de quebradas",
      ),
    ).toEqual({ by: "code", code: "2345-96-LR26" });
  });

  it.each([
    "crea una nueva licitación de mantenimiento de quebradas",
    "Reconstruye la licitación 2345-96-LR26.",
    "crea una nueva licitación con base en la anterior",
    "Basada en la licitación anterior, crea todos los documentos editables",
    "No crees una licitación con base a una anterior de quebradas",
    "¿Puedes crear una licitación con base a una anterior de quebradas?",
    "¿Reutilizaste la licitación anterior 2345-96-LR26?",
    "crea una licitación con base a la anterior de quebradas, canales, esteros y riberas",
  ])("ignores requests that do not name a prior case to reuse: %s", (text) => {
    expect(priorRequest(text)).toBeUndefined();
  });
});
