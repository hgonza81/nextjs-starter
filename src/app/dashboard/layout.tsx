import { LayoutDashboard } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import type { NavGroup } from "@/components/layout/nav";
import { authCopy, LogOutButton } from "@/modules/auth";

import {
  requireActiveTenant,
  requireVerifiedContext,
} from "./_lib/dashboard-session";

const copy = authCopy.dashboard;

const NAV_GROUPS: readonly NavGroup[] = [
  {
    items: [
      {
        href: "/dashboard",
        label: copy.title,
        icon: <LayoutDashboard className="size-5" aria-hidden />,
      },
    ],
  },
];

/**
 * Guarded shell (AUTH-FR-06): verifies the session itself, before any markup,
 * then shows the active company in the top bar (AUTH-FR-12).
 */
export default async function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const ctx = await requireVerifiedContext();
  const tenant = await requireActiveTenant(ctx);

  return (
    <AppShell
      companyName={tenant.name}
      navGroups={NAV_GROUPS}
      wordmarkHref="/dashboard"
      userMenu={<LogOutButton />}
    >
      {children}
    </AppShell>
  );
}
