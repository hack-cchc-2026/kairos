import { extractPages } from "../src/server/files";
import { kai } from "../src/profile/kai";
import {
  pageText,
  previousTenderDocuments,
} from "../src/tenders/demo-previous";
import { pdf } from "./pdf.mjs";

export const previousTenderPdfs = () =>
  previousTenderDocuments.map((document) => ({
    name: document.name,
    bytes: pdf(document.pages.map(pageText)),
  }));

export const readPreviousTender = () =>
  Promise.all(
    previousTenderPdfs().map(async ({ name, bytes }, index) => ({
      id: "attachment-" + (index + 1),
      name,
      pages: await extractPages(new File([bytes], name), kai.limits),
    })),
  );
