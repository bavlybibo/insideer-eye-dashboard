import { PageContainer } from "@/components/layout/page-container";
import { DataState } from "@/components/ui/data-state";

export function PlatformCoreSkeleton({ variant = "split" }: { variant?: "split" | "matrix" | "timeline" }) {
  return (
    <PageContainer>
      <DataState
        className="min-h-[18rem]"
        description={`Resolving the ${variant} workspace evidence and current provider state.`}
        presentation="panel"
        state="loading"
        title="Loading platform workspace"
      />
    </PageContainer>
  );
}
