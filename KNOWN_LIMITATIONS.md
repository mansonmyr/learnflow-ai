# Known Limitations

## AI execution boundary (security-relevant)

**Gemini requests currently execute in browser code** via the Firebase AI
Logic SDK (`firebase/ai` imported by `courseExtractionService.ts`). The
Netlify Function does not call Gemini.

Consequences and mitigation:
- The `sourceAiPermission` claim sent from the browser is NOT a trusted
  authorisation signal by itself. Enforcement currently works because:
  1. The read-course-page function authoritatively marks
     `aiProcessingPermitted` on every retrieval response (server-side,
     based on the provider adapter registry).
  2. The wizard gate consults that server-provided value, not a client
     claim — a tampered claim cannot flip it (tested).
- For production hardening, the Gemini call should move into a Netlify
  Function that verifies Firebase Auth + App Check and applies the
  provider policy (from the connector registry) before calling the model.
  This is the documented next step; it is deliberately not introduced in
  this task.

## Credential preflight

`GET /.netlify/functions/read-course-page` is the reader endpoint;
credential preflight is available as an exported helper
(`credentialPreflight`) in the same module — it reports which
environment variables are present and whether the private key parses,
without printing any values.

Required env vars (Netlify UI → Site settings → Environment variables;
use `netlify dev` locally so the function sees them):
- FIREBASE_SERVICE_ACCOUNT_PROJECT_ID
- FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL
- FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY (literal \n newlines in the
  Netlify UI are converted by the function; keep the key's PEM format)
- Minimum IAM: the Firebase Admin SDK needs a service account with the
  "Firebase Admin" role (or Service Account User + Token Requestor
  permissions) for App Check token verification.

To test locally with the variables stored in Netlify:
`netlify dev --port 8888` (the CLI fetches environment variables from
the linked site when logged in via `netlify login`).

## Rate limiting

The in-memory per-user rate limit is best-effort per function instance,
NOT a guaranteed global quota.

## Provider capability notes

- Coursera: catalogue endpoints are technically accessible but their
  formal API status is unverified — labelled public_catalog_endpoint;
  storage/AI/distribution facets unverified or restricted until the
  Developer Program Agreement terms are accepted.
- Microsoft Learn: official Platform API v1 documented; storage of
  catalogue metadata granted within intended use; AI processing of
  catalogue metadata is unverified (needs explicit authorisation
  review); redistribution restricted (Microsoft APIs ToU 3(b)(14)).
- Udemy: Affiliate API v2 discontinued (1 Jan 2025); marketplace import
  stays user-assisted until an operational authorised route exists.
