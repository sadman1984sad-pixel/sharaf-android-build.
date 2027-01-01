# Markaz Sharaf 0.5.4 — Import Flow and Table Readability

## Import review
- Only exact catalog matches are preselected.
- Updating exact matches removes those rows and leaves all other review rows untouched.
- Adding new products processes only clear new entries; existing or ambiguous matches remain available for review.
- Add selected processes checked rows only.
- Add all applies every valid remaining row, including unresolved similar names as separate imported entries, then closes the review window.
- A select-all / clear-selection button updates the selected counter.

## Price tables
- Product names use larger, heavier responsive typography to make better use of the name column.
- Narrow screens receive a smaller responsive cap to avoid crowding.

## Build variants
- Online OCR APK downloads the Arabic OCR engine and language data when first used.
- Bundled OCR APK includes Arabic and English OCR data for offline use.
- Both variants are built and signature-checked by CI.
