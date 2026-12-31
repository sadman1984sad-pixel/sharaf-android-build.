# Markaz Sharaf 0.5.0 — AI Vision Price List Reader

## Visual AI reader
- Add an optional AI vision path for reading complete Arabic price-list images and side-by-side tables.
- Send original-resolution images to a private Cloudflare Worker proxy, using the Responses API with `detail: original` and Structured Outputs.
- Return row-level product names, table side, prices, confidence, raw transcription, and uncertainty notes.
- Supply the product catalog as recognition hints without allowing the model to invent rows or prices.
- Keep local Tesseract OCR as an automatic fallback when the AI endpoint is not configured or unavailable.
- Keep all recognized rows in the existing manual review flow; no prices are changed automatically.

## Security and configuration
- Store the OpenAI API key only as a Cloudflare Worker secret.
- Require a separate access token between the app and the private Worker.
- Add a connection test and settings card for the Worker URL and access token.
- Exclude the access token from JSON backups and preserve the local token when restoring a backup.
- Add automated tests for authentication, CORS, request validation, structured output, and AI-reader integration.

## Other fixes
- Fix Add Selected, Add All, Add New Products and exact-match review-queue behavior from the 0.4.3 work.
- Preserve 0.4.1 image-aware JSON backup support and 0.4.2 OCR table recovery.
