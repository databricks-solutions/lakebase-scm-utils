// The client's per-test table snapshot is skipped when the run turns the recording off
// (CONSORT_TEST_CAPTURE=off: a deploy or CI re-check nobody replays); each snapshot is a round trip
// through the backend to the database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { captureTablesFromRoute } from "../../templates/project/common/consort-capture";

afterEach(() => {
  delete process.env.CONSORT_TEST_CAPTURE;
  vi.unstubAllGlobals();
});

describe("captureTablesFromRoute and CONSORT_TEST_CAPTURE", () => {
  it("off: no request is made", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    process.env.CONSORT_TEST_CAPTURE = "off";
    await captureTablesFromRoute("http://127.0.0.1:9", "T1", "/x/tests/a.test.ts");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("on: the snapshot is requested", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    await captureTablesFromRoute("http://127.0.0.1:9", "T1", "/x/tests/a.test.ts");
    expect(fetchSpy).toHaveBeenCalled();
  });
});
