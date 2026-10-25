"use client";
import { ChevronLeft, ChevronRight, Columns3, Download, HardDrive, PanelRightClose, PanelRightOpen, Search, ShieldAlert, Siren, UserRound } from "lucide-react";
import Link from "next/link";
import { CompetitiveWorkspaceHeader } from "@/components/experience/competitive-workspace";
import { WorkspacePriorityStrip } from "@/components/experience/workspace-polish";
import { PageContainer } from "@/components/layout/page-container";
import { SavedViewBar } from "@/components/shared/saved-view-bar";
import { WorkspaceModeSwitcher } from "@/components/shared/workspace-mode-switcher";
import { StatusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { IncidentActionDialog } from "@/features/incidents/components/incident-action-dialog";
import { IncidentMobileCards } from "@/features/incidents/components/incident-mobile-card";
import { IncidentQueueTable } from "@/features/incidents/components/incident-queue-table";
import { FilterSelect, IncidentDetailPanel, IncidentPreparedNotice, IncidentQueueTabs } from "@/features/incidents/components/incident-center-sections";
import { recommendedIncidentViews } from "@/features/incidents/components/incident-center-config";
import { useIncidentCenterController } from "@/features/incidents/components/incident-center-controller";
import { incidentApprovalState, incidentEvidenceCompleteness, incidentInvestigationStage, incidentVerificationState } from "@/features/incidents/components/incident-center-metrics";
import { IncidentCategoryIcon } from "@/features/incidents/components/incident-ui";
import { formatUtcDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { IncidentCategory, IncidentCenterData, IncidentSeverity, IncidentStatus } from "@/types/incident";
export function IncidentCenterWorkspace({
  data,
  canManage,
}: {
  data: IncidentCenterData;
  canManage: boolean;
}) {
  const {
    action,
    canvasExpanded,
    currentPage,
    detailsOpen,
    exportVisibleIncidents,
    incidents,
    notice,
    openIncident,
    pageIncidents,
    resetView,
    selectedIds,
    selectedIncident,
    setAction,
    setCanvasExpanded,
    setDetailsOpen,
    setField,
    setPage,
    setSelectedId,
    setSelectedIds,
    setState,
    severityDistribution,
    showNotice,
    state,
    toggleAllVisible,
    toggleSelection,
    totalPages,
    wide,
  } = useIncidentCenterController(data);
  const incidentEmptyState = data.incidents.length > 0
    ? { state: "no-results" as const, title: "No incidents match this view", description: "Incident evidence exists in this scope, but the current queue tab or filters exclude it." }
    : data.metadata.truthState === "live"
      ? { state: "observed-zero" as const, title: "No incidents observed", description: "The incident provider is live and returned zero incidents in this scope." }
      : data.metadata.truthState === "not-configured" || data.metadata.truthState === "demo"
        ? { state: "not-configured" as const, title: "Incident provider not configured", description: "No authoritative incident provider is configured. Do not interpret this state as zero security incidents." }
        : data.metadata.truthState === "unavailable"
          ? { state: "provider-unavailable" as const, title: "Incident provider unavailable", description: "The configured incident source cannot currently provide evidence." }
          : data.metadata.truthState === "error"
            ? { state: "error" as const, title: "Incident evidence could not be loaded", description: "The source returned an error. Existing risk cannot be inferred from this empty view." }
            : { state: "no-data-window" as const, title: "No current incident evidence", description: "The incident source is stale or has no retained evidence in this view." };

  return (
    <PageContainer className="incident-enterprise-page v25-incidents-page pb-16">
      <div
        className={cn(
          "entity-page-layout incident-spatial-layout",
          selectedIncident && "entity-page-layout-with-rail",
          selectedIncident && canvasExpanded && "incident-canvas-expanded",
        )}
        data-workspace-mode={state.mode}
        data-workspace-signal={data.summary.critical > 0 ? "critical" : "normal"}
      >
        <main className="min-w-0">
          <CompetitiveWorkspaceHeader
            anatomy="incidents"
            actions={(
              <>
                <WorkspaceModeSwitcher onChange={(mode) => setField("mode", mode)} value={state.mode} />
                {selectedIncident ? (
                  <Button aria-pressed={canvasExpanded} onClick={() => setCanvasExpanded((value) => !value)} variant="outline">
                    {canvasExpanded ? <PanelRightClose /> : <PanelRightOpen />} {canvasExpanded ? "Queue focus" : "Investigation canvas"}
                  </Button>
                ) : null}
                <Button asChild variant="outline"><Link href="/alerts"><Columns3 /> Alert queue</Link></Button>
                <Button onClick={exportVisibleIncidents} variant="outline"><Download /> Export CSV</Button>
              </>
            )}
            description="Prioritize critical and SLA-risk investigations, then keep evidence, ownership and response decisions in one working context."
            eyebrow="Investigation and response"
            icon={Siren}
            meta={(
              <>
                <span>{data.metadata.truthState === "demo" ? "Provider not configured" : data.metadata.truthState}</span>
                <span>Observed {data.metadata.observedAt ? formatUtcDateTime(data.metadata.observedAt) : "unavailable"}</span>
                <span>{canManage ? "Response enabled" : "View only"}</span>
              </>
            )}
            title="Incidents"
          />
          <WorkspacePriorityStrip
            className="mt-4"
            description="Work the highest-impact investigations before using secondary queue filters."
            items={[
              { id: "critical", label: "Critical incidents", value: data.summary.critical, detail: `${data.summary.open} total open`, tone: data.summary.critical ? "critical" : "success" },
              { id: "sla", label: "SLA at risk", value: data.summary.slaAtRisk, detail: data.summaryNotes.slaAtRisk, tone: data.summary.slaAtRisk ? "critical" : "success" },
              { id: "contained", label: "Contained", value: data.summary.contained, detail: "Awaiting verification or case completion as applicable", tone: "info" },
              { id: "mttc", label: "Mean time to contain", value: data.summary.meanTimeToContain, detail: data.summaryNotes.meanTimeToContain, tone: "info" },
            ]}
          />
          {selectedIncident ? (
            <section className="incident-active-context" aria-label="Selected incident operating context">
              <div className="incident-active-identity"><IncidentCategoryIcon category={selectedIncident.category} /><span><small>Selected investigation</small><strong>{selectedIncident.id}</strong><p>{selectedIncident.title}</p></span></div>
              <dl>
                <div><dt>Stage</dt><dd>{incidentInvestigationStage(selectedIncident)}</dd></div>
                <div><dt>Evidence</dt><dd>{incidentEvidenceCompleteness(selectedIncident)}%</dd></div>
                <div><dt>Approval</dt><dd>{incidentApprovalState(selectedIncident)}</dd></div>
                <div><dt>Verification</dt><dd>{incidentVerificationState(selectedIncident)}</dd></div>
              </dl>
              <Button aria-pressed={canvasExpanded} onClick={() => setCanvasExpanded((value) => !value)} size="sm" variant={canvasExpanded ? "primary" : "outline"}>{canvasExpanded ? <PanelRightClose /> : <PanelRightOpen />}{canvasExpanded ? "Queue focused" : "Open investigation canvas"}</Button>
            </section>
          ) : null}
          <IncidentQueueTabs
            active={state.tab}
            counts={{
              open: data.summary.open,
              critical: data.summary.critical,
              assigned: Math.max(0, data.summary.open - 4),
              contained: data.summary.contained,
              all: data.incidents.length,
            }}
            onChange={(value) => {
              setField("tab", value);
              setPage(1);
            }}
          />
          <Card className="identity-directory-shell incident-directory-shell overflow-hidden">
            <CardContent className="p-0">
              <div className="identity-directory-toolbar">
                <SavedViewBar
                  className="identity-saved-views"
                  currentState={state}
                  defaultViews={recommendedIncidentViews}
                  onApply={(next) => {
                    setState(next);
                    setPage(1);
                  }}
                  onReset={resetView}
                  storageKey="insideer-eye.incidents.saved-views"
                />
                <div className="incident-directory-controls">
                  <div className="relative min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      aria-label="Search incidents"
                      className="h-9 pl-9"
                      onChange={(event) => {
                        setField("query", event.target.value);
                        setPage(1);
                      }}
                      placeholder="Search incident, entity, assignee or tactic..."
                      value={state.query}
                    />
                  </div>
                  <FilterSelect
                    label="Severity"
                    onChange={(value) => {
                      setField("severity", value as IncidentSeverity | "all");
                      setPage(1);
                    }}
                    options={["all", ...data.filterOptions.severities]}
                    value={state.severity}
                  />
                  <FilterSelect
                    label="Status"
                    onChange={(value) => {
                      setField("status", value as IncidentStatus | "all");
                      setPage(1);
                    }}
                    options={["all", ...data.filterOptions.statuses]}
                    value={state.status}
                  />
                  <FilterSelect
                    label="Category"
                    onChange={(value) => {
                      setField("category", value as IncidentCategory | "all");
                      setPage(1);
                    }}
                    options={["all", ...data.filterOptions.categories]}
                    value={state.category}
                  />
                </div>
              </div>
              <IncidentMobileCards
                activeIncidentId={selectedIncident?.id}
                incidents={pageIncidents}
                onOpen={openIncident}
                onSelect={toggleSelection}
                selectedIds={selectedIds}
                emptyState={incidentEmptyState}
              />
              <IncidentQueueTable
                activeIncidentId={selectedIncident?.id}
                incidents={pageIncidents}
                onOpen={openIncident}
                onSelect={toggleSelection}
                onToggleAll={toggleAllVisible}
                selectedIds={selectedIds}
                emptyState={incidentEmptyState}
              />
              <footer className="identity-table-footer">
                <div className="flex flex-wrap items-center gap-3">
                  <span>{selectedIds.size} of {incidents.length} selected</span>
                  {canManage && selectedIds.size ? (
                    <Button onClick={() => setAction("contain")} size="sm" variant="danger"><ShieldAlert /> Contain</Button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-2">
                    <span>Rows per page</span>
                    <select
                      aria-label="Rows per page"
                      className="identity-filter-select w-20"
                      onChange={(event) => {
                        setField("pageSize", Number(event.target.value));
                        setPage(1);
                      }}
                      value={state.pageSize}
                    >
                      {[5, 10, 20].map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                  <Button aria-label="Previous incident page" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} size="icon-sm" variant="ghost"><ChevronLeft /></Button>
                  <span className="min-w-16 text-center">{currentPage} / {totalPages}</span>
                  <Button aria-label="Next incident page" disabled={currentPage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} size="icon-sm" variant="ghost"><ChevronRight /></Button>
                </div>
              </footer>
            </CardContent>
          </Card>
        </main>
        {selectedIncident ? (
          <IncidentDetailPanel
            canManage={canManage}
            className="incident-primary-canvas hidden 2xl:flex"
            incident={selectedIncident}
            onAction={setAction}
            onClose={() => setSelectedId(null)}
            onNotice={showNotice}
          />
        ) : null}
      </div>
      {selectedIncident && !wide ? (
        <Drawer
          className="max-w-[44rem]"
          description={`${selectedIncident.id} · ${selectedIncident.department}`}
          level={state.mode === "investigate" ? "investigation" : "focus"}
          onOpenChange={setDetailsOpen}
          open={detailsOpen}
          title={selectedIncident.title}
        >
          <IncidentDetailPanel
            canManage={canManage}
            embedded
            incident={selectedIncident}
            onAction={setAction}
            onClose={() => setDetailsOpen(false)}
            onNotice={showNotice}
          />
        </Drawer>
      ) : null}
      <IncidentPreparedNotice message={notice} />
      {selectedIncident && action ? (
        <IncidentActionDialog
          action={action}
          assigneeOptions={data.filterOptions.assignees}
          incident={selectedIncident}
          onClose={() => setAction(null)}
          onComplete={(message) => {
            setAction(null);
            setSelectedIds(new Set());
            showNotice(message);
          }}
        />
      ) : null}
    </PageContainer>
  );
}
