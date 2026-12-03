# Dependency security remediation — revision for independent re-review (3 December 2026)

**Status: revision r1 received one required fix in independent review. Revision r2 addresses it and is awaiting independent re-review.** This remains a local candidate only. PR #2 was not changed, no branch was published, and no merge decision is implied.

## Baseline and audit findings

Built from the read-only observed local/remote baseline `main` commit `af22b1b68537021df6f3308a8b7e4ed1aef30f15`. The prior candidate `d8f9c45d996ca8f92974d0e913361930814bdf6e` and its evidence remain preserved. The replacement candidate branch is `codex/dependency-security-remediation-20261203-r1`; its parent remains the recorded baseline.

The earlier registry snapshot found 15 affected package entries overall and 8 in the production graph (10 moderate, 2 high, 3 critical overall; 4 moderate, 2 high, 2 critical production). The fresh 3 December registry audit for this revision reports zero findings in both graphs. Registry results can change over time; the former counts describe the earlier snapshot, not this final query. Raw final reports are preserved in `.local/dependency-security-remediation-20261203-r1/raw-audit-final-{full,production}.stdout.txt`.

The final lockfile package-entry delta from the baseline is **76 modified, 3 added, 13 removed** (net 10 fewer entries). The prior shorthand “87 changed” referred to the sum of those counts, not 87 additions. The unchanged `scripts/security-audit.mjs` continues to require a clean full audit and no high/critical production findings.

## Dependency and compatibility changes

- `next` and `eslint-config-next`: `16.3.8` → `16.4.5` together; `@sentry/nextjs` `10.69.0` → `10.78.0`; `zod` `4.1.12` → `4.6.6`; the `fast-uri` override now selects patched `3.1.9`. The lock also updates patched `cross-spawn`, `source-map-js`, Terser, minimatch, and the `typescript-eslint` family.
- The updated React Hooks lint rules exposed existing synchronous effect/ref patterns. Minimal source corrections keep initial loading state, async request completion, cancellation/stale-response guards, retry paths, and business/location scope. Clock reads now use a server-stable `useSyncExternalStore` snapshot with a client subscription and explicit refresh; the review inbox mirrors committed state into refs in `useLayoutEffect`; data-fetch helpers return data and effects apply results only in their asynchronous completion handlers. Demo and route-query UI state is derived rather than mirrored through effect-only setters. No rules were disabled, suppressions added, or vulnerable tooling versions pinned to hide findings.
- The four remaining lint warnings are the same baseline `@next/next/no-location-assign-relative-destination` warnings: Review Booster Settings, Review Replies Connect, Review Replies Reviews, and Review Replies Settings. Each assigns `window.location.href` to `/api/google/oauth/start` so the endpoint can perform a full-document OAuth redirect. The full-navigation behavior is intentional for this route and none was introduced by this revision. Lint now exits 0 with these four warnings and no errors or new warnings.

### TypeScript project discovery and the local glob adapter

`@typescript-eslint/typescript-estree@8.74.0` now imports `tinyglobby` and invokes `isDynamicPattern` / `globSync` from its own `resolveProjectList` implementation. It no longer imports the local `fast-glob` adapter. The previous test incorrectly coupled TypeScript-ESLint project discovery to that adapter. The adapter coverage remains for the Next.js consumer, which still imports it. TypeScript discovery is tested through the actual `resolveProjectList` API with configured patterns, nested `node_modules` and positive exclusions, configured-pattern ordering, and canonical-path deduplication. No material regression was found for these supported project-discovery cases. The former negated-ignore check exercised the adapter directly and was not a TypeScript-ESLint contract; configured project-folder ignores are instead tested at the current resolver boundary.

### Sentry glob compatibility

Sentry 10.78.0 and `@sentry/bundler-plugins` 10.78.0 declare `glob: ^13.0.6`, which excludes patched `14.0.6`. The final lock has exactly one Sentry package-level glob consumer, `@sentry/bundler-plugins`; `@sentry/bundler-plugin-core` is absent from both the resolved lock and installed tree, so its earlier override was unnecessary and has been removed. The remaining override is scoped only to `@sentry/bundler-plugins` and selects `glob` `14.0.6`.

An upstream Sentry 11.23.0 probe was rejected: although it declares `glob ^14.0.6`, it is not compatible with this repository's current `next.config.ts` API (`next typegen` failed because `withSentryConfig` was not exported as a function). Sentry 10.78.0 requires Node `>=18`; `glob` 14.0.6 supports Node `18`, `20`, or `>=22`, including the CI Node 22 line. The installed Sentry glob helper calls `glob(patterns, { absolute: true, nodir: true, ...options })`. Three local fixtures exercise its actual source-map inclusion/ignore path, Rollup `root` output-directory path, and artifact-cleanup path. They do not invoke Sentry upload/provider code. The source-map helper checks ignored and included files; the root fixture checks files under the configured output directory. The old plugin-core consumer no longer exists in this revision, so no artificial fixture was added for it.

## Verification environment and results

Checks ran in Ubuntu 24.04 on its native ext4 filesystem. The extracted candidate source, clean `node_modules`, `HOME`, npm cache, and temporary directory all reside under `/home/joser/.local/share/ornigami-deps-r1/`; `HOME` and temp mode are `0700`. Node is `v22.23.5`, npm `10.9.9`, and the disposable PostgreSQL binaries are `17.12`, extracted task-locally without installing a host package or connecting to an application database. The `initdb` wrapper passes `--version`/`--help` through and supplies the extracted PostgreSQL share directory only for cluster initialization. A clean `npm ci` was performed in this Linux snapshot; no Windows-installed dependencies were reused.

| Check | Result |
| --- | --- |
| Full `npm audit --json` | Passed; 0 findings (`raw-audit-final-full.stdout.txt`) |
| Production `npm audit --json --omit=dev` | Passed; 0 findings (`raw-audit-final-production.stdout.txt`) |
| `npm run security:audit` | Passed; policy source unchanged |
| `npm run lint` | Passed; 0 errors, 4 explained baseline OAuth navigation warnings |
| `npm run typegen` | Passed |
| `npm exec -- tsc --noEmit` | Passed |
| `npm run test:security` | Passed |
| Focused glob, client-clock, Sentry glob, Booster UI, team UI, and review-inbox regression suites | Passed |
| `npm test` | Passed: 553 tests, 553 passed, 0 failed, 0 skipped with PostgreSQL 17.12 available |
| `npm run build` | Passed with isolated dummy CI values and no Sentry auth token |
| `npm run test:build` | Passed; local loopback smoke only, with dummy credentials |

The first full run exposed test-harness omissions for the new clock subscription and layout-effect ref synchronization; those harnesses were updated and the affected suites then passed. A later one-test skip exposed the extracted `initdb` wrapper's `--version` handling; that wrapper was corrected, the booking PostgreSQL test passed directly, and the complete suite passed with no skips. These earlier results remain in the evidence directory.

The five touched UI modules/components keep their existing JSX structure, styles, and breakpoints; changes are state timing and data synchronization only. Focused UI harnesses cover loading/retry, pagination, stale-location responses, and team controls. No visual redesign was made, so the design-review workflow is not applicable.

## Restrictions and artifacts

The canonical dirty checkout, active branch/HEAD, shared index, PR #2, and previous candidate remain preserved. No `.env` files were included in the snapshot. No secrets were inspected; no real credentials, Sentry uploads, provider or endpoint calls, account changes, Stripe operations, paid calls, outreach, deployment, dispatch, merge, or runtime-agent activation occurred. The Sentry 11 probe performed only a local type-generation check and was reverted in the candidate snapshot.

The portable patch artifact is at the absolute path `C:\Users\joser\Desktop\Projects\Ornigami\.local\dependency-security-remediation-20261203-r1\dependency-security-remediation.patch`; the independent evidence manifest records its final SHA-256 and the exact candidate commit/tree identities. This candidate is ready for independent review only; remote integration and any owner merge decision remain pending.


## Revision r2 — business-scoped connection loading correction

The independent review of `9d5b35315a014a6c5f2cd63791db22ec5b7ec95c` found that a businessId change started a new connection request without making the prior result cease to represent the current view. The page now stores a scope-keyed connection result (`businessId`, status, data, and error) and derives current data/loading/error only when the stored scope matches the current `businessId`. On a scope change the prior result is immediately inapplicable, so the connection card shows loading and withholds its connection badge, location rows, and management controls. Request IDs plus effect cancellation prevent a late prior-scope response from replacing the current result. Explicit refresh/retry marks the current scope pending and clears its result; scoped failures remain retryable. Settings-loading and demo rendering remain respected. No timer, lint suppression, or page redesign was added.

Added `tests/review-replies-settings-connection-scope.test.mts`. Its deferred-response component harness executes the actual settings component and verifies: the already-loaded unscoped result disappears immediately on scope change; loading and stale-control absence while the business request is held; current result after settling; late unscoped response after the scoped response cannot overwrite it; scoped failure/retry; and demo rendering with no connection request. `tests/a00-wave2-ui.test.mts` now gives its existing React hook harness a stable `useRef` implementation required by the component. The first full-suite attempt preserved at `full-tests.stdout.txt` had 553 passing and 4 failing tests because that prior harness did not mock `useRef`; after updating the harness, both focused suites passed and the final full run passed all 557 tests with no skips.

Desktop and phone checks rendered the real settings page through a temporary local route with synthetic deferred settings/connection responses. The temporary route and test-only business-scope event hook were removed after capture. Screenshots are retained under `.local/dependency-security-remediation-20261203-r2/ui-evidence/`: `settings-desktop-pending.jpg`, `settings-desktop-settled.jpg`, `settings-phone-pending.jpg`, and `settings-phone-settled.jpg`. Pending captures show `Loading connection…` and no previous-scope connection controls or location. Settled captures show only the synthetic current-scope location and controls.

No dependency input changed. At revision r1, `package.json`, `package-lock.json`, and `scripts/security-audit.mjs` retain these exact Git blob IDs in this revision: `e0e985888b10e1df8f641641325f2d26bd011c41`, `560575a064eb00a51a32ada45a90d52070d1f8db`, and `f8ac2a6d1236181053e11dfce46796efa92eed7b`. The earlier raw full and production audit reports remain applicable and unchanged; they are preserved in the r1 evidence directory. The sole scoped Sentry glob override and the glob/clock/security coverage were not changed.

The corrected checks ran with Node `v22.23.5`, npm `10.9.9`, and task-local PostgreSQL `17.12` binaries in the established native Linux environment. Candidate source, hard-linked Linux `node_modules`, `HOME`, `.next`, and temp files stayed on native ext4; no Windows-installed dependencies or application database were used.

| Check | Revision r2 result | Evidence |
| --- | --- | --- |
| Focused settings-scope regressions | Passed: 4 tests | `.local/dependency-security-remediation-20261203-r2/settings-focused.stdout.txt` |
| Existing Google settings UI plus scope regressions | Passed: 10 tests | `.local/dependency-security-remediation-20261203-r2/settings-and-a00-regressions.stdout.txt` |
| Lint | Passed: 0 errors; the same 4 baseline OAuth full-navigation warnings described above | `.local/dependency-security-remediation-20261203-r2/lint-final.stdout.txt` |
| Next type generation | Passed | `.local/dependency-security-remediation-20261203-r2/typegen-clean.stdout.txt` |
| TypeScript | Passed | `.local/dependency-security-remediation-20261203-r2/typescript-final.stdout.txt` |
| Full test suite | Passed: 557 tests, 557 passed, 0 failed, 0 skipped; disposable PostgreSQL 17.12 available | `.local/dependency-security-remediation-20261203-r2/full-tests-final.stdout.txt` |
| Production build | Passed with synthetic local CI values and no Sentry auth token | `.local/dependency-security-remediation-20261203-r2/build.stdout.txt` |
| Local build smoke | Passed; isolated loopback anonymous-boundary checks only | `.local/dependency-security-remediation-20261203-r2/build-smoke.stdout.txt` |

The temporary-route TypeScript attempt failed because `.next/dev/types` still referenced the removed local test route; that generated directory was cleared, then type generation and TypeScript passed cleanly. The initial full-suite failure described above is preserved separately; the final run is the 557/557 result. No build, audit, dependency, provider, or workflow configuration changed after the passing production build/smoke run.

The canonical dirty checkout, PR #2, r1 candidate, and earlier evidence remain preserved. This revision is a local review candidate only; it has not been pushed or published. Independent review is still required, and remote integration remains pending. The revision-specific cumulative patch will be preserved at `C:\Users\joser\Desktop\Projects\Ornigami\.local\dependency-security-remediation-20261203-r2\dependency-security-remediation.patch`; the incremental patch from r1 will be beside it as `previous-candidate-to-r2.patch`.
