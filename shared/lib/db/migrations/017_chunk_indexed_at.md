# Migration 017 — Azure Search Schema Extension

Dieses "Migration" ist **kein SQL** sondern eine Schema-Änderung im Azure AI Search.

## Was

Neues Feld `indexed_at` (Edm.DateTimeOffset, filterable, sortable, retrievable) in allen Chunk-Indizes.

## Wann

Automatisch beim Server-Start via `ensureIndexExists` für alle Indices die die Reconcile-Logik durchlaufen.

## Backfill

Bestehende Chunks haben `indexed_at = null`. Die Hub-UI zeigt dafür eine graue Ampel
("Alter unbekannt"). Ein Backfill wäre möglich via Batch-Update, ist aber in V1 nicht
drin — neue Uploads haben den Wert korrekt.

## Kein Rollback nötig

Feld-Add ist additiv und nicht-breaking.
