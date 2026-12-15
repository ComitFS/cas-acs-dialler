export async function runCallQueue(items, concurrency, cooldownMs, controller, runCall) {
  let next = 0;
  let failure;

  async function worker() {
    try {
      while (!controller.signal.aborted && next < items.length) {
        const index = next++;
        await runCall(items[index], index);
        if (!controller.signal.aborted && next < items.length && cooldownMs > 0) {
          await new Promise(resolve => {
            const finish = () => {
              clearTimeout(timer);
              controller.signal.removeEventListener("abort", finish);
              resolve();
            };
            const timer = setTimeout(finish, cooldownMs);
            controller.signal.addEventListener("abort", finish, { once: true });
          });
        }
      }
    } catch (err) {
      failure ??= err;
      controller.abort();
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  if (failure) throw failure;
}
