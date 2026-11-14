# Backlog — epic 003

- Rate limiting for login and sign-up (known gap, decision D6; see `reviews/architect.md` and the GoTrue IP spike).
- Known gap (AUTH-FR-09): GoTrue's own user-update endpoint is reachable with the public anon key plus a user token, so an email change could bypass the app (with `enable_confirmations = false` it may apply without confirmation). The app offers no way to change the email; the architect may close the gap later by Auth config or a proxy.
