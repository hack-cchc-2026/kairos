"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  calibrate,
  calibrationExample,
  creditedExperience,
  type CalibrationInput,
  type Grade,
} from "@/tenders/rubric-calibration";

const score = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 3 });
const generalNames = {
  price: "Precio",
  experience: "Experiencia",
  methodology: "Metodología",
} as const;
const generalKeys = ["price", "experience", "methodology"] as const;
const grades = [0, 50, 100] as const satisfies readonly Grade[];
const reasonNames = {
  duration: "duración",
  amount: "monto",
  tasks: "tareas",
} as const;

// K13: try the draft rubric's weights on the synthetic offer of the demo.
// Nothing is saved or sent; it never grades a real offer.
export function RubricCalibration() {
  const [input, setInput] = useState<CalibrationInput>(calibrationExample);
  const result = calibrate(input);
  const experience = creditedExperience(input.contracts, input.comparability);
  const setWeight = (key: keyof CalibrationInput["weights"], value: number) =>
    setInput({ ...input, weights: { ...input.weights, [key]: value } });
  const setRow = (index: number, change: { weight?: number; grade?: Grade }) =>
    setInput({
      ...input,
      methodology: input.methodology.map((row, i) =>
        i === index ? { ...row, ...change } : row,
      ),
    });

  return (
    <details className="rounded-lg border p-4">
      <summary className="min-h-11 cursor-pointer font-medium">
        Calibrar la pauta con una oferta ficticia
      </summary>
      <p className="my-2 text-sm">
        Datos de prueba. El cálculo apoya la preparación de la pauta. No
        califica ofertas reales ni adjudica.
      </p>
      <fieldset className="my-3 grid gap-2">
        <legend className="font-medium">Pesos generales (%)</legend>
        {generalKeys.map((key) => (
          <label key={key} className="flex items-center gap-2">
            <span className="w-32">{generalNames[key]}</span>
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              className="min-h-11 w-24 rounded border px-2"
              value={input.weights[key]}
              onChange={(e) => setWeight(key, Number(e.target.value))}
            />
          </label>
        ))}
      </fieldset>
      <h3 className="font-medium">Experiencia en contratos similares</h3>
      <ul className="my-2 text-sm">
        {experience.contracts.map((c) => (
          <li key={c.id}>
            {c.id} ·{" "}
            {c.excluded.length
              ? "Excluido por " +
                c.excluded.map((r) => reasonNames[r]).join(", ")
              : c.newMonths + " meses nuevos"}
          </li>
        ))}
      </ul>
      <p className="text-sm" data-testid="calibration-experience">
        {experience.months} meses únicos · nota {score.format(experience.score)}
      </p>
      <table className="my-3 w-full text-sm">
        <caption className="text-left font-medium">
          Metodología de trabajo
        </caption>
        <thead>
          <tr>
            <th scope="col" className="text-left">
              Subcategoría
            </th>
            <th scope="col">Peso %</th>
            <th scope="col">Nota</th>
          </tr>
        </thead>
        <tbody>
          {input.methodology.map((row, i) => (
            <tr key={row.name}>
              <th scope="row" className="text-left font-normal">
                {row.name}
                <small className="block">
                  Fuente simulada · {row.evidence}
                </small>
              </th>
              <td>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  aria-label={"Peso de " + row.name}
                  className="min-h-11 w-20 rounded border px-2"
                  value={row.weight}
                  onChange={(e) =>
                    setRow(i, { weight: Number(e.target.value) })
                  }
                />
              </td>
              <td>
                <select
                  aria-label={"Nota de " + row.name}
                  className="min-h-11 rounded border px-2"
                  value={row.grade}
                  onChange={(e) =>
                    setRow(i, {
                      grade:
                        grades.find((g) => g === Number(e.target.value)) ?? 0,
                    })
                  }
                >
                  {grades.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p role="status" data-testid="calibration-result">
        {result.status === "complete"
          ? "Metodología " +
            score.format(result.methodology) +
            " · Nota final " +
            score.format(result.total)
          : (result.level === "general"
              ? "Pesos generales"
              : "Pesos de metodología") +
            " suman " +
            score.format(result.sum) +
            " %. Deben ser enteros positivos que sumen 100 %. La pauta no se cierra."}
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-2"
        onClick={() => setInput(calibrationExample)}
      >
        Restablecer ejemplo
      </Button>
    </details>
  );
}
