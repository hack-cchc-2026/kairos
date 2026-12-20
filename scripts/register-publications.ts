import "dotenv/config";
import { readFileSync } from "node:fs";
import { db } from "../src/server/db";
import {
  publicationManifest,
  registerPublications,
} from "../src/server/register-publications";

try {
  const manifest = publicationManifest.parse(
    JSON.parse(readFileSync(0, "utf8")),
  );
  await registerPublications(manifest);
  process.stdout.write(
    `Documentos publicados verificados: ${manifest.documents.length}\n`,
  );
} catch {
  process.stderr.write(
    "No se pudo registrar el lote. Revisa la oferta, la importación y los archivos.\n",
  );
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
