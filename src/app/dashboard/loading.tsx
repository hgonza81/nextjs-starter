import { PageSkeleton } from "@/components/layout/page-skeleton";

/**
 * Skeleton while the page streams in (AUTH-FL-03-AC-10); the guard has already
 * run in the layout. Revealed after about 300 ms by CSS only (wireframes), so a
 * fast load shows neither a skeleton flash nor any content early.
 */
export default function DashboardLoading() {
  return (
    <div className="delayed-reveal">
      <PageSkeleton />
    </div>
  );
}
