export function scimUserMemberValue(member: object) {
  const candidate = member as { value?: unknown; type?: unknown; $ref?: unknown };
  const type = String(candidate.type ?? "").toLowerCase();
  const reference = String(candidate.$ref ?? "").toLowerCase();
  if (type === "group" || reference.includes("/groups/")) {
    throw new Error("Nested SCIM groups are not an authorization source.");
  }
  return candidate.value === undefined ? "" : String(candidate.value);
}

export function scimUserMemberValues(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((member) => {
      if (!member || typeof member !== "object") return "";
      return scimUserMemberValue(member);
    })
    .filter(Boolean);
}
