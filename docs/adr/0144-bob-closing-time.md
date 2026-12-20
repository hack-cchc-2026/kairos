# Display closing times in Santiago in Bob's viability checks

Extends [0019](0019-viability-verdicts-computed-by-rules.md). Viability
checks stored the closing instant correctly but displayed the raw UTC
timestamp next to a Chilean deadline. Display valid closing instants with
the same Santiago formatter as the catalog. Preserve the stored evidence,
the day used to check validity, pending dates and other quotations.
