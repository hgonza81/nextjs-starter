/**
 * Public API of the `auth` module. Other code imports the module only through
 * this file (`@/modules/auth`), never its internals (ADR 0001 rule 1).
 */
export { authCopy } from "./copy";
export { defineAuthedAction } from "./define-authed-action";
export { getUser, type GetUserOutcome } from "./get-user";
export type { VerifiedContext } from "./verified-context";
export { signUp } from "./actions/sign-up";
export { SignUpForm } from "./components/sign-up-form";
export { login } from "./actions/login";
export { LoginForm } from "./components/login-form";
export { signOut } from "./actions/sign-out";
export { LogOutButton } from "./components/log-out-button";
