import { PageSkeleton } from "@/components/layout/page-skeleton";

/** Skeleton while the page streams in (AUTH-FL-03-AC-10); the guard has already run in the layout. */
export default function DashboardLoading() {
  return <PageSkeleton />;
}
