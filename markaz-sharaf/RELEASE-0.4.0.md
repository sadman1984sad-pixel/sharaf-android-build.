# Markaz Sharaf 0.4.0

- Added product photo selection from the device and optional Wikimedia Commons search.
- Added offline local product image storage and thumbnails in product tables.
- Improved Arabic number and currency parsing for old SYP, new SYP and explicit USD amounts.
- Added a product price history with source, timestamp and OCR confidence.
- Added old/new price comparison and large-change warnings to import review.
- Bulk imports now apply only rows explicitly selected by the user.
- Added a quiet refresh for stale market exchange-rate data while preserving manual rate entries.

Note: Product photos are stored in this device's IndexedDB and are not included in the JSON backup yet.
