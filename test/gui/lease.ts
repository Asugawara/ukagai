import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Start the waiting hook for a decision and return once the server has it (its lease is then 60 s+ ahead, not the 10 s a new decision gets).
 * The browser calls below are synchronous and stop this process's event loop; under load a wait fired and forgotten is sent only after
 * they return, the 10 s lease runs out first, and the decision turns into "Hook disconnected" while the test reads the page.
 */
export async function holdLease(api: (path: string) => Promise<any>, id: string): Promise<void> {
  void api(`/api/decisions/${id}/wait?timeout_ms=60000`).catch(() => {});
  const end = Date.now() + 15000;
  for (;;) {
    const d = await api(`/api/decisions/${id}`);
    if (Date.parse(d.lease_until ?? "") > Date.now() + 30000) return;
    assert.ok(Date.now() < end, `the waiting hook did not reach the server: ${JSON.stringify(d.status)}`);
    await sleep(50);
  }
}
