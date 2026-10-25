// Source-only candidates are reviewed with the source tree but are not part of
// deployment/readiness authority until a separately approved promotion.
export function selectDeployableMigrations(files, authority) {
  const ordered = [...files].sort(), staged = authority.sourceOnlyMigrations ?? [];
  if (!Array.isArray(staged) || new Set(staged).size !== staged.length
    || staged.some((file) => typeof file !== "string" || !/^\d{3}_[a-z0-9_]+\.sql$/u.test(file) || file <= authority.latestMigration || !ordered.includes(file))) throw new Error("Invalid staged migration authority");
  const selected = ordered.filter((file) => !staged.includes(file));
  if (new Set(ordered).size !== ordered.length || selected.length !== authority.migrationCount || selected.at(-1) !== authority.latestMigration) throw new Error("Migration authority mismatch");
  return selected;
}
