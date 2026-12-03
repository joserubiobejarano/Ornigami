import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

type Element = { type: unknown; props: Record<string, unknown> };
type Deferred<T> = { promise: Promise<T>; resolve(value: T): void };
type Settings = { isDemo: boolean; businessId?: string; settingsLoading: boolean };
function jsx(type: unknown, props: Record<string, unknown>) { return { type, props }; }
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}
function textContent(value: unknown): string {
  if (Array.isArray(value)) return value.map(textContent).join("");
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object" && "props" in value) return textContent((value as Element).props.children);
  return "";
}
function findElement(tree: unknown, predicate: (node: Element) => boolean): Element | undefined {
  if (Array.isArray(tree)) {
    for (const child of tree) { const found = findElement(child, predicate); if (found) return found; }
    return undefined;
  }
  if (!tree || typeof tree !== "object" || !("props" in tree)) return undefined;
  const node = tree as Element;
  if (predicate(node)) return node;
  return findElement(node.props.children, predicate);
}
function settingsHarness(settings: Settings) {
  type Slot = { value?: unknown; deps?: unknown[]; cleanup?: () => void };
  const slots: Slot[] = [];
  const pendingEffects = new Map<number, () => void | (() => void)>();
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; response: Deferred<Response> }> = [];
  let cursor = 0;
  const sameDeps = (a: unknown[] | undefined, b: unknown[]) => a !== undefined && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const React = {
    useState<T>(initial: T | (() => T)): [T, (value: T | ((current: T) => T)) => void] {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { value: typeof initial === "function" ? (initial as () => T)() : initial };
      return [slots[index]!.value as T, (value) => {
        const current = slots[index]!.value as T;
        slots[index]!.value = typeof value === "function" ? (value as (previous: T) => T)(current) : value;
      }];
    },
    useRef<T>(initial: T): { current: T } {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { value: { current: initial } };
      return slots[index]!.value as { current: T };
    },
    useCallback<T>(callback: T, deps: unknown[]): T {
      const index = cursor++;
      if (!(index in slots) || !sameDeps(slots[index]!.deps, deps)) slots[index] = { value: callback, deps };
      return slots[index]!.value as T;
    },
    useEffect(effect: () => void | (() => void), deps: unknown[]) {
      const index = cursor++;
      if (!(index in slots) || !sameDeps(slots[index]!.deps, deps)) {
        slots[index] = { ...slots[index], deps };
        pendingEffects.set(index, effect);
      }
    },
  };
  const component = (name: string) => name;
  const mocks: Record<string, unknown> = {
    react: React,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "next/link": component("Link"),
    "next/navigation": { useSearchParams: () => new URLSearchParams() },
    "next-auth/react": { useSession: () => ({ data: { user: { email: "owner@example.invalid" } } }) },
    "@/components/dashboard": Object.fromEntries(["DashboardCallout", "DashboardPage", "DashboardPageHeader", "FormField", "StatusBadge"].map((n) => [n, component(n)])),
    "@/components/SignOutButton": { default: component("SignOutButton") },
    "@/components/dashboard/team-members-card": { TeamMembersCard: component("TeamMembersCard") },
    "@/components/ui/button": { Button: component("Button") },
    "@/components/ui/card": Object.fromEntries(["Card", "CardContent", "CardDescription", "CardHeader", "CardTitle"].map((n) => [n, component(n)])),
    "@/components/ui/badge": { Badge: component("Badge") },
    "@/components/ui/input": { Input: component("Input") },
    "@/components/ui/switch": { Switch: component("Switch") },
    "@/components/ui/skeleton": { Skeleton: component("Skeleton") },
    "@/lib/form-controls": { nativeSelectClassName: "select" },
    "@/modules/review-replies/hooks/use-review-reply-settings": {
      TONE_OPTIONS: ["Warm and friendly", "Professional", "Casual", "Luxury"],
      useReviewReplySettings: () => ({ ...settings, readOnly: false, canManageAutoReply: true,
        businessName: "Example business", setBusinessName() {}, tone: "Warm and friendly", setTone() {},
        ownerName: "", setOwnerName() {}, contactPreference: "", setContactPreference() {}, settingsError: null,
        saveState: "idle", autoReplyAllReviews: false, autoReplySaving: false,
        saveReplySettings: async () => {}, persistAutoReply: async () => {} }),
    },
  };
  const filename = resolve("src/modules/review-replies/pages/settings-page.tsx");
  const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }, fileName: filename,
  }).outputText;
  const loaded: { exports: Record<string, unknown> } = { exports: {} };
  const nativeRequire = createRequire(filename);
  const localRequire = (id: string) => Object.hasOwn(mocks, id) ? mocks[id] : nativeRequire(id);
  const execute = vm.runInThisContext(`(function(exports, require, module) { ${compiled}\n})`, { filename }) as
    (exports: object, require: typeof localRequire, module: typeof loaded) => void;
  execute(loaded.exports, localRequire, loaded);
  const Page = loaded.exports.default as () => unknown;
  globalThis.fetch = async (input) => {
    const response = deferred<Response>();
    requests.push({ url: String(input), response });
    return response.promise;
  };
  return {
    requests,
    render() { cursor = 0; const suspense = Page() as Element; const child = suspense.props.children as Element; return (child.type as () => unknown)(); },
    flushEffects() {
      for (const [index, effect] of pendingEffects) {
        slots[index]!.cleanup?.();
        const cleanup = effect();
        slots[index]!.cleanup = typeof cleanup === "function" ? cleanup : undefined;
      }
      pendingEffects.clear();
    },
    restoreFetch() { globalThis.fetch = originalFetch; },
  };
}
function connection(location: string) {
  return Response.json({ connected: true, canManage: true, locations: [{ id: location, locationName: location,
    title: location, primaryCategory: "Salon", isSuspended: false, selected: true }] });
}
async function settle() { await new Promise((resolve) => setTimeout(resolve, 0)); }
function assertLoadingWithoutOldControls(tree: unknown, oldLocation: string) {
  const text = textContent(tree);
  assert.match(text, /Loading connection…/);
  assert.doesNotMatch(text, /Disconnect Google|Sync locations|Use this location/);
  assert.doesNotMatch(text, new RegExp(oldLocation));
}

test("scope change hides an already-loaded unscoped connection until scoped data settles", async () => {
  const settings: Settings = { isDemo: false, settingsLoading: false };
  const h = settingsHarness(settings);
  try {
    h.render(); h.flushEffects();
    assert.equal(h.requests[0]?.url, "/api/google/connection");
    h.requests[0]!.response.resolve(connection("legacy-location")); await settle();
    assert.match(textContent(h.render()), /legacy-location/);
    settings.businessId = "business-current"; settings.settingsLoading = false;
    assertLoadingWithoutOldControls(h.render(), "legacy-location");
    h.flushEffects();
    assert.equal(h.requests[1]?.url, "/api/google/connection?businessId=business-current");
    assertLoadingWithoutOldControls(h.render(), "legacy-location");
    h.requests[1]!.response.resolve(connection("current-location")); await settle();
    const settled = h.render();
    assert.match(textContent(settled), /current-location/);
    assert.doesNotMatch(textContent(settled), /legacy-location/);
    assert.ok(findElement(settled, (n) => n.type === "Button" && textContent(n.props.children) === "Disconnect Google"));
  } finally { h.restoreFetch(); }
});

test("late unscoped response cannot replace current business-scoped data", async () => {
  const settings: Settings = { isDemo: false, settingsLoading: false };
  const h = settingsHarness(settings);
  try {
    h.render(); h.flushEffects();
    settings.businessId = "business-current"; settings.settingsLoading = false;
    h.render(); h.flushEffects();
    h.requests[1]!.response.resolve(connection("current-location")); await settle();
    assert.match(textContent(h.render()), /current-location/);
    h.requests[0]!.response.resolve(connection("stale-location")); await settle();
    const settled = h.render();
    assert.match(textContent(settled), /current-location/);
    assert.doesNotMatch(textContent(settled), /stale-location/);
  } finally { h.restoreFetch(); }
});

test("scoped failure and retry stay within the current business", async () => {
  const settings: Settings = { isDemo: false, settingsLoading: false };
  const h = settingsHarness(settings);
  try {
    h.render(); h.flushEffects();
    h.requests[0]!.response.resolve(connection("legacy-location")); await settle();
    settings.businessId = "business-current"; settings.settingsLoading = false;
    h.render(); h.flushEffects();
    h.requests[1]!.response.resolve(Response.json({ error: "temporary" }, { status: 503 })); await settle();
    const failed = h.render();
    assert.match(textContent(failed), /couldn't load your Google connection/i);
    assert.doesNotMatch(textContent(failed), /legacy-location|Disconnect Google|Sync locations/);
    const retry = findElement(failed, (n) => n.type === "Button" && textContent(n.props.children) === "Retry");
    assert.ok(retry);
    (retry.props.onClick as () => void)();
    assertLoadingWithoutOldControls(h.render(), "legacy-location");
    h.requests[2]!.response.resolve(connection("current-location")); await settle();
    const retried = h.render();
    assert.match(textContent(retried), /current-location/);
    assert.doesNotMatch(textContent(retried), /legacy-location/);
  } finally { h.restoreFetch(); }
});

test("demo settings do not request or expose a Google connection", () => {
  const h = settingsHarness({ isDemo: true, settingsLoading: false });
  try {
    const tree = h.render(); h.flushEffects();
    assert.match(textContent(tree), /Google connection is not available in demo mode/);
    assert.equal(h.requests.length, 0);
    assert.doesNotMatch(textContent(tree), /Loading connection…|Disconnect Google|Sync locations/);
  } finally { h.restoreFetch(); }
});
