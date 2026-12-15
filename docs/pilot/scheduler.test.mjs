import { test } from "node:test";
import assert from "node:assert/strict";
import { runCallQueue } from "./scheduler.js";

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test("starts up to the limit and fills slots as calls finish", async () => {
  const calls = Array.from({ length: 5 }, deferred);
  const started = [];
  const run = runCallQueue(calls, 2, 0, new AbortController(), async (call, index) => {
    started.push(index);
    await call.promise;
  });
  assert.deepEqual(started, [0, 1]);
  calls[1].resolve();
  await new Promise(setImmediate);
  assert.deepEqual(started, [0, 1, 2]);
  calls[0].resolve();
  calls[2].resolve();
  await new Promise(setImmediate);
  assert.deepEqual(started, [0, 1, 2, 3, 4]);
  calls[3].resolve();
  calls[4].resolve();
  await run;
});

test("stop interrupts cooldown and leaves queued calls untouched", async () => {
  const controller = new AbortController();
  const started = [];
  const run = runCallQueue([0, 1, 2], 1, 60000, controller, async item => {
    started.push(item);
  });
  await new Promise(setImmediate);
  controller.abort();
  await run;
  assert.deepEqual(started, [0]);
});

test("failure stops the queue but waits for other active calls", async () => {
  const controller = new AbortController();
  const active = deferred();
  const started = [];
  const run = runCallQueue([0, 1, 2], 2, 0, controller, async item => {
    started.push(item);
    if (item === 0) throw new Error("termination failed");
    await active.promise;
  });
  await new Promise(setImmediate);
  assert.equal(controller.signal.aborted, true);
  assert.deepEqual(started, [0, 1]);
  let finished = false;
  run.catch(() => { finished = true; });
  await new Promise(setImmediate);
  assert.equal(finished, false);
  active.resolve();
  await assert.rejects(run, /termination failed/);
});

test("cooldown delays reuse of a slot", async () => {
  const started = [];
  const start = Date.now();
  await runCallQueue([0, 1], 1, 30, new AbortController(), async item => {
    started.push({ item, time: Date.now() - start });
  });
  assert.deepEqual(started.map(call => call.item), [0, 1]);
  assert.ok(started[1].time >= 25);
});
