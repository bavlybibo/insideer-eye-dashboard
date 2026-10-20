import { readFileSync } from "node:fs";

let passed = 0;
let failed = 0;

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function check(name, condition) {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}`);
  }
}

const workspace = read("src/features/support/support-workspace.tsx");
const paneNavigation = read("src/features/support/support-pane-navigation.tsx");
const queue = read("src/features/support/support-ticket-queue.tsx");
const conversation = read("src/features/support/support-conversation.tsx");
const context = read("src/features/support/support-ticket-context-panel.tsx");
const employee = read("src/features/users/components/employee-companion-workspace.tsx");
const employeeSupport = read("src/features/users/components/employee-support-view.tsx");
const styles = read("src/styles/design-system.css");
const review = read("qualification/a2d5/A2D5_SUPPORT_SURFACE_REVIEW.md");

check(
  "responsive pane navigation is explicit",
  paneNavigation.includes('type SupportPane = "queue" | "case" | "context"') &&
    paneNavigation.includes('aria-label="Support workspace panes"'),
);
check(
  "mobile pane controls expose state",
  paneNavigation.includes("aria-pressed={current === item.id}") &&
    styles.includes('[data-support-mobile-pane="queue"]'),
);
check(
  "queue selection is programmatic",
  queue.includes("aria-pressed={ticket.id === props.selectedId}") && queue.includes("aria-label={`${identity?.name"),
);
const selectTicketStart = workspace.indexOf("async function selectTicket");
const selectTicketPane = workspace.indexOf('setMobilePane("case")', selectTicketStart);
const selectTicketEarlyReturn = workspace.indexOf("if (id === selectedId", selectTicketStart);
check(
  "selected mobile queue row opens its case pane",
  selectTicketStart >= 0 && selectTicketPane > selectTicketStart && selectTicketPane < selectTicketEarlyReturn,
);
check(
  "case timeline combines bounded existing records",
  conversation.includes("...messages.map") &&
    conversation.includes("...notes.map") &&
    conversation.includes("...history.map"),
);
check(
  "timeline event classes are visible",
  conversation.includes("User message") &&
    conversation.includes("Operator note") &&
    conversation.includes("System event") &&
    conversation.includes("Action"),
);
check(
  "context distinguishes Agent and endpoint pivots",
  context.includes("Agent detail") &&
    context.includes("Endpoint control") &&
    context.includes("Case resolution record"),
);
check(
  "resolution language does not overclaim verification",
  context.includes("Case state only; endpoint verification remains") && context.includes("separate."),
);
check(
  "employee support remains a separate presentation",
  employeeSupport.includes('id="employee-support-cases"') && employeeSupport.includes("employee-support-back"),
);
check(
  "support responsive rules do not compress three columns",
  styles.includes("support-pane-navigation") && styles.includes("support-case-timeline"),
);
check(
  "inventory has no unexplained placeholders",
  review.includes("PLACEHOLDER controls: none.") && review.includes("SUPPORT_FUNCTIONAL_AUTHORITY_CHANGE = NONE"),
);
check(
  "employee browser mutation remains explicitly unavailable",
  review.includes("No employee-browser mutation contract"),
);
check(
  "functional authority is unchanged",
  !workspace.includes("/api/agent/v1/support") && !employee.includes("fetch(") && !employeeSupport.includes("fetch("),
);

console.log(`\nA2D5 P1.25 support experience audit: ${passed}/${passed + failed} passed`);
if (failed) process.exitCode = 1;
