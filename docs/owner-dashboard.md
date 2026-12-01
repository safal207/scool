# SCHOOL-004 — owner dashboard (offline MVP)

Open owner.html locally or from a preview. This is a static local report viewer, not an authenticated admin area. No link is added to the student site. A noindex tag is not access control. Never commit reports or private data to this public repository.

Import a JSON object with schema: 1 and rows. Rows are aggregate counts, grouped by date (YYYY-MM-DD), source, page, event; each grouping key must be unique. Count must be a nonnegative integer. Source and event values match SCHOOL-003. page is lesson or landing; telegram_click only on landing, other non-page_view events only on lesson. Report producers must explicitly include zero rows where useful; absent events are treated as zero only within nonempty filtered input. Empty reports show dashes. Data source may have incomplete coverage; the UI is not a unique-visitor or sales dashboard.

Example (illustration only, NOT actual metrics):
```json
{"schema":1,"rows":[{"date":"2026-12-01","source":"youtube","page":"lesson","event":"lesson_start","count":1}]}
```

The importer rejects unrecognized keys and arbitrary text fields. Nothing is persisted or sent to a server. Real collector and owner authentication remain separate work: select hosting, implement ingestion and aggregates, rate limits, privacy and retention, verify authorization and deploy a separate private dashboard. Keep public lesson functionality independent.
