/**
 * All user-facing copy of the sign-up, login and dashboard screens (AUTH-FR-14),
 * verbatim from `specs/003-auth-memberships/wireframes.md` v1. Screens and tests
 * read the same strings from here, so tests never repeat string literals.
 *
 * Importable from client and server code: no `server-only`, no runtime imports.
 * Copy for the D4 over-limit messages is added by AUTH-T-15, not here.
 * App shell chrome that already lives in shared components (skip link,
 * "Open navigation", "Loading…", wordmark) is intentionally not duplicated.
 */

/** Strings used by more than one screen; each string appears once in this file. */
const shared = {
  emailLabel: "Email",
  emailPlaceholder: "name@company.com",
  passwordLabel: "Password",
  showPassword: "Show password",
  hidePassword: "Hide password",
  emailRequired: "Enter your email address.",
  emailInvalid: "Enter a valid email address, like name@company.com.",
  networkFailure: "We couldn't reach the server. Check your connection and try again.",
} as const;

export const authCopy = {
  shared,

  signUp: {
    title: "Create your account",
    description: "Set up your account and your company in one step.",
    firstNameLabel: "First name",
    lastNameLabel: "Last name",
    passwordHint: "At least 8 characters.",
    confirmPasswordLabel: "Confirm password",
    companyNameLabel: "Company name",
    submit: "Create account",
    submitting: "Creating account…",
    loginPrompt: "Already have an account?",
    loginLink: "Log in",
    errors: {
      firstNameRequired: "Enter your first name.",
      lastNameRequired: "Enter your last name.",
      passwordRequired: "Enter a password.",
      passwordTooShort: "Use at least 8 characters.",
      confirmPasswordRequired: "Confirm your password.",
      confirmPasswordMismatch: "Passwords don't match. Check both and try again.",
      companyNameRequired: "Enter your company name.",
      companyNameLength: "Use 2 to 100 characters.",
      // The "Log in" link inside this message is rendered by the screen.
      emailAlreadyRegistered: "An account with this email already exists. Log in instead.",
      serverFailure: "We couldn't create your account. Try again in a moment.",
    },
  },

  login: {
    title: "Log in to your account",
    submit: "Log in",
    submitting: "Logging in…",
    signUpPrompt: "New here?",
    signUpLink: "Create an account",
    errors: {
      passwordRequired: "Enter your password.",
      // One message for a wrong password and an unknown email (AUTH-BR-10).
      wrongCredentials: "Incorrect email or password. Check your details and try again.",
      serverFailure: "We couldn't log you in. Try again in a moment.",
    },
  },

  dashboard: {
    title: "Dashboard",
    logOut: "Log out",
    loggingOut: "Logging out…",
    emptyTitle: "Your dashboard is empty",
    emptyDescription: "Things you add to your company will show up here.",
    // Fallback only if the company name is somehow unavailable.
    companyNameFallback: "Your company",
    signOutError: {
      message: "We couldn't log you out. Try again.",
      action: "Try again",
    },
  },
} as const;
