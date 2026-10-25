import assert from "node:assert/strict";
import test from "node:test";

import { scimUserMemberValues } from "../../src/services/iam/scim-core.ts";

test("IAM-B SCIM accepts only direct user membership values", () => {
  assert.deepEqual(
    scimUserMemberValues([
      { value: "user-a", type: "User", $ref: "https://idp.example/scim/v2/Users/user-a" },
      { value: "user-b" },
    ]),
    ["user-a", "user-b"],
  );
});

test("IAM-B SCIM rejects nested groups by type or reference", () => {
  assert.throws(
    () => scimUserMemberValues([{ value: "group-a", type: "Group" }]),
    /Nested SCIM groups are not an authorization source/u,
  );
  assert.throws(
    () => scimUserMemberValues([{ value: "group-a", $ref: "https://idp.example/scim/v2/Groups/group-a" }]),
    /Nested SCIM groups are not an authorization source/u,
  );
});
