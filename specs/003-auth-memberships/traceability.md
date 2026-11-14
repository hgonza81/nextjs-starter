# 003 Auth and Memberships: traceability check

Checked by a fresh product-manager instance, before the spec checkpoint. Inputs: `requirements.md`, `flows.md`, `wireframes.md` v1, `questions.md`, `reviews/`, ADRs 0017 to 0019, `spec.md` (Draft). Tasks do not exist yet, so the task and test links are checked against spec sections 10 and 11 only. Nothing was edited except this file.

Tags: **fix-in-spec** (orchestrator can correct it) / **ask-PO** (Product Owner decides).

## 1. Verdict

The chain requirement to flow to screen to spec holds. Every approved requirement (AUTH-FR-01 to 10, AUTH-NFR-01 to 07) has a flow, an AC and a place in the spec. All three screens trace to FL-01 to FL-05. Every FR and NFR cites ACs that exist. No approved requirement was dropped.

There are 3 important findings (F1, F2, F3) and 11 smaller ones. None of the 14 findings requires re-running the review.

## 2. Added IDs: scope or testability?

| ID | Source | Judgment |
|----|--------|----------|
| AUTH-FR-11 (double submit, concurrent sign-up) | BR-15, FL-01-AC-10 (approved), tester review | Testability only. It states the server-side half of an approved rule. No new behavior. |
| AUTH-FR-12 (active company, no-membership error page) | Q3 (approved), D3, D7, ADR 0019 | Testability only. The behavior was decided (Q3, D3, D7). Without FR-12 the company name in the top bar has no source. |
| AUTH-FR-13 and FL-07 (RLS matrix, `is_tenant_member`) | AUTH-NFR-01 (approved), architect review | Testability only. It overlaps NFR-01 and is a second requirement for the same thing (see F9). `is_tenant_member` comes from ADR 0005, not from new scope. FL-07-AC-7 (schema guard) is an architect convention, not user behavior. |
| AUTH-FR-14 (screens match wireframes) | Wireframes v1 (approved) | No new scope, but it is not verifiable as written (see F8). |
| AUTH-NFR-08 (password minimum 8, confirmations off) | FR-02 (approved), architect review | Testability only. The "every cloud project" half cannot be tested (see F10). |
| AUTH-FL-07 | Architect and tester reviews | Not a flow (see F5). |
| D4 limits (names 1 to 100, email at most 254, password at most 72, trim, Unicode count) | Delegated decision plus default | **This is the only real scope addition.** The requirements gave names no limits and no maximums for email or password. The Product Owner delegated the answer to the orchestrator (`questions.md` header) and D4 is "taken by default". It is low impact and reversible. The spec must show it as a decision, not as an approved requirement (F11). |

Other additions, all with an approved or delegated source: `updated_at` columns, nullable `created_by` with `SET NULL`, and FKs to `profiles` (requirements section 5 listed fewer columns); the second Playwright project and `gotrue` in CI (D5); the spikes. None adds user-visible functionality.

## 3. Findings

### Important

| # | Finding | Tag |
|---|---------|-----|
| F1 | **Password limit contradicts the trim and count rule.** FR-02 says password 8 to 72 characters "all after trim", counting Unicode characters. (a) Trimming a password changes the credential. A password typed with a trailing space would be silently altered, and the spec never says whether passwords are trimmed. (b) bcrypt, and so GoTrue, limits passwords to 72 **bytes**, not characters. Tester Q4 said "72 bytes or the GoTrue limit". A 72-emoji password passes the spec and AC-18 but is 288 bytes. AC-18 also requires emoji counted as characters. Result: either AC-18 fails against real GoTrue, or valid input produces a generic 500. Fix: the architect or spike 1 decides the unit (bytes for the password) and says passwords are not trimmed. Then align FR-02, AC-18, D4, `docs/architecture.md` and the tester's boundary cases. | fix-in-spec (architect input). Ask-PO only if the maximum itself should change. |
| F2 | **AUTH-FR-09 "no endpoint to change the email" is not enforceable as written.** GoTrue exposes its own user-update endpoint, reachable with the public anon key and a user's token (obtainable by calling the password grant directly). The spec closes the direct sign-up bypass (AC-19) but not this one. With `enable_confirmations = false` an email change may take effect without confirmation. The only AC for FR-09 (FL-01-AC-11) checks that the profile has no email column, so it does not test the requirement. | ask-PO. Options: (A) accept it: immutable means "the app offers no way", recorded as a known gap in `backlog.md` (recommended for an MVP). (B) Close it at the Auth level (config or a hook), which costs scope. In either case: fix-in-spec to reword FR-09 and its AC. |
| F3 | **Contradiction on an unreachable Auth service.** `flows.md` FL-05 error path says: if the session cannot be verified, treat the visitor as signed out (redirect to `/login`). `flows.md` FL-03 D, the architect and tester reviews, and `spec.md` AC FL-03-AC-6 say an outage on `/dashboard` shows the platform error page. The spec resolves it correctly. The approved flows text still contradicts it. Also unspecified: what `/login` and `/signup` render on page load during an outage. The spec only covers the submit. | fix-in-spec: add one sentence to spec section 12 and a note that FL-05's error path is superseded. State the page-load behavior for `/login` and `/signup` (suggest: show the form, since the visitor is treated as signed out). |

### Smaller

| # | Finding | Tag |
|---|---------|-----|
| F4 | **ACs with no owning requirement.** FL-01-AC-16 (hostile input) and FL-01-AC-19 (direct GoTrue call) are cited by no FR. AC-19 belongs under FR-02 and FR-04. AC-16 belongs under FR-01 or FR-02. AC-16 also has no row in the section 10 test table. | fix-in-spec |
| F5 | **ID scheme.** FL-06 and FL-07 are not flows. `flows.md` has no steps, stories or screens for them, only ACs for FL-06. The spec's section 17 calls them "Flows". The spec also mixes `FL-01-AC-n` and `AUTH-FL-01-AC-n`. Suggest a one-line note: FL-06 means cross-cutting screen ACs, FL-07 means database-access ACs, and AC IDs are always written in full or in short form consistently. Do not renumber. | fix-in-spec |
| F6 | **Flow paths with no AC.** FL-03 C (loading skeleton), FL-03 D (server or DB failure while loading; AC-6 covers only an Auth outage), FL-01 E and FL-02 C network-failure copy (distinct from the server-failure copy in the wireframes), FL-01 G and FL-02 E (links between login and sign-up), BR-14 (no email sent). Suggest one AC each, or declare the path covered by another AC or by the design comparison. | fix-in-spec |
| F7 | **Section 10 gaps in the test mapping.** (a) FL-03-AC-7 ("a request that bypasses the proxy still gets nothing") has no stated mechanism. (b) FL-03-AC-8 ("the event is logged") does not say how it is asserted. (c) Spike 1 does not list the concurrent-duplicate case behind FL-01-AC-14. GoTrue may return a generic unique-violation error and not `user_already_exists`, which would break AC-14 and the Q1 error mapping. Add it to spike 1. | fix-in-spec (architect names mechanisms in tasks) |
| F8 | **FR-14 is not testable as written.** "Layout, states, microcopy, focus order per wireframes" is checked by FL-06-AC-1 to AC-7, which cover only accessibility and responsiveness. The designer's end-of-epic comparison is not an automated test. Either reword FR-14 as "verified by the ui-ux-designer comparison at the end, plus tests asserting the wireframe copy from one constants file" (spec section 10 already says this), or drop FR-14 and rely on FR-01, FR-05 and FR-06. | fix-in-spec |
| F9 | **FR-13 duplicates NFR-01.** Both point to the same ACs (FL-07-AC-1 to 5). Keep one: NFR-01 for the property, FR-13 for the matrix and `is_tenant_member`, with NFR-01 referring to FR-13. | fix-in-spec |
| F10 | **NFR-08 "in every cloud project" is untestable.** No cloud project exists. The test reads only the local `config.toml`. State the cloud half as a pre-deploy checklist item in `docs/architecture.md` or the README, not as a measure. | fix-in-spec |
| F11 | **Decision provenance.** D1 to D7 and Q1 to Q9 were answered by the orchestrator under a delegation ("answer everything yourself"), with the Product Owner approving the spec. D1 to D3 are hard to reverse (ADRs 0017 to 0019). The spec lists them as "Decisions taken" without mentioning the delegation. The spec checkpoint is the Product Owner's chance to ratify them, so the approval request must list D1 to D3 and D4 limits explicitly. Not a defect in the documents. | ask-PO (confirm D1 to D4 at spec approval) |
| F12 | **Sign-out scope is undefined.** The spec says sign-out "ends the session" but not whether it is local (this browser) or global (all devices). The tester raised this and nothing answered it. AC FL-03-AC-4 only tests two tabs, which share one cookie jar. Suggest local scope as the default, reversible. | fix-in-spec (take the default and log it under "Decisions taken by default"). Ask-PO only if global is wanted. |
| F13 | **Missing copy for the D4 limits.** The wireframes have no error text for names over 100, email over 254 or password over 72. Open point 2 admits it, but AC-18 and FR-02 are already normative. The approved wireframes cannot be checked against this copy. Make it a precondition of the sign-up task (designer proposes copy, as the spec suggests) and say so in section 11 or the tasks. | fix-in-spec |
| F14 | **Stray "open point 4" in spec section 15.** It is not an open point ("None; listed so the traceability check does not flag it"). Delete it. It is also wrong to say FR-09 is "met by absence", because of F2 (the Auth-level endpoint). Point 5 ("taken by default") is a decision, not an open point. Move it to section 5. Point 3 (same-tenant profile visibility) is the only item that is really a Product Owner question; it is consistent with the RLS matrix and the one-member-per-company rule. | fix-in-spec |

## 4. Reference and consistency checks (no action needed)

- All AC ranges in FR rows exist. `PH-AC-78` exists in epic 002. ADRs 0005, 0014, 0017 to 0019 and the "Auth and membership conventions (epic 003)" section of `docs/architecture.md` exist. `backlog.md` exists, as the spec says.
- Wireframes section 4 and flows section 7 list the AC ranges of v1 only (for example "FL-02-AC-1 to 6"). The spec extends them (to AC-8). The wireframes are approved, so leave them as they are. The spec table is the current source.
- The epic base commit in the spec (`da766119...`) matches the latest docs commit `da76611`.
- Requirements section 8 decision 3 (wireframes, no Figma) and the spec's "Figma skipped" agree.

## 5. Forward trace for tasks (not yet written)

When `tasks.md` is written, each of these needs an explicit task or test row so the chain does not break: the three spikes (spec section 11, slices 1 to 3); the CSP fixture run against the new forms (AUTH-NFR-03); the per-test user factory; the fault-injection seams for sign-up, login and sign-out failure; FL-06-AC-5 (drawer focus and Esc); the `backlog.md` entry for rate limiting (D6); the end-of-epic designer comparison (FR-14); and the focused security verification of RLS and authentication (README, "Verification").

## 6. Summary of tags

- ask-PO: F2 (immutable email at the Auth level); F11 (ratify D1 to D4 at the spec checkpoint). F1 and F12 become ask-PO only if the maximum or sign-out scope is contested.
- fix-in-spec: F1, F3, F4 to F10, F12 to F14.
