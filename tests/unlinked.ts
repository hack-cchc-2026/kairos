import type { TenderDocument } from "../src/tenders/schema";

export const linkedOnlyTo = (
  data: TenderDocument,
  criterionId?: string,
): TenderDocument => ({
  ...data,
  annexes: data.annexes?.map((annex) => ({
    ...annex,
    fields: annex.fields.map((field) => ({ ...field, criterionId: undefined })),
  })),
  technicalOffer:
    criterionId === undefined
      ? []
      : data.technicalOffer?.map((section) => ({ ...section, criterionId })),
});
