import { DataState } from "@/components/ui/data-state";

export function ProductWorkspaceSkeleton({
  variant = "workspace",
  label,
}: {
  variant?: "workspace" | "table" | "detail";
  label?: string;
} = {}) {
  const description = variant === "table"
    ? "Resolving the current table evidence and access scope."
    : variant === "detail"
      ? "Resolving the selected entity, evidence and relationships."
      : "Resolving the current workspace evidence and operator context.";
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-7">
      <DataState
        className="min-h-[18rem]"
        description={description}
        presentation="panel"
        state="loading"
        title={label ?? "Loading workspace"}
      />
    </div>
  );
}
