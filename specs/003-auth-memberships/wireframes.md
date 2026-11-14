# 003 — Auth and Memberships: wireframes

Version: **v1** (approved by the Product Owner, 2026-11-13; open points 1 to 5 take the recommendations). Stage 3. Sources: `requirements.md`, `flows.md` (approved, decisions in section 9), `docs/design-system.md` (components, tokens, copy defaults in 8.3). Figma is skipped by decision.

Scope: three screens, `/signup`, `/login`, `/dashboard`. Each has a 375px (mobile) and a 1280px (desktop) layout, every state from `flows.md` section 5, microcopy, focus order, and the IDs covered. Nothing is added beyond the requirements; new ideas are in "Open points" at the end.

Legend: `[ text ]` button, `[______]` input, `(!)` inline error icon (`CircleAlert`), `(o)` icon, `{...}` annotation. All colors, spacing and sizes come from design-system tokens; nothing here introduces a new value.

## 0. Shared decisions

| Topic | Decision |
|-------|----------|
| Layout | Sign-up and login use the **AuthLayout** (DS 5.1): `bg-canvas`, Wordmark above a Card (`max-w-md`), card title is the `h1`. Dashboard uses the **AppShell** (DS 5.2). |
| Wordmark | On auth screens it links to `/`. In the shell it links to `/dashboard` (DS 5.2 defers this link to this epic; see Open point 1). |
| Form behavior | DS 7.1: RHF `mode: "onTouched"`, `noValidate`, one Zod schema shared with the Server Action, focus first invalid field on failed submit, `aria-busy` on the form while submitting. |
| Form-level error | One destructive Alert at the top of the card content (`role="alert"`), above the first field. Cleared on the next submit. Never more than one Alert. |
| Passwords | Cleared after any failed sign-up or login (Q6, AUTH-BR-13, AUTH-FL-02-AC-6). Show/hide toggle resets to masked. Other values are kept. |
| Email | Trimmed and compared case-insensitively (Q7); the field shows what the user typed. |
| Loading label | Progressive verb with the "…" character; button `aria-disabled`, full width, spinner before the label (DS 4.1). |
| Redirects | Signed-in users never see `/login` or `/signup` (redirect before render). Unauthenticated users never see `/dashboard` content, not even briefly (AUTH-FL-05). |
| Session expiry | Plain redirect to `/login`; no message (Q2). The info Alert in DS 8.3 ("Your session expired...") is **not used**. |
| Heading structure | One `h1` per page, no skipped levels. |

---

## 1. Sign-up (`/signup`)

Covers: AUTH-FR-01, 02, 03, 04, 08, 10; AUTH-FL-01 (main, A to G), AUTH-FL-05; AUTH-BR-01 to 09, 13, 15; AUTH-FL-01-AC-1 to 11; AUTH-FL-05-AC-2, 3; AUTH-FL-06-AC-1 to 3.

### 1.1 Mobile, 375px (default state)

```
+---------------------------------+
|            Next.js Starter       |  Wordmark (link to /), centered
|                                  |
| +------------------------------+ |  Card: p-6, gap-6, full width, px-4 outside
| | Create your account          | |  h1
| | Set up your account and your | |  description, muted
| | company in one step.         | |
| |                              | |
| | First name                   | |
| | [__________________________] | |  autocomplete given-name
| |                              | |
| | Last name                    | |
| | [__________________________] | |  autocomplete family-name
| |                              | |
| | Email                        | |
| | [name@company.com__________] | |  type=email, placeholder = format example
| |                              | |
| | Password                     | |
| | [______________________(o)]  | |  (o) = Show password toggle (44px)
| | At least 8 characters.       | |  hint, always visible
| |                              | |
| | Confirm password             | |
| | [______________________(o)]  | |  new-password
| |                              | |
| | Company name                 | |
| | [__________________________] | |  autocomplete organization
| |                              | |
| | [      Create account      ] | |  primary, w-full, 44px
| |                              | |
| | Already have an account?     | |  text-sm muted + Link "Log in"
| | Log in                       | |
| +------------------------------+ |
+---------------------------------+
 top-aligned, py-8 (keyboard does not hide the form); no horizontal scroll
```

### 1.2 Desktop, 1280px (default state)

```
+------------------------------------------------------------------------------+
|                               Next.js Starter                                |  bg-canvas
|                                                                              |
|                  +------------------------------------------+                |
|                  | Create your account                      |                |  card max-w-md
|                  | Set up your account and your company in  |                |  (448px), centered,
|                  | one step.                                |                |  py-12
|                  |                                          |                |
|                  | First name            Last name          |                |  two columns from sm
|                  | [______________]      [______________]   |                |
|                  |                                          |                |
|                  | Email                                    |                |
|                  | [name@company.com____________________]  |                |
|                  |                                          |                |
|                  | Password                                 |                |
|                  | [_________________________________(o)]  |                |  40px controls
|                  | At least 8 characters.                   |                |
|                  |                                          |                |
|                  | Confirm password                         |                |
|                  | [_________________________________(o)]  |                |
|                  |                                          |                |
|                  | Company name                             |                |
|                  | [____________________________________]  |                |
|                  |                                          |                |
|                  | [          Create account              ] |                |
|                  |                                          |                |
|                  | Already have an account? Log in          |                |
|                  +------------------------------------------+                |
+------------------------------------------------------------------------------+
```

Field order (DOM = visual): first name, last name, email, password, confirm password, company name, submit, "Log in" link. Required fields are not marked (DS 4.3).

### 1.3 States

**Field invalid** (after blur, or on submit), shown on the affected fields only. Example after submitting an empty form (focus lands on First name):

```
| First name                   |
| [__________________] {red border}
| (!) Enter your first name.   |
| ...                          |
| Password                     |
| [______________________(o)]  |
| At least 8 characters.       |  hint stays
| (!) Enter a password.        |  error below the hint
```

| Field | Rule (AUTH-BR) | Error copy |
|-------|----------------|-----------|
| First name | required, spaces = empty (BR-01) | Enter your first name. |
| Last name | same | Enter your last name. |
| Email empty | BR-01 | Enter your email address. |
| Email format | BR-02 | Enter a valid email address, like name@company.com. |
| Password empty | BR-01 | Enter a password. |
| Password short | BR-03 | Use at least 8 characters. |
| Confirm empty | BR-01 | Confirm your password. |
| Confirm mismatch | BR-04 (shown on the confirm field) | Passwords don't match. Check both and try again. |
| Company empty | BR-01 | Enter your company name. |
| Company length | BR-05 (1 or 101+ characters) | Use 2 to 100 characters. |

Timing: validate on first blur, then on change; the confirm field re-validates when password changes if it was touched; all fields validate on submit; nothing is sent while any error exists (BR-06). Server-side errors for the same rules use the same copy and are placed on the same fields (FL-01 B).

**Submitting** (BR-15, FL-01-AC-10):

```
| [ (spin) Creating account… ] |  aria-disabled, ignores click and Enter
```
Form `aria-busy="true"`; fields read-only from submit start; no other change.

**Email already registered** (FL-01 C, AUTH-FR-03; Q1 = keep the clear error). Focus moves to Email, passwords are cleared, other values kept:

```
| Email                              |
| [ana@acme.com_____________] {red}  |
| (!) An account with this email     |
|     already exists. Log in instead.|  "Log in" = Link to /login
| Password                           |
| [__________________(o)]            |  cleared
```

**Form-level error** (FL-01 D and E: server failure or network failure). Fields keep their values except both password fields (Q6). Focus moves to the Alert (it is announced via `role="alert"`; the Alert receives programmatic focus so keyboard users are not left on a cleared field), button re-enabled:

```
| +--------------------------------------+ |
| | (!) We couldn't create your account. | |  destructive Alert, top of card content
| |     Try again in a moment.           | |
| +--------------------------------------+ |
| First name  [Ana_______]  ...            |
```

| Cause | Alert copy |
|-------|-----------|
| Server or creation failure (FL-01 D, FL-01-AC-9) | We couldn't create your account. Try again in a moment. |
| Network failure (FL-01 E) | We couldn't reach the server. Check your connection and try again. |

**Success.** Redirect to `/dashboard`; no message on the form (DS 7.1). **Already signed in:** never rendered, redirected (FL-05-AC-2).

### 1.4 Navigation, focus order and accessibility

- Out: Wordmark (to `/`), "Log in" link (to `/login`). In: from `/login` "Create an account", or direct. After success: `/dashboard`.
- Tab order: Wordmark, First name, Last name, Email, Password, Show password, Confirm password, Show password, Company name, Create account, Log in. Show/hide toggles are `type="button"`; Enter in any field submits.
- Each field: visible `<label for>`, `aria-required`, `aria-invalid` when in error, `aria-describedby` = hint id and error id; error container is a polite live region (DS 4.4).
- On failed submit focus goes to the first invalid field; on a form-level error focus goes to the Alert.
- Toggle names: "Show password" and "Hide password"; the two toggles are independent.
- `autocomplete` and `inputmode` per DS 4.2 table; paste and password managers are never blocked.
- Errors use icon plus text, never color alone; focus ring on every control; targets 44px on mobile, 40px from `md`.
- Edge content: long names and long company name wrap inside the input (scroll within the control); long error text wraps, never truncates; the card never grows wider than the viewport (320px reflow).

---

## 2. Login (`/login`)

Covers: AUTH-FR-05, 08; AUTH-FL-02 (main, A to E), AUTH-FL-03 A, AUTH-FL-04 (landing), AUTH-FL-05; AUTH-BR-02, 03, 10, 13, 15; AUTH-FL-02-AC-1 to 6; AUTH-FL-05-AC-1, 3; AUTH-FL-06-AC-1 to 3.

### 2.1 Mobile, 375px (default state)

```
+---------------------------------+
|            Next.js Starter       |
|                                  |
| +------------------------------+ |
| | Log in to your account       | |  h1
| |                              | |
| | Email                        | |
| | [name@company.com__________] | |  type=email, autocomplete email
| |                              | |
| | Password                     | |
| | [______________________(o)]  | |  current-password, no hint
| |                              | |
| | [          Log in          ] | |  primary, w-full
| |                              | |
| | New here? Create an account  | |  Link "Create an account"
| +------------------------------+ |
+---------------------------------+
```

### 2.2 Desktop, 1280px (default state)

```
+------------------------------------------------------------------------------+
|                               Next.js Starter                                |
|                                                                              |
|                  +------------------------------------------+                |
|                  | Log in to your account                   |                |
|                  |                                          |                |
|                  | Email                                    |                |
|                  | [name@company.com____________________]  |                |
|                  |                                          |                |
|                  | Password                                 |                |
|                  | [_________________________________(o)]  |                |
|                  |                                          |                |
|                  | [               Log in                 ] |                |
|                  |                                          |                |
|                  | New here? Create an account              |                |
|                  +------------------------------------------+                |
+------------------------------------------------------------------------------+
```

No description line (the title is enough; nothing to explain). Field order: email, password, submit, "Create an account" link. No "forgot password" link: out of scope.

### 2.3 States

**Field invalid** (FL-02 A, AC-4). Login validates presence and email format only; the password length is not checked (BR-03).

| Field | Error copy |
|-------|-----------|
| Email empty | Enter your email address. |
| Email format | Enter a valid email address, like name@company.com. |
| Password empty | Enter your password. |

**Submitting:** `[ (spin) Logging in… ]`, form `aria-busy`, no double submit (BR-15).

**Wrong credentials** (FL-02 B, BR-10, AC-2, AC-3). One message for wrong password and for unknown email, same Alert, same position. Email kept, password cleared, focus to the Password field (the next thing the user must do). The Alert is `role="alert"`, so it is announced:

```
| +--------------------------------------+ |
| | (!) Incorrect email or password.     | |  destructive Alert
| |     Check your details and try again.| |
| +--------------------------------------+ |
| Email                                    |
| [ana@acme.com____________________]      |  kept
| Password                                 |
| [________________________________(o)]   |  empty, focused
```

**Server or network error** (FL-02 C, AC-5). Same Alert slot; email kept, password cleared, retry enabled:

| Cause | Alert copy |
|-------|-----------|
| Server failure | We couldn't log you in. Try again in a moment. |
| Network failure | We couldn't reach the server. Check your connection and try again. |

**Success:** redirect to `/dashboard`, no message. **Already signed in:** never rendered, redirected (FL-05-AC-1). **Arrival after sign-out or session expiry:** the plain form, with no message (Q2; the toast/alert for sign-out is not requested).

### 2.4 Navigation, focus order and accessibility

- Out: Wordmark (to `/`), "Create an account" (to `/signup`). In: redirect from `/dashboard` (no session, FL-03 A), after sign-out (FL-04), direct.
- Tab order: Wordmark, Email, Password, Show password, Log in, Create an account.
- Same field wiring, live regions and focus ring as sign-up. The Alert text never states which part was wrong. No account-existence leak: identical copy, layout and timing treatment for both causes.
- Edge: the Alert wraps on 320px; no horizontal scroll.

---

## 3. Dashboard (`/dashboard`)

Covers: AUTH-FR-06, 07, 08; AUTH-FL-03 (main, A to D), AUTH-FL-04 (main, A, B), AUTH-FL-05; AUTH-BR-11, 15; AUTH-FL-03-AC-1 to 3; AUTH-FL-04-AC-1 to 4; AUTH-FL-06-AC-1 to 3. Decisions: Q3 (company name in the top bar), Q4 (sign-out lands on `/login`), Q5 (error toast), Q8 (empty-state block), Q9 ("Log out").

### 3.1 Desktop, 1280px (empty state, the normal state)

```
+------------+-----------------------------------------------------------------+
| Next.js    | Acme Industries                                    [ Log out ]  |  top bar h-14, sticky
| Starter    +-----------------------------------------------------------------+
|            |                                                                 |
| nav        | Dashboard                                                       |  h1, page title role
| |(o) Dash- |                                                                 |  no description, no action
|   board    | +-------------------------------------------------------------+ |  Card, max-w-7xl
|            | |                                                             | |
|            | |                           (o)                               | |  LayoutDashboard 24px, muted
|            | |                  Your dashboard is empty                    | |  text-lg semibold
|            | |      Things you add to your company will show up here.      | |  text-sm muted
|            | |                                                             | |  no action
|            | +-------------------------------------------------------------+ |
+------------+-----------------------------------------------------------------+
 sidebar 256px fixed; "|" = 2px primary indicator on the active item (also bold + surface)
```

| Part | Content |
|------|---------|
| Skip link | First focusable element: "Skip to main content" (visible on focus). |
| Sidebar header | Wordmark, link to `/dashboard`. |
| Sidebar nav | `<nav aria-label="Main">`, one item "Dashboard", `aria-current="page"`. |
| Top bar | Left: company name (plain text, `font-medium`, truncates). Right: ghost Button "Log out" in the user-menu slot (DS 5.2). |
| Page header | `h1` "Dashboard". |
| Content | Empty-state block inside a Card (DS 7.3). |

### 3.2 Mobile, 375px (empty state, drawer closed and open)

```
Drawer closed                           Drawer open
+---------------------------------+     +----------------+----------------+
| [=] Acme Industries  [ Log out ]|     | Next.js    [X] | (scrim)        |
+---------------------------------+     | Starter        |                |
| Dashboard                       |     |                |                |
|                                 |     | |(o) Dashboard |                |
| +-----------------------------+ |     +----------------+                |
| |            (o)              | |       w-72, focus trapped, Esc closes,
| |   Your dashboard is empty   | |       focus returns to [=]
| |  Things you add to your     | |
| |  company will show up here. | |
| +-----------------------------+ |
+---------------------------------+
 top bar h-14: hamburger (44px, aria-label "Open navigation"), company name
 (min-w-0, truncates with ellipsis), Log out (ghost, 44px tall)
```

Very long company name: the name truncates with an ellipsis and always leaves room for "Log out"; the full name is not otherwise shown in this epic (see Open point 3).

### 3.3 States

**Loading** (FL-03 C). A `PageSkeleton` region (`aria-busy="true"`, one hidden "Loading…"); the shell (top bar, sidebar) is shown only if the session is already verified, since the guard runs before any dashboard content:

```
+---------------------------------------------------------------+
| [skeleton: company name]                      [skeleton: btn] |
+---------------------------------------------------------------+
| [skeleton: h1 title ~ 160px]                                  |
| +-----------------------------------------------------------+ |
| | [skeleton block]                                          | |
| | [skeleton block, shorter]                                 | |
| +-----------------------------------------------------------+ |
+---------------------------------------------------------------+
```
Skeleton only if loading exceeds about 300ms. Static (no pulse) under reduced motion.

**Signing out** (FL-04 main, B, AC-3):

```
| Acme Industries                          [ (spin) Logging out… ] |
```
Button `aria-disabled`, ignores repeated activation; on success the user lands on `/login` (Q4, AC-1). Browser Back from `/login` after sign-out re-runs the guard and returns to `/login` (AC-2); no dashboard content is rendered.

**Sign-out error** (FL-04 A, AC-4; Q5 = error toast). The user stays on the dashboard, the button returns to "Log out" and can be retried. The toast is the single global Sonner provider, bottom-right from `md`, with an action:

```
                         +----------------------------------------+
                         | (!) We couldn't log you out.  [Try again] [x] |
                         +----------------------------------------+
```

Copy: "We couldn't log you out. Try again." with a "Try again" action that repeats the sign-out (DS 7.2 allows a retry action; the "Log out" button remains as the permanent way to retry, because a toast auto-dismisses and is never the only retry path, DS 4.9). For a network failure the message is "We couldn't reach the server. Check your connection and try again." (DS 8.3 generic).

**Error (server failure while loading)** (FL-03 D): the epic 002 platform error page (`StatusPage`); no dashboard content; not redesigned here. **No session** (FL-03 A, B, AC-1, AC-3): redirect to `/login` before any content renders. **Success / no permission:** not applicable.

### 3.4 Navigation, focus order and accessibility

- In: redirect after sign-up or login, direct. Out: "Log out" (to `/login`), sidebar "Dashboard" (current page, stays), Wordmark (to `/dashboard`).
- Tab order, desktop: Skip link, Wordmark, Dashboard nav item, "Log out" (top bar), main content (nothing interactive). Mobile: Skip link, hamburger, "Log out", main content; inside the open drawer: Wordmark, Dashboard, close.
- DOM order equals visual order. `<header>` for the top bar, `<nav aria-label="Main">`, one `<main>` with the single `h1`. The sticky bar never covers a focused element (`scroll-padding-top`).
- The empty-state title is not a heading level that skips: it is `h2` inside the card (or non-heading text); DS 7.3 leaves the tag open, so it renders as `h2` under the `h1`.
- The toast is announced politely; the Log out button remains the always-available retry.
- Both themes use tokens only; the empty block uses `muted-foreground` for icon and sentence.

---

## 4. Traceability

| Screen | Requirements | Flows and criteria |
|--------|--------------|--------------------|
| Sign-up | AUTH-FR-01, 02, 03, 04, 08, 10; AUTH-NFR-03, 04, 05 | FL-01 (all), FL-05; FL-01-AC-1 to 11; FL-06-AC-1 to 3 |
| Login | AUTH-FR-05, 08; AUTH-NFR-04, 05 | FL-02 (all), FL-05; FL-02-AC-1 to 6; FL-06-AC-1 to 3 |
| Dashboard | AUTH-FR-06, 07, 08; AUTH-NFR-04, 05 | FL-03, FL-04, FL-05; FL-03-AC-1 to 3; FL-04-AC-1 to 4; FL-06-AC-1 to 3 |

Nothing on these screens covers AUTH-FR-09 (immutable email: nothing to design) or the data model requirements (no UI).

## 5. Microcopy summary (changes from DS 8.3)

DS 8.3 defaults are used unchanged except:

| Item | Change | Reason |
|------|--------|--------|
| Session expired Alert on login | Dropped | Decision Q2 |
| Sign-out error | New: toast "We couldn't log you out. Try again." with "Try again" action | Decision Q5 |
| Sign-out loading label | New: "Logging out…" | Progressive form of the Q9 label, per DS 8.2 |
| Company name slot placeholder | "Your company" only if the name is somehow unavailable | DS 8.3; not expected in this epic |

## 6. Open points (not in the requirements; for the Product Owner)

1. **Wordmark link in the shell.** DS 5.2 defers linking the sidebar wordmark to epic 002 (now 003). Recommendation: link it to `/dashboard` (one-line change, no new screen).
2. **Focus after a form-level error on sign-up.** Recommendation: focus the Alert (as drawn). Alternative: leave focus on the submit button and rely on the live region. The first is friendlier for keyboard and screen-reader users.
3. **Full company name.** On mobile a long company name is truncated in the top bar and not shown elsewhere. Recommendation: accept in this epic (a name this long is rare, and the company page is a later epic).
4. **Description on the login card.** None drawn (DS 8.3 gives none). Recommendation: keep it without one.
5. **Password hint on confirm field.** None drawn; the hint appears only on the first password field. Recommendation: keep as is.
