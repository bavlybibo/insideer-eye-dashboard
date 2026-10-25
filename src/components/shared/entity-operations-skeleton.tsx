import { PageContainer } from "@/components/layout/page-container";
import { DataState } from "@/components/ui/data-state";

export function EntityOperationsSkeleton({ label }: { label: string }) {
  return (
    <PageContainer>
      <DataState className="min-h-[18rem]" description="Resolving entity evidence, access context and current operational state." presentation="panel" state="loading" title={label} />
    </PageContainer>
  );
}
