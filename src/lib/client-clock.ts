"use client";

let currentTime = Date.now();
const listeners = new Set<() => void>();
let timer: number | null = null;

function publishTime() {
  currentTime = Date.now();
  for (const listener of listeners) listener();
}

export function getClientClock(): number {
  return currentTime;
}

export function getServerClock(): number {
  return 0;
}

export function refreshClientClock(): void {
  publishTime();
}

export function subscribeToClientClock(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null && typeof window !== "undefined") {
    currentTime = Date.now();
    timer = window.setInterval(publishTime, 60_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}
