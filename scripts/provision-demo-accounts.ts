import "dotenv/config";
import { auth } from "../src/auth";
import { db } from "../src/server/db";
import { provisionDemoAccounts } from "../src/server/demo-accounts";

// Creates the hosted demo's two accounts and prints their passwords once, as
// JSON on stdout (ADR 0090). Redirect the output to a new private file;
// noclobber keeps a rerun from truncating the file of the first run:
//   (set -o noclobber; umask 077; node --import tsx scripts/provision-demo-accounts.ts > "$HOME/bob-demo-accounts.json")
if (process.stdout.isTTY) {
  console.error(
    "Las contraseñas se muestran una sola vez. Redirigí la salida a un archivo privado.",
  );
  process.exit(1);
}

try {
  const accounts = await provisionDemoAccounts(await auth.$context);
  process.stdout.write(JSON.stringify({ accounts }, null, 2) + "\n");
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "No se crearon cuentas.",
  );
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
