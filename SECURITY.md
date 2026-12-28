# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's **Report a vulnerability** button
(Security tab > Advisories) to send a private report.

## Design notes

- Authentication: Supabase Auth; the API verifies the JWT signature (ES256 via JWKS), issuer, audience and expiry.
- Isolation: every query is scoped to the authenticated owner; other users' resources return 404.
- Database: Row Level Security is enabled on every table and the `anon` / `authenticated` roles have no privileges. Only the backend connects, with its own credentials.
- Abuse limits: upload size (20 MB), pages, extracted text and chunk count per document; per-user quotas (workspaces, documents, questions per day).
- Prompt injection: retrieved passages are passed to the model as untrusted data; citations are validated against the real sources.
- Secrets live in environment variables only (`.env` is git-ignored); production refuses to start without authentication or with a wildcard CORS origin.
- Private mode runs entirely in the browser: documents and questions are never sent to a server.
