import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { previousTenderPdfs } from "../tests/previous-tender";

const directory = resolve(process.argv[2] ?? "previous-tender-pdfs");

mkdirSync(directory, { recursive: true });

for (const { name, bytes } of previousTenderPdfs())
  writeFileSync(join(directory, name), bytes);

process.stdout.write(directory + "\n");
