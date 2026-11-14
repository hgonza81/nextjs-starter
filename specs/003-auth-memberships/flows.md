# 003 — Auth and Memberships: flows

Stage: **2. Flows** (approved by the Product Owner, 2026-11-13). Source: `requirements.md` (approved, including section 8 decisions). Nothing here goes beyond it; ambiguities are in section 9.
Technical inputs in `notes-from-002.md` are for the review round and are deliberately not used here.

## 1. Actors and goal

| Actor | Description |
|-------|-------------|
| Visitor | A person with no session. |
| User | A person with a session (signed up or logged in). In this epic a user belongs to exactly one company. |

Goal: a visitor can create an account and a company, log in, reach an empty dashboard that only a signed-in user can see, and sign out.

Terms: a **tenant** is a **company** (UI says "company"). Email confirmation is disabled: sign-up signs the user in immediately and sends no email.

## 2. Flows

### AUTH-FL-01 Sign-up (AUTH-FR-01 to 04, 10)

Main path:
1. Visitor opens `/signup`.
2. Visitor fills first name, last name, email, password, confirm password, company name.
3. Visitor submits. Client validation runs (rules in section 4); if it fails, see alternative A.
4. Server validates again, then creates user, profile, tenant and membership as one all-or-nothing operation.
5. The user is signed in and redirected to the dashboard.

Alternative and error paths:
- **A. Client validation fails:** nothing is sent; each error is shown next to its field; focus goes to the first invalid field.
- **B. Server validation fails** (client bypassed): the same per-field errors are shown; nothing is created.
- **C. Email already registered (AUTH-FR-03):** a clear error is shown on the email field; no data is created. See open question Q1.
- **D. Creation fails midway or server error (AUTH-FR-04):** a form-level error is shown; no orphan user, profile, tenant or membership remains; the user may submit again.
- **E. Network failure:** a form-level error is shown; the entered values (except passwords, see Q6) are kept.
- **F. Already signed in:** see AUTH-FL-05.
- **G. User has an account:** a link to login is shown below the form.

### AUTH-FL-02 Login (AUTH-FR-05)

Main path:
1. Visitor opens `/login`.
2. Visitor enters email and password and submits.
3. Credentials are valid: a session is created and the user is redirected to the dashboard.

Alternative and error paths:
- **A. Empty or malformed email, or empty password:** field errors are shown; nothing is sent.
- **B. Wrong email or wrong password:** one generic message, "Incorrect email or password", identical for both cases (and for an unknown email); no session is created; the form stays filled except the password.
- **C. Server or network failure:** a form-level error is shown; the user can retry.
- **D. Already signed in:** see AUTH-FL-05.
- **E. No account yet:** a link to sign-up is shown below the form.

### AUTH-FL-03 Dashboard access (AUTH-FR-06)

Main path:
1. User opens `/dashboard` (directly or after sign-up or login).
2. The session is valid: the empty dashboard is shown (minimal structure and a sign-out option).

Alternative and error paths:
- **A. No session:** the visitor is redirected to `/login`; no dashboard content is shown, not even briefly.
- **B. Session ended or invalid** (for example after sign-out in another tab): treated as A.
- **C. Loading:** while the dashboard loads, a skeleton of the page is shown.
- **D. Server failure while loading:** the platform error page (epic 002) is shown; no dashboard content leaks.

### AUTH-FL-04 Sign-out (AUTH-FR-07)

Main path:
1. User activates the sign-out control on the dashboard.
2. The session is ended.
3. The user is redirected to `/login` (see Q4).
4. Opening `/dashboard` (including with the browser Back button) redirects to `/login`.

Alternative and error paths:
- **A. Sign-out fails** (server or network): the user remains on the dashboard and is told sign-out failed, with the chance to retry (see Q5 for the exact feedback).
- **B. Double activation:** a single sign-out happens; the control is disabled while it is in progress.

### AUTH-FL-05 Session redirects (AUTH-FR-08)

1. User with a session opens `/login`: redirected to `/dashboard`.
2. User with a session opens `/signup`: redirected to `/dashboard`.
3. Visitor without a session opens `/dashboard`: redirected to `/login` (AUTH-FL-03 A).
4. Visitor without a session opens `/login` or `/signup`: the page is shown.

Error path: on protected routes, an invalid or missing session redirects to `/login`; a session that cannot be verified because the Auth service is unreachable shows the platform error page (as in AUTH-FL-03 D). On `/login` and `/signup` during an Auth outage the page renders and the form-level error appears on submit. No other routes are touched by this epic.

## 3. User stories

| Flow | Story |
|------|-------|
| AUTH-FL-01 | As a visitor, I want to create my account and my company in one step, so that I can start using the product without extra setup. |
| AUTH-FL-02 | As a returning user, I want to log in with my email and password, so that I can get back to my company's space. |
| AUTH-FL-03 | As a user, I want my dashboard to be visible only to me when signed in, so that my company's space is protected. |
| AUTH-FL-04 | As a user, I want to sign out, so that nobody else can use my session on a shared device. |
| AUTH-FL-05 | As a user, I want login and sign-up to send me to the dashboard when I am already signed in, so that I never see a form that does not apply to me. |

## 4. Business rules (observable behavior)

| ID | Rule |
|----|------|
| AUTH-BR-01 | All six sign-up fields are required. A field that is empty or only spaces counts as empty. |
| AUTH-BR-02 | Email must be a valid email format (sign-up and login). |
| AUTH-BR-03 | Password must be at least 8 characters (sign-up). Login only requires it to be non-empty. |
| AUTH-BR-04 | Confirm password must equal password. |
| AUTH-BR-05 | Company name must be 2 to 100 characters. |
| AUTH-BR-06 | Validation errors appear next to their field. Nothing is sent to the server while client validation fails. The server validates again with the same rules. |
| AUTH-BR-07 | An email can be registered only once. A duplicate is rejected with a clear message and creates no data. |
| AUTH-BR-08 | Sign-up creates user, profile (first and last name), tenant and membership together or not at all. |
| AUTH-BR-09 | Each sign-up creates exactly one company, and the user is linked to it. The UI exposes no way to join or create other companies. |
| AUTH-BR-10 | A failed login always shows the same message, "Incorrect email or password", whatever the cause. |
| AUTH-BR-11 | The dashboard requires a session. Login and sign-up are not available to a signed-in user. |
| AUTH-BR-12 | The email cannot be changed: no screen, field or endpoint for it. |
| AUTH-BR-13 | Passwords are never shown in the UI except through the user's own show/hide toggle, and are never repeated back after a failed submit. |
| AUTH-BR-14 | No email is sent in this epic (confirmation disabled). |
| AUTH-BR-15 | Every submit button shows a loading state and ignores repeated activation while a request is in progress. |

## 5. Screen and state inventory

Components are from `docs/design-system.md`. Copy defaults are in its section 8.3 and are refined in wireframes.

### 5.1 Sign-up (`/signup`) — AUTH-FL-01, AUTH-FL-05

Components: AuthLayout (5.1), Wordmark, Card (title as `h1`), FormField, Input (first name, last name, email, company name), PasswordInput (password and confirm, `new-password`), Label, Button (primary submit, full width), Alert (form-level error), Link (to login), Spinner (in button).

| State | Behavior |
|-------|----------|
| Default | Empty form, no errors, submit enabled. |
| Field invalid | Inline error per field (icon and text), invalid border. |
| Submitting (loading) | Button shows spinner and progressive label; form is busy; no double submit. |
| Email taken | Error on the email field with a link to login. |
| Form-level error | Destructive Alert at the top of the form (server or network failure); fields keep their values except passwords. |
| Success | Redirect to the dashboard; no message on the form. |
| Already signed in | Never shown; redirected to the dashboard. |

Empty and no-permission do not apply.

### 5.2 Login (`/login`) — AUTH-FL-02, AUTH-FL-03 A, AUTH-FL-04, AUTH-FL-05

Components: AuthLayout, Wordmark, Card (`h1`), FormField, Input (email), PasswordInput (`current-password`), Label, Button (primary submit), Alert (form-level error), Link (to sign-up), Spinner.

| State | Behavior |
|-------|----------|
| Default | Empty form, submit enabled. |
| Field invalid | Inline error for empty or malformed email, empty password. |
| Submitting (loading) | Button loading state; no double submit. |
| Wrong credentials | Destructive Alert at the top: "Incorrect email or password" (generic). |
| Server or network error | Destructive Alert with a retry-friendly message. |
| Success | Redirect to the dashboard. |
| Already signed in | Never shown; redirected to the dashboard. |

Empty and no-permission do not apply.

### 5.3 Dashboard (`/dashboard`) — AUTH-FL-03, AUTH-FL-04, AUTH-FL-05

Components: AppShell (sidebar with the single "Dashboard" item, top bar, skip link), PageHeader (`h1`), Button (ghost "Log out" in the user-menu slot, with loading state), Spinner, Skeleton and PageSkeleton, empty-state pattern (design-system 7.3: icon, title, one sentence, no action), Toast (only if Q5 option A is chosen).

| State | Behavior |
|-------|----------|
| Empty (the normal state) | Shell plus an empty-state block. No data, no actions beyond sign-out. |
| Loading | Skeleton page header and card. |
| Signing out | Log out button in loading state, not repeatable. |
| Sign-out error | See Q5. |
| Error (server failure) | Platform error page from epic 002. |
| No permission | A visitor never sees this screen: redirected to `/login`. |
| Success | n/a (the screen has no actions with a result). |

Company name in the top bar: see Q3.

### 5.4 Screens not designed

No other screens are added. Errors use the existing platform error pages (epic 002).

### 5.5 Design steps

The three screens (sign-up, login, dashboard) get **ASCII wireframes (step 3)**, as decided by the Product Owner in `requirements.md` section 8. **Figma (step 6) is skipped** by Product Owner decision. Wireframes cover all states in section 5 and the mobile (375px) and desktop (1280px) layouts (AUTH-NFR-05).

## 6. Acceptance criteria (Given/When/Then)

IDs are `AUTH-FL-NN` for the flow and `-AC-n` for each criterion.

### AUTH-FL-01 Sign-up

| ID | Criterion |
|----|-----------|
| AUTH-FL-01-AC-1 | Given a visitor on `/signup`, When they submit valid values in all six fields, Then a user, profile (first and last name), tenant and membership exist, the user is signed in, and they land on `/dashboard`. |
| AUTH-FL-01-AC-2 | Given a visitor on `/signup`, When any field is empty, Then submit shows an error next to each empty field and sends nothing. |
| AUTH-FL-01-AC-3 | Given an invalid email format, When the form is submitted, Then an email error is shown and nothing is sent. |
| AUTH-FL-01-AC-4 | Given a password of 7 characters, When the form is submitted, Then a password length error is shown; with 8 characters no length error is shown. |
| AUTH-FL-01-AC-5 | Given password and confirm password that differ, When the form is submitted, Then a mismatch error is shown on the confirm field. |
| AUTH-FL-01-AC-6 | Given a company name of 1 or 101 characters, When submitted, Then a length error is shown; with 2 and with 100 characters no error is shown. |
| AUTH-FL-01-AC-7 | Given an email that is already registered, When the form is submitted, Then an email-exists error is shown and no new user, profile, tenant or membership is created. |
| AUTH-FL-01-AC-8 | Given the client checks are bypassed and invalid data reaches the server, When the server processes it, Then it rejects it with the same field errors and creates nothing. |
| AUTH-FL-01-AC-9 | Given a failure during any creation step, When sign-up is attempted, Then no orphan user, profile, tenant or membership remains and a form-level error is shown. |
| AUTH-FL-01-AC-10 | Given a submit in progress, When the user activates submit again, Then only one account creation happens. |
| AUTH-FL-01-AC-11 | Given a successful sign-up, When the data is inspected, Then the profile holds first and last name, holds no email, and the email is only in Supabase Auth. |

### AUTH-FL-02 Login

| ID | Criterion |
|----|-----------|
| AUTH-FL-02-AC-1 | Given a registered user on `/login`, When they submit the correct email and password, Then they land on `/dashboard` with a session. |
| AUTH-FL-02-AC-2 | Given a registered email with a wrong password, When submitted, Then "Incorrect email or password" is shown and no session exists. |
| AUTH-FL-02-AC-3 | Given an unregistered email, When submitted, Then the same message and presentation as AC-2 are shown (indistinguishable). |
| AUTH-FL-02-AC-4 | Given empty email or password, or a malformed email, When submitted, Then field errors are shown and nothing is sent. |
| AUTH-FL-02-AC-5 | Given a server failure, When login is submitted, Then a form-level error is shown, no session exists, and the user can retry. |
| AUTH-FL-02-AC-6 | Given a failed login, When the form re-renders, Then the password field is empty. |

### AUTH-FL-03 Dashboard access

| ID | Criterion |
|----|-----------|
| AUTH-FL-03-AC-1 | Given a visitor without a session, When they open `/dashboard`, Then they are redirected to `/login` and no dashboard content is rendered. |
| AUTH-FL-03-AC-2 | Given a signed-in user, When they open `/dashboard`, Then they see the empty dashboard with the sign-out control. |
| AUTH-FL-03-AC-3 | Given a user whose session has ended, When they navigate to `/dashboard`, Then they are redirected to `/login`. |

### AUTH-FL-04 Sign-out

| ID | Criterion |
|----|-----------|
| AUTH-FL-04-AC-1 | Given a signed-in user on the dashboard, When they activate sign-out, Then they are redirected to `/login` and the session is gone. |
| AUTH-FL-04-AC-2 | Given a user who has just signed out, When they open `/dashboard` or press the browser Back button, Then they are redirected to `/login`. |
| AUTH-FL-04-AC-3 | Given a sign-out in progress, When the control is activated again, Then only one sign-out happens. |
| AUTH-FL-04-AC-4 | Given a sign-out that fails, When the failure occurs, Then the user stays on the dashboard and is told it failed, and can retry. |

### AUTH-FL-05 Session redirects

| ID | Criterion |
|----|-----------|
| AUTH-FL-05-AC-1 | Given a signed-in user, When they open `/login`, Then they are redirected to `/dashboard`. |
| AUTH-FL-05-AC-2 | Given a signed-in user, When they open `/signup`, Then they are redirected to `/dashboard`. |
| AUTH-FL-05-AC-3 | Given a visitor without a session, When they open `/login` or `/signup`, Then the page is shown. |

### Cross-cutting (screens)

| ID | Criterion |
|----|-----------|
| AUTH-FL-06-AC-1 | Given the three screens, When navigated with the keyboard only, Then every control is reachable and operable, focus is visible, and each field error is programmatically associated with its field (AUTH-NFR-04). |
| AUTH-FL-06-AC-2 | Given the three screens in light and dark, When checked with the automated accessibility check, Then there are no violations (AUTH-NFR-04). |
| AUTH-FL-06-AC-3 | Given widths of 375px and 1280px, When each screen is shown, Then there is no horizontal scroll and all controls are usable (AUTH-NFR-05). |

## 7. Traceability (requirement to flow)

| Requirement | Flow and rules |
|-------------|----------------|
| AUTH-FR-01 | FL-01, BR-01, BR-09 |
| AUTH-FR-02 | FL-01 A/B, BR-02 to BR-06 |
| AUTH-FR-03 | FL-01 C, BR-07 |
| AUTH-FR-04 | FL-01 D, BR-08 |
| AUTH-FR-05 | FL-02, BR-10 |
| AUTH-FR-06 | FL-03, BR-11 |
| AUTH-FR-07 | FL-04 |
| AUTH-FR-08 | FL-05 |
| AUTH-FR-09 | BR-12, FL-01-AC-11 |
| AUTH-FR-10 | FL-01, FL-01-AC-1, FL-01-AC-11 |
| AUTH-NFR-01, 02, 03, 07 | Design-level; covered in review and spec, not user flows. Behavioral side: BR-06, BR-13 |
| AUTH-NFR-04, 05 | FL-06-AC-1 to 3 |
| AUTH-NFR-06 | Verified at epic acceptance (tests for validation, RLS, E2E sign-up and login) |

## 8. Out of scope (restated from requirements)

Forgot password, invitations, company switcher and default company, admin screen, payments, roles, social login or SSO, profile editing, email confirmation (decided), rejecting personal email domains (decided).

## 9. Decisions on open questions (Product Owner, 2026-11-13)

Flows approved as written. All recommendations were accepted:

| # | Decision |
|---|----------|
| Q1 | A: keep the clear "email already registered" error, as required. |
| Q2 | A: plain redirect to login on session expiry; no info message. |
| Q3 | A: show the company name in the dashboard top bar. |
| Q4 | A: sign-out lands on `/login`. |
| Q5 | A: a failed sign-out is reported with an error toast. |
| Q6 | A: both password fields are cleared after a failed sign-up. |
| Q7 | A: email is trimmed and compared case-insensitively (`Ana@x.com` and `ana@x.com` are the same account). |
| Q8 | A: the empty dashboard uses the design-system empty-state block. |
| Q9 | A: the button label is "Log out". |
