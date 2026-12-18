import { describe, it, expect } from "vitest";
import { substrateRefPublished } from "../../scripts/lakebase/create-project.js";

// A scaffold run from a local dev checkout stamps its package.json version (the NEXT, unreleased
// version) into .lakebase/scm-utils-ref. CI installs the substrate from that ref, so an unpublished
// tag fails every PR's CI at its first substrate step. The scaffold warns when the tag is absent.
describe("substrateRefPublished", () => {
  const ls = (tags: string[]) => (_url: string, pattern: string) =>
    tags.filter((t) => `refs/tags/${t}` === pattern).map((t) => `abc123\trefs/tags/${t}`).join("\n");

  it("true when the version tag is on the remote", () => {
    expect(substrateRefPublished("v0.3.20", ls(["v0.3.19", "v0.3.20"]))).toBe(true);
  });
  it("false when the version tag is NOT on the remote (an unreleased dev version)", () => {
    expect(substrateRefPublished("v0.3.21", ls(["v0.3.19", "v0.3.20"]))).toBe(false);
  });
  it("undefined for a branch or SHA ref (never a tag), so no false warning", () => {
    expect(substrateRefPublished("main", ls([]))).toBeUndefined();
    expect(substrateRefPublished("1a2b3c4", ls([]))).toBeUndefined();
  });
  it("undefined when the remote cannot be reached (best-effort; never blocks a scaffold)", () => {
    expect(substrateRefPublished("v0.3.21", () => { throw new Error("offline"); })).toBeUndefined();
  });
});
