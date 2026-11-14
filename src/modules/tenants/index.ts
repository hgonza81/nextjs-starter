/**
 * Public API of this module. Other code imports the module only through this
 * file (`@/modules/<name>`), never its internals (ADR 0001 rule 1).
 * Export only what other modules need.
 */
export {
  getActiveTenant,
  type ActiveTenant,
  type ActiveTenantOutcome,
} from "./data/get-active-tenant";
