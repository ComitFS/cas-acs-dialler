import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { executeTestCall } from "./acs.js";

const cfg = {
  acsConnStr: "endpoint=https://example.com;accesskey=dGVzdA==",
  callerMode: "acs", sourcePhone: "+12025550100", countryPrefix: "+1",
  ringTimeout: 25, playHold: 0, ttsMessage: "test", ttsVoice: "voice"
};
const response = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("does not retry or continue the batch after an ambiguous create failure", async t => {
  const fetchMock = mock.fn(async () => { throw new Error("network error"); });
  t.mock.method(globalThis, "fetch", fetchMock);
  const result = await executeTestCall(cfg, "+12025550101", () => {}, new AbortController().signal);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(result.fatal, true);
  assert.match(result.detail, /outcome unknown/);
});

test("reports an unterminated call as fatal", async t => {
  const fetchMock = mock.fn(async url => {
    if (url.includes(":terminate")) return response({}, 400);
    if (url.includes("/callConnections?")) return response({ callConnectionId: "call-1" });
    throw new Error(`Unexpected request: ${url}`);
  });
  t.mock.method(globalThis, "fetch", fetchMock);
  const controller = new AbortController();
  controller.abort();
  const result = await executeTestCall(cfg, "+12025550101", () => {}, controller.signal);
  assert.equal(result.fatal, true);
  assert.match(result.detail, /Could not terminate call call-1/);
});

test("treats a 404 on termination as already ended", async t => {
  t.mock.method(globalThis, "fetch", async url => url.includes(":terminate")
    ? response({}, 404)
    : response({ callConnectionId: "call-1" }));
  const controller = new AbortController();
  controller.abort();
  const result = await executeTestCall(cfg, "+12025550101", () => {}, controller.signal);
  assert.equal(result.status, "failed");
  assert.equal(result.detail, "Stopped before answer");
  assert.equal(result.fatal, undefined);
});
