import "server-only";

/**
 * Stable compatibility facade.
 *
 * The Agent Control Plane implementation is split by business capability under
 * `src/services/agent-control-plane/`. Existing API routes can keep importing
 * this file while new code may import focused services directly.
 */
export * from "@/services/agent-control-plane";
