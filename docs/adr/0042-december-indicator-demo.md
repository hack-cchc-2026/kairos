# December indicator demo

Extends the classification example of [0027](0027-budget-estimator-costing-tier-and-schedule.md) for #61. The PostgreSQL test harness alone loads the supplied December 2026 SII fixture. It uses Santiago civil dates and passes the resulting UTM or finance Pendiente explicitly into the same integer-peso classification used by KAI. The existing default lookup, publication checks and schedule are unchanged. Keep numeric conversions in SQL, preserve decimals and never fall back to another date or a network request.
