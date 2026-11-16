# 003 Auth and memberships: designer comparison (AUTH-T-45)

Task AUTH-T-45, requirement AUTH-FR-14 (and AUTH-NFR-04, 05). Compared: the implemented `/signup`, `/login` and `/dashboard` against `wireframes.md` v1 (approved; open points W1 to W5 are section 6, all taken with the recommendation), `docs/design-system.md` and spec 6.5, using screenshots from a production build plus the screen source (read-only: `src/modules/auth/copy.ts`, the two form components, `auth-layout.tsx`, `app-shell.tsx`, the dashboard files, `globals.css`). No code was changed and no redesign is proposed.

Classification: **match** (as wireframed), **acceptable** (differs but within the design system and the approved intent, or is a capture artifact), **must fix** (breaks the wireframe or the system in a way users would notice). Where a state could not be judged from the evidence, it says so and is not counted as a match.

## Summary

- **Must fix: none.**
- Layout, states, microcopy and tokens match the wireframes across the screens. Copy in the screenshots is verbatim from the wireframes and from the shared constants file (D4 copy reviewed in the source and in the shots that show it).
- Four deviations are accepted or noted (D-1 to D-4 below). Four evidence gaps (G-1 to G-4) could not be judged from these screenshots; none of them is a defect found, and each has a suggested re-check.
- Scheme and width coverage is uneven by design of this review (see "Coverage"): I did not view all 134 images.

## Deviations

| ID | Where | Wireframe / system | Implemented | Class | Note |
|----|-------|--------------------|-------------|-------|------|
| D-1 | Sign-up at 1280px | Wireframe 1.2: First name and Last name in two columns from `sm`. | One column at every width (`signup-empty-light-1280.png`). | Acceptable | DS 7.1 and the design guidelines prefer single-column forms; the card is only 448px wide. Suggest updating wireframe 1.2 to match (a wireframe fix, not a code fix). |
| D-2 | Auth card footer at 1280px | Wireframe 1.2 and 2.2 and DS 5.1: "Already have an account? Log in" and "New here? Create an account" on one line on desktop. | Prompt and link stacked on two lines at all widths (`signup-empty-light-1280.png`, `login-focus-tab1-light-1280.png`). | Acceptable | Matches the mobile wireframes; consistent between both screens; the link stays clear. Polish: could sit on one line from `sm`. Backlog. |
| D-3 | Sonner toast close button | Wireframe 3.3 draws `[x]` at the right end. | The close button sits on the top-left corner of the toast (Sonner default, `dashboard-signout-error-toast-light-1280.png`). | Acceptable | Same library default as DS 4.9; one global provider. The "Try again" action and the icon are as wireframed. |
| D-4 | Focus ring color in some Tab captures | Shared ring is a 2px `--ring` (indigo) outline (DS 4, `focus-ring`). | Indigo on the wordmark and sign-up fields; a black ring on the login email field, the dashboard nav item, hamburger, "Log out", and the login password field in `login-server-error-light-320.png` (white in `login-server-error-dark-375.png`). | Acceptable (verify) | The CSS only defines indigo (`--ring: var(--primary)`), and buttons use `transition-colors`, which animates `outline-color` from `currentcolor`. The black or white rings are most likely captured at the first frame of that transition. Every ring seen is clearly visible and at least 3:1, so there is no accessibility problem. Re-capture after a short wait to confirm indigo. |

## Evidence gaps (could not be judged)

| ID | State | What I saw | Why it cannot be judged | Suggested re-check |
|----|-------|------------|-------------------------|--------------------|
| G-1 | Sign-up "field errors" at 1280px, both schemes | `signup-field-errors-light-1280.png` and `signup-field-errors-dark-1280.png` show only the First name error and no focus ring; the same state at 320 and 375 (light and dark) shows all six errors with focus on First name. Login at 1280 dark shows all its errors. | Looks like a capture timing or script difference at that width (as if only the first field was blurred, not a full submit). If it were real it would be a behavior bug, but nothing in the form code branches on viewport. | Re-capture at 1280. The e2e tests already assert submit-empty behavior (AUTH-FL-01 ACs); a re-shot closes the visual gap. |
| G-2 | Dashboard skeleton, every width and scheme I viewed | `dashboard-skeleton-light-375`, `-light-1280`, `-dark-320`, `-dark-1280`: the top bar and sidebar are real and correct, but the content area is empty, no skeleton blocks. | The skeleton is revealed 300ms after start by CSS (`.delayed-reveal`, opacity 0 until then). The captures were most likely taken inside that window. I cannot confirm the blocks (page header block, card with three lines) appear. The shell-shown-then-skeleton structure matches wireframe 3.3. | Re-capture the locked state after waiting at least 400ms. |
| G-3 | Dashboard Tab order, first stop | In `dashboard-focus-tab1-light-1280.png` the first Tab lands on the wordmark; at 375 on the hamburger. No visible "Skip to main content" link in either. Wireframe 3.4: the skip link is first. | The source puts the skip link first in the DOM, and `tests/e2e/auth-accessibility-responsive.spec.ts` asserts skip link, wordmark, Dashboard, Log out (1280) and skip link, hamburger, Log out (375). The harness note says Tab 1 is usually the skip link. So these shots probably start one Tab late. Tab 2 states (Dashboard nav item at 1280; "Log out" at 375) are consistent with the wireframed order after the wordmark or hamburger. | Rely on the e2e assertion; optionally re-shoot after a fresh load with no prior focus. |
| G-4 | Sign-up form-level error: focus on the Alert | `signup-server-error-light-375.png` and `-320.png` show the Alert with no visible ring. | Programmatic focus after a mouse or script submit does not trigger `:focus-visible`, so no ring is expected. Whether focus is on the Alert (AUTH-FL-06-AC-6) cannot be seen in a still; the source does it (`ref` callback, `tabIndex={-1}`). | Covered by the e2e test for AC-6. |

## Comparison, one row per screen and state

Screenshots are cited by `<screen>-<state>-<scheme>-<width>` (all `.png`). "Only" means that state was inspected at that single width and scheme.

### Sign-up (`/signup`)

| State | Verdict | Screenshots viewed | Findings |
|-------|---------|--------------------|----------|
| Default, mobile and desktop | Match (D-1, D-2 noted) | empty-light-375, empty-light-1280, empty-dark-375 | AuthLayout on `bg-canvas`, wordmark above a card, h1 "Create your account", muted description (wraps to a one-word "step." line at 375: polish), fields in the wireframed order, show-password toggles, hint "At least 8 characters." under Password only (W5), full-width primary "Create account", footer prompt and "Log in" link. Email placeholder "name@company.com". Dark is token-driven and consistent. |
| Field errors after empty submit | Match at 320 and 375; gap at 1280 (G-1) | field-errors-light-375, field-errors-dark-375, field-errors-dark-320, field-errors-light-1280, field-errors-dark-1280 | Six messages verbatim ("Enter your first name." and so on), icon plus text, red border, hint kept above the Password error, focus on First name. |
| Rule errors (short password, mismatch, 1-character company) | Match | rule-errors-light-375, rule-errors-light-320 (light only) | "Use at least 8 characters.", "Passwords don't match. Check both and try again." (wraps, not truncated), "Use 2 to 100 characters." on the right fields; passwords stay masked; no horizontal scroll at 320. Dark not viewed. |
| Email already registered | Match | duplicate-email-light-375 (only) | Error on Email with a real "Log in" link inside the sentence, focus on Email, both passwords cleared, other values kept, as wireframed (Q1). Button looks darker (hover state in the capture). |
| Form-level server error (fault seam) | Match (G-4 for focus) | server-error-light-375, server-error-light-320 (light only) | One destructive Alert above the first field, copy verbatim, passwords cleared, other values kept, button re-enabled. Alert is not a stacked second message. |
| Submitting ("Creating account…") | Not judged | none | No screenshot of this state was provided; the source swaps the label and sets `aria-busy`, `isLoading`, read-only fields. |
| Filled, not submitted | Not judged visually | none (filled shots were not opened; the filled state is seen in the rule-errors and duplicate shots) | No concern from the shots I did see. |
| Keyboard focus | Match for what was seen | focus-tab1-light-375, focus-tab2-light-375 | Tab 1: wordmark with ring; Tab 2: First name with ring. Matches wireframe 1.4 order (wordmark first, then fields). Later stops not shot. |
| Over-limit copy (D4) | Match (source) | none (not shown in a screenshot) | Source constants: first and last name "Use 100 characters or fewer.", email "Use 254 characters or fewer.", password "Use 18 characters or fewer.". Style is consistent with "Use 2 to 100 characters.". Reviewed from `copy.ts` only; I did not see these rendered. |
| Dark mode | Match | empty-dark-375, field-errors-dark-375, -320, -1280 | Tokens only; error red and indigo button readable; button label is dark on the lighter indigo (a system choice). |

### Login (`/login`)

| State | Verdict | Screenshots viewed | Findings |
|-------|---------|--------------------|----------|
| Default | Match | empty-light-375, empty-dark-320 (1280 default seen indirectly in focus-tab1-light-1280) | h1 "Log in to your account" with no description (W4), Email, Password with toggle and no hint, "Log in", "New here?" plus "Create an account" link. At 1280 the card is vertically centered. |
| Field errors | Match | field-errors-light-375, field-errors-dark-1280 | "Enter your email address." and "Enter your password." verbatim; focus on Email. |
| Wrong credentials | Match | wrong-password-light-375, wrong-password-dark-1280 | One destructive Alert, "Incorrect email or password. Check your details and try again.", Email kept, password cleared and focused, as wireframed; same layout in both schemes. |
| Form-level server error (fault seam) | Match (D-4 for ring color) | server-error-light-320, server-error-dark-375 | "We couldn't log you in. Try again in a moment." in the same Alert slot; the h1 wraps to two lines at 320 without clipping. |
| Submitting ("Logging in…") | Not judged | none | Not captured. |
| Keyboard focus | Match (D-4) | focus-tab1-light-1280, focus-tab2-light-1280 | Wordmark first, Email second, as wireframe 2.4. |

### Dashboard (`/dashboard`)

| State | Verdict | Screenshots viewed | Findings |
|-------|---------|--------------------|----------|
| Empty state, desktop | Match | empty-light-1280 | Sidebar 256px with wordmark and active "Dashboard" item (indigo indicator, surface, bold), top bar with company name left and ghost "Log out" right, h1 "Dashboard", card with icon, "Your dashboard is empty" (h2 look) and the muted sentence, no action. Wordmark is a link (W1). |
| Empty state, mobile | Match | empty-light-375, empty-dark-375 | Hamburger, company name, "Log out" in the top bar; same empty card; dark is correct. |
| Drawer open | Match | drawer-open-light-375, long-names-drawer-open-light-320, long-names-drawer-open-dark-375 | Drawer from the left, ~288px, wordmark, close X, active Dashboard item, scrim over the page, as wireframe 3.2. Esc and focus return not testable in a still (AUTH-FL-06-AC-5 is covered by e2e). |
| Loading skeleton | Not judged (G-2) | skeleton-light-375, skeleton-light-1280, skeleton-dark-320, skeleton-dark-1280 | Shell is shown, as wireframe 3.3 allows; skeleton blocks not visible in these captures. |
| Sign-out error toast | Match (D-3) | toast-light-375, toast-light-1280, toast-dark-1280 | Sonner toast: error icon, "We couldn't log you out. Try again.", "Try again" action, close button; bottom full-width on mobile, bottom-right on desktop; the "Log out" button is back to its normal label as the permanent retry. One line at both widths. |
| Signing out ("Logging out…") | Not judged | none | Not captured. |
| Long names (100-character company name) | Match | long-names-light-320, long-names-light-1280, long-names-dark-375 | Company name truncates with an ellipsis, "Log out" always visible, no horizontal scroll at 320. First and last names are not shown on this screen by design, so nothing else to check. Full name is not shown anywhere on mobile (accepted, W3). |
| Keyboard focus | Match for what was seen (G-3, D-4) | focus-tab1-light-1280, focus-tab2-light-1280, focus-tab1-light-375, focus-tab2-light-375 | Wordmark, then Dashboard item (1280); hamburger, then "Log out" (375). Skip link not visible in these shots (G-3); the e2e test asserts it. |
| D4 copy, other dashboard copy | Match (source) | the shots above | "Dashboard", "Log out", "Logging out…", the empty-state texts and the sign-out toast strings equal the wireframe and `copy.ts`. |

## Cross-cutting checks

| Check | Verdict | Basis |
|-------|---------|-------|
| Tokens: no hardcoded colors, hex values or pixel one-offs in the auth module, sign-up, login, dashboard, layout and form files | Match | Search of the source found none; the screens use DS components (Card, Alert, Button, Input, FormField, PasswordInput, Sonner, AppShell, PageSkeleton). |
| Components: one Alert at most, shared FormField error pattern, shared ring | Match | Source and shots. |
| Microcopy: sentence case, verbs on buttons, no blame, same login error for both causes | Match | `copy.ts` and shots. |
| Dark mode on all three screens | Match for the states viewed | See the rows above; dark not viewed for: sign-up rule errors, duplicate, server error; login empty at 375 and 1280; dashboard drawer (plain), focus. |
| Responsive: no horizontal scroll at 320 and 375 | Match for the states viewed | Sign-up (rule errors, server error), login (server error), dashboard (long names, drawer). |

## Coverage (what I did and did not view)

I viewed about 45 of the 134 images, with the source for everything else. Per state:

- Viewed at **one width and scheme only**: sign-up duplicate email (light 375), login field errors at 320 (not viewed at all; 375 light and 1280 dark were), dashboard toast (viewed at light 375, light 1280, dark 1280 only), long-name drawer (light 320 and dark 375).
- Not viewed at all: every "filled" shot, sign-up focus shots at 320, 1280 and dark, login focus shots at 320, 375 and dark, dashboard focus shots in dark and at 320, plain drawer at 320 and dark 375/320, login empty at 1280 light and dark, login wrong password at 320, server-error dark at 320 and 1280 for both forms.
- No screenshots exist (so no verdict) for the submitting states of the three buttons.
- Several states rest on the source plus tests rather than a still image: focus movement to the Alert and to the Password field, Esc and focus return from the drawer, the double-submit guard, and the D4 over-limit messages.

## Follow-ups for the orchestrator

- No fix tasks are needed before AUTH-T-46.
- Optional re-captures to close G-1 to G-3 and D-4: sign-up empty submit at 1280; the dashboard skeleton after 400ms; the dashboard Tab 1 from a fresh load; one keyboard-focus shot after a short wait.
- Backlog candidates (non-blocking): update wireframe 1.2 to single-column name fields (D-1); consider the footer prompt and link on one line from `sm` (D-2); the orphaned word "step." in the sign-up description at 375 (polish).
