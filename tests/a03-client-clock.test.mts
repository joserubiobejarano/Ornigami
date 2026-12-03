import assert from "node:assert/strict";
import test from "node:test";

import { getClientClock, getServerClock, refreshClientClock, subscribeToClientClock } from "../src/lib/client-clock.ts";

test("client clock keeps the server snapshot stable and refreshes subscribers without effect state", () => {
  const originalNow = Date.now;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  let now = 1_000;
  let interval: (() => void) | null = null;
  let clearCount = 0;
  Date.now = () => now;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setInterval(callback: () => void) { interval = callback; return 1; },
      clearInterval() { clearCount += 1; interval = null; },
    },
  });
  try {
    assert.equal(getServerClock(), 0);
    refreshClientClock();
    assert.equal(getClientClock(), 1_000);

    let notifications = 0;
    now = 5_000;
    const unsubscribe = subscribeToClientClock(() => { notifications += 1; });
    assert.equal(getClientClock(), 5_000, "subscription samples the clock after hydration");
    now = 61_000;
    assert.ok(interval);
    (interval as unknown as () => void)();
    assert.equal(getClientClock(), 61_000);
    assert.equal(notifications, 1);
    unsubscribe();
    assert.equal(clearCount, 1);
    assert.equal(interval, null);
  } finally {
    Date.now = originalNow;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
