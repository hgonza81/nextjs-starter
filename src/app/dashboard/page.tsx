import { LayoutDashboard } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { authCopy } from "@/modules/auth";

import {
  requireOwnProfile,
  requireVerifiedContext,
} from "./_lib/dashboard-session";

const copy = authCopy.dashboard;

export const metadata: Metadata = { title: copy.title };

/** Empty dashboard (AUTH-FR-06): verifies the session itself, like the layout. */
export default async function DashboardPage() {
  const ctx = await requireVerifiedContext();
  await requireOwnProfile(ctx);

  return (
    <>
      <PageHeader title={copy.title} />
      <Card className="items-center text-center">
        <LayoutDashboard className="size-6 text-muted-foreground" aria-hidden />
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{copy.emptyTitle}</h2>
          <p className="max-w-xs text-sm text-muted-foreground">
            {copy.emptyDescription}
          </p>
        </div>
      </Card>
    </>
  );
}
