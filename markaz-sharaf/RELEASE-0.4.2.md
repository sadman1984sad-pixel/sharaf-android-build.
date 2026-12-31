# Markaz Sharaf 0.4.2

## OCR table import

- Repeated central price columns are no longer discarded just because product names are near both sides of the price cell.
- Tall price sheets trigger additional sparse-text OCR passes when the initial pass extracts fewer than eight products.
- The app compares grayscale and thresholded OCR results and keeps the extraction with the stronger row yield.

## Included from 0.4.1

- JSON backups include local product images and their MIME type and attribution/license/source metadata.
- Restore imports image records into IndexedDB and remains compatible with version 2 JSON backups.
