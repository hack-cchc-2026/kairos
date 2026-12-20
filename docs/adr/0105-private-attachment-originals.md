# Preserve private originals for download and reprocessing

2026-12-19. [#95](https://github.com/kairos-engineering/bob-platform/issues/95). Extends [0017](0017-attachment-pages-searched-in-postgresql.md) and [0035](0035-production-on-railway.md). Changes the text-only retention decision in [0004](0004-delivery-and-drafts.md) and [0037](0037-kai-scan-ingestion.md) for installations that enable a private bucket.

A scan can fail after the person uploads a file. Without its bytes the person has to find and upload the file again. Both roles may retain originals in an operator-configured private S3 bucket. The default remains text only. Migration 0014 adds a nullable SHA-256 digest. Existing attachments keep their page text and no digest.

Validate uploads locally, admit the turn, then conditionally write each original under a key derived from the conversation ID and digest. An existing object must match byte for byte. Record the batch only after storage succeeds. For scans, commit these records before OCR and add validated pages in a second transaction for the whole batch. Only page text enters search, citations and the agent context. A failed read cannot replace earlier evidence.

The server checks session, conversation ownership and attachment membership on every download or reuse. It checks the digest and serves a download with private, no-store caching. The client receives an attachment ID. Reprocessing submits one original in a new turn with the same limits, admission and spending rules. Replaying a turn does not write objects or buy OCR again.

Object storage and PostgreSQL have separate lifetimes. A failed write or transaction can leave unreferenced objects. No automatic deletion or backfill is part of this decision. Operators must manage retention and recovery for both stores.
