# Number each Oferta write

Extends [0032](0032-history-of-tender-and-offer-writes.md) for the Oferta and supersedes the timestamp check of [0023](0023-offer-writes-build-on-the-stored-revision.md). Timestamps can coincide and cannot identify which content two concurrent reports saw.

Migration 0011 initializes existing Ofertas at 1 using column defaults so even frozen submissions keep their data and dates. Their first snapshot has no inferred writer or part. New Ofertas start at 0. The locked transaction increments revision, stores the entire snapshot and records the owner account, writer, part and turn when present. History is append-only and foreign keys restrict deletion for the lifetime of the Oferta. The supplier API uses that integer for save and submit. A second pointer, contentRevision, names the last write to a preparation part so reviews can advance history independently under [0033](0033-offer-prepared-by-area-and-reviewed-by-two-advocates.md).
