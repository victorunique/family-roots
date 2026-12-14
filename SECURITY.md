# Security

Use fictional data during development. Never post passcodes, cookies, family data, traces, credentials, resource IDs, screenshots or backups to public issues. Report vulnerabilities privately to the repository owner. A public disclosure channel has not yet been configured.

Use distinct generated high-entropy credentials. Shared credentials convey a role only. Rotate the passcode verifiers, CSRF and rate key secrets and increment AUTH_VERSION after exposure. Revoke existing sessions and check the activity log. Remove exposed private data from history and assess cached copies. Keep private storage, credentials, previews and production separate. A local development server must never be exposed publicly.
