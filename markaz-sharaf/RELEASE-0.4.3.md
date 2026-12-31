# Markaz Sharaf 0.4.3 — Reliable Import Actions

- Fix “add selected” so only checked rows are applied and successfully applied rows leave the review queue.
- Fix “add all” so it processes every valid row, independent of checkbox state, while ambiguous similar matches remain for explicit review.
- Fix “add new products” so it adds only genuinely new, unambiguous rows and never overwrites exact matches.
- Fix exact-match application so exact rows update their matched product and are removed from review even if their checkbox is not selected.
- Preserve unmatched and ambiguous rows in the review list.
- Add regression coverage for all four import actions and row removal.
