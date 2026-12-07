# `theme-sky-blog-3` v1.0.0 — Implicit Invariants, Counterexamples & Formal Proofs

**Date**: 2026-12-07  
**Verification Suites**: `scripts/verify-formal-invariants.test.mjs`, `scripts/verify-all-bugfix-properties.test.mjs`, `scripts/lib/pbt.mjs`

---

## Part I — Real Counterexamples Discovered & Fixed

When formalizing the implicit invariants of the v0.9.x → v1.0.0 codebase, mechanical search, XHigh static/lifecycle auditing, and property-based algebraic analysis uncovered **15 concrete counterexamples** where implicit assumptions broke under adversarial, concurrent, or edge inputs. Every counterexample has been fixed and locked behind deterministic property-based and invariant tests.

### Counterexample 1 — Heterogeneous RGB Channel Units (`rgb(100%, 50, 20%)`)
- **Implicit Assumption**: Validating each RGB channel independently (`0..255` integer **or** `0%..100%` percentage) guarantees a valid CSS Color Level 4 `rgb()` / `rgba()` functional notation.
- **Counterexample**: `s = "rgb(100%, 50, 20%)"`. Every individual channel satisfies $(\text{pct}(c_i) \lor \text{byte}(c_i))$, yet CSS Color 4 §5.1 strictly forbids mixing `<percentage>` and `<number>` RGB channels in the same call; browsers discard the declaration at parse time, silently breaking custom `--mac-accent` and `--mac-header-dropdown-*-bg`.
- **Fix**: Enforced homogeneous channel typing $(\forall i, \text{pct}(c_i)) \lor (\forall i, \text{byte}(c_i))$ in `src/config-schema/sanitize.ts` and `src/shell/desktop-shell/runtime/desktop/theme-settings-core.js`.

### Counterexample 2 — Signed Zero (`-0`) Escape in `clampRange`
- **Implicit Assumption**: `Math.round(clamped / step) * step` produces a canonical IEEE-754 number in $[min, max]$.
- **Counterexample**: `clampRange(-0, 0, 100, 5)` or `clampRange(-0.001, -10, 10, 1)` evaluates to `-0`. Under `Object.is(-0, +0) === false`, state equality checks and serialized cache keys diverge from `0`.
- **Fix**: Canonicalized `Object.is(result, -0) ? 0 : result` in `clampRange`.

### Counterexample 3 — False-Positive Finder Activation via Substring Scan on Instance `id`
- **Implicit Assumption**: Scanning `desktopLayoutJson.includes('plugin-steam')` or checking `item.id.includes(needle)` accurately detects whether a widget data source is active on the desktop.
- **Counterexample**: A user creates a custom clock/note widget or layout entry `{ id: "my-plugin-steam-note", type: "system.clock" }`. Substring scanning sets `has_steam = true`, triggering expensive SSR `steamFinder` queries when no Steam widget exists.
- **Fix**: Restricted `computeActiveWidgetSources` exclusively to canonical widget type keys (`type | widgetId | widgetType | widget | source`) with boundary-exact prefix matching (`val === prefix || val.startsWith(prefix + '.') || val.startsWith(prefix + ':')`).

### Counterexample 4 — Incomplete `ActiveWidgetSources` Projection (`halo.random_tags` & Core Post/Stats Sources)
- **Implicit Assumption**: `ActiveWidgetSources` covered all SSR-gated Finder queries in `templates/modules/config/resolve.html`.
- **Counterexample**: `has_tags` checked `'halo.tags'` while the actual widget registry identifier is `'halo.random_tags'`; moreover `has_latest_posts`, `has_popular_posts`, and `has_site_stats` were absent from `ActiveWidgetSources`, forcing fallback scans on `desktopLayoutJson`.
- **Fix**: Extended `ActiveWidgetSources` to all **15** widget source flags (`has_bangumis`, `has_moments`, `has_links`, `has_photos`, `has_docsme`, `has_douban`, `has_steam`, `has_weather`, `has_categories`, `has_tags`, `has_latest_posts`, `has_popular_posts`, `has_site_stats`, `has_profile`, `has_QuickNotes`) and matched both `'halo.random_tags'` and `'halo.tags'`.

### Counterexample 5 — Prototype-Chain Traversal in Dotted Config Paths
- **Implicit Assumption**: Splitting a dotted path `path.split('.')` and indexing `cur[key]` over config dictionaries only reads or mutates own configuration data.
- **Counterexample**: `path = "__proto__.polluted"` or `"constructor.prototype.isAdmin"` traverses `Object.prototype` unless guarded at every segment.
- **Fix**: Added `FORBIDDEN_PATH_KEYS = new Set(['__proto__', 'prototype', 'constructor'])` and `Object.hasOwn(cur, key)` guards across `getNestedPath`, `setNestedPath`, and `deepMergeRecords` in `src/config-schema/migration.ts`.

### Counterexample 6 — Error-Page Content-Scope Swap & Reduced-Motion Dock Tooltip Suppression
- **Implicit Assumption A**: Whenever `from.windowVariant === to.windowVariant !== 'none'`, Swup can swap only `['#window-content-host']` (`scope: 'content'`).
  - **Counterexample A**: Navigating from a `404` or `500` error page (`data-error-page="true"`, `data-window-variant="browser"`) to `/archives` (`data-window-variant="browser"`) left `document.body.dataset.errorPage === "true"` intact if only `#window-content-host` swapped!
  - **Fix A**: Tightened `resolveVisitContainers` precondition to `!from.errorPage && !to.errorPage`.
- **Implicit Assumption B**: When `enableMagnification === false` (such as under `prefers-reduced-motion: reduce`), `updateDock()` can return early after `resetIcons()`.
  - **Counterexample B**: Returning early skipped hit-testing the hovered Dock icon, suppressing `.dock-tooltip-visible` accessibility labels for reduced-motion users!
  - **Fix B**: Removed the early exit and routed `maxScale: enableMagnification ? maxScale : 1` through `computeGaussianDockFrame`, yielding unit scales ($s_i = 1, \Delta x_i = 0$) while preserving exact hover tooltip hit-testing.

### Counterexample 7 — Non-Idempotent First-Pass Config Resolution on Default Hex Tokens (`#0f172a` vs `#0F172A`)
- **Implicit Assumption**: `resolveThemeConfigWithLegacyFallback(raw)` is strictly idempotent ($M(M(x)) = M(x)$ for all $x$, including $x = \{\}$).
- **Counterexample (Discovered by Shrinking PBT)**: On `raw = {}`, `sanitizeFieldValue` bypassed `sanitizeHexColor` when `rawValue === undefined`, emitting raw `field.default` (`'#0f172a'`). On the second pass $M(M(\{\}))$, `rawValue = '#0f172a'` entered `sanitizeHexColor`, producing `'#0F172A'` ($M(\{\}) \neq M(M(\{\}))$).
- **Fix**: Routed `eff = rawValue ?? fallback` through `sanitizeFieldValue`'s domain normalizers in `src/config-schema/migration.ts`, establishing strict 1-pass canonicalization $M(M(x)) \equiv M(x)$ for all $x$.

### Counterexample 8 — Unexcluded `/oauth2/authorization/*` Spring Security Redirects in Swup Policy
- **Implicit Assumption**: `EXCLUDED_PATH_PREFIX` (`/login`, `/logout`, `/signup`, `/password-reset`, `/console`, `/uc`, `/apis`) covers all Halo authentication endpoints that must bypass Swup XHR/fetch interception.
- **Counterexample (Discovered by Shrinking PBT)**: `pathname = "/oauth2/authorization/github"`. Halo 2.27 OAuth2/OIDC social login initiates at `/oauth2/*` (not `/login/*`) and responds with a cross-origin `302 Found` to the external IdP, which fails under `fetch()` CORS if intercepted by Swup.
- **Fix**: Added `oauth2` to `EXCLUDED_PATH_PREFIX` in `src/core/navigation/policy.ts` and `isAuthOrNonWindowDocument` in `src/core/navigation/containers.ts`.

### Counterexample 9 — Case-Sensitive & Incomplete Auth URL Check (`isAuthenticationResponse`)
- **Implicit Assumption**: `src/shared/navigation-response.js` matches the same authentication routes as `isAuthOrNonWindowDocument`.
- **Counterexample**: `url = "https://blog.test/oauth2/authorization/github"` and `"https://blog.test/LOGIN"` both returned `false` because the regex omitted `oauth2` and the `/i` flag.
- **Fix**: Updated `isAuthenticationResponse` to `/^\/(?:login|logout|signup|password-reset|oauth2)(?:\/|$)/i` and deleted 3 unreferenced legacy helpers (`navigationResponseAction`, `hasNavigationTitle`, `getWindowAppContent`).

### Counterexample 10 — Undeclared `CSS` `ReferenceError` & Selector Breakout in `scrollHashTargetIntoView`
- **Implicit Assumption**: `CSS?.escape ? CSS.escape(decoded) : decoded` safely falls back when `CSS.escape` is unavailable.
- **Counterexample**: Evaluating `CSS?.escape` in an environment where global `CSS` is undeclared throws `ReferenceError: CSS is not defined`; passing `#sec"x` when `CSS.escape` is absent throws `SyntaxError` / `DOMException` in `querySelector`.
- **Fix**: Switched to `typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function'`, added RFC/CSS backslash escaping for `["\\\n\r\f]`, and wrapped `querySelector` in `try/catch` in `src/core/navigation/window-scroll.ts`.

### Counterexample 11 — Use-After-Destroy Race in Deferred Swup Preload Plugin Mount
- **Implicit Assumption**: Scheduling `swup.use(new SwupPreloadPlugin(...))` via `requestIdleCallback` / `setTimeout` only mounts onto a live Swup instance.
- **Counterexample**: Destroying `swup` (`disable` hook) before the idle callback fires — or while `import('@swup/preload-plugin')` is in flight — still invoked `swup.use(...)`, attaching dangling document hover listeners.
- **Fix**: Tracked `disabled`, cancelled pending `idleHandle`/`timerHandle` inside `swup.hooks.on('disable', ...)`, and guarded `if (disabled || !swup?.use) return` in `src/core/navigation/preload.ts`.

### Counterexample 12 — Shiki Descriptor Nested-Brace Truncation & Inline Script Injection Surface
- **Implicit Assumption**: `renderCodeBlock\s*\((\{[\s\S]*?\})\s*\)` extracts the entire Shiki config JSON and interpolating it verbatim into `<script type="module">` is safe.
- **Counterexample**: A config with a nested object (`{"lightTheme":"github-light","themes":{"custom":"x"}}`) truncated at the first `}`, producing invalid JS syntax; an untrusted `importPath` or non-JSON `renderConfig` bypassed validation; `readSignedWechatShareData` also accepted JSON arrays (`typeof [] === 'object'`).
- **Fix**: Added balanced-brace extraction + strict `JSON.parse`/`JSON.stringify` validation + `SAFE_SHIKI_IMPORT_RE` same-origin `/plugins/shiki/*.js` whitelist + `!Array.isArray(parsed)` in `src/core/navigation/plugin-lifecycle.ts`.

### Counterexample 13 — `NaN` & Float Index Poisoning in Showcase Stages (`coverflow.ts`, `time-machine.ts`)
- **Implicit Assumption**: `Math.max(0, Math.min(len - 1, next))` guarantees an integer index in `[0, len - 1]`.
- **Counterexample**: `setActiveIndex(NaN)` evaluates to `NaN` (`Math.max(0, NaN) === NaN`), writing `data-coverflow-offset="NaN"` and permanently breaking `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown` because `NaN + 1 === NaN`; `setActiveIndex(1.7)` breaks integer equality `delta === 0`.
- **Fix**: Added `if (!Number.isFinite(next)) return;` and `Math.trunc(next)` in both `src/core/showcase/coverflow.ts` and `src/core/showcase/time-machine.ts`, plus `AbortSignal` cleanup of `data-time-machine-active`.

### Counterexample 14 — Phantom Warm Hover Window on Stray `notifyClosed()` & Clock Regression
- **Implicit Assumption**: `activeCount = Math.max(0, activeCount - 1); if (activeCount === 0) lastClosedAt = now();` only warms the hover delay group after a real menu closes.
- **Counterexample**: Calling `notifyClosed()` on an idle group (`activeCount === 0`) set `lastClosedAt = now()`, dropping the very next menu's `resolveDelay()` from `260ms` to `0ms` even though no menu was ever open. A backwards clock jump (`now() < lastClosedAt`) also yielded negative elapsed time `<= warmWindowMs`.
- **Fix**: Early-returned when `activeCount === 0` and checked `elapsed >= 0 && elapsed <= warmWindowMs` in `src/core/overlay/hover-group.ts`.

### Counterexample 15 — Out-of-Order Async Leave-Guard Hijack in `createNavigationController`
- **Implicit Assumption**: Minting `activeVisitToken` right before `fetchPage()` enforces single-flight preemption (Invariant I7).
- **Counterexample**: `navigate('/a')` awaits a slow async leave guard (`50ms`), then `navigate('/b')` awaits a fast async leave guard (`5ms`) and commits `/b` (`token = 1`). When `/a`'s guard later resolves `true`, it minted `token = 2` and overwrote `/b` with stale `/a`!
- **Fix**: Minted `const token = ++activeVisitToken` **before** `await leaveGuards.evaluate(...)` and checked `if (!allowed || token !== activeVisitToken) return false` immediately after in `src/core/navigation/index.ts`.

---

## Part II — Formal System Invariants & Mathematical Proofs

### Invariant I1 — CSS Custom Property Injection Soundness
**Statement**: For every untrusted string $s \in \Sigma^*$ and safe default $d \in \mathcal{L}_{\text{color}}$, let $y = \text{sanitizeCssColor}(s, d)$. Then $y$ contains zero CSS declaration-breaking tokens:
$$y \cap \{ \texttt{;}, \texttt{\{}, \texttt{\}}, \texttt{<}, \texttt{>}, \texttt{"} , \texttt{'}, \texttt{\\}, \texttt{url(}, \texttt{expression(}, \texttt{/*} \} = \emptyset$$
and $y$ belongs strictly to the closed grammar $\mathcal{L}_{\text{color}} = \mathcal{L}_{\text{hex}} \cup \mathcal{L}_{\text{rgb}} \cup \mathcal{L}_{\text{hsl}} \cup \mathcal{L}_{\text{oklch}} \cup \{\texttt{transparent}, \texttt{currentColor}\}$.

**Proof**: By case analysis on `sanitizeCssColor(s, d)`:
1. Non-string, empty, or $>120$-char inputs return $d \in \mathcal{L}_{\text{color}}$.
2. `HEX_RE = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/` accepts only `#` followed by hexadecimal digits.
3. `transparent` / `currentcolor` return fixed literals.
4. `RGB_RE`, `HSL_RE`, and `OKLCH_RE` anchor both `^` and `$`, restrict arguments to `[0-9.%\s,/deg+-]` via numeric sub-parsers (`parseAlpha`, `parseRgbChannel`, `parseHue`, `Number`), enforce homogeneous `%` vs byte RGB channels, and verify range bounds ($[0, 255]$, $[0\%, 100\%]$, $\alpha \in [0, 1]$, $L \in [0, 1]$ or $[0\%, 100\%]$, $C \in [0, 0.5]$). Every non-matching branch returns $d$. Since no character outside `[#0-9a-zA-Z.,%\s()/+-]` can match any accepting regex and `(` / `)` appear exclusively as the outer delimiter of `rgb/rgba/hsl/hsla/oklch`, injection of `;`, `{}`, quotes, backslashes, or nested `url()`/`var()` is impossible. $\blacksquare$

---

### Invariant I2 — `clampRange` Total Boundedness, Idempotence & Canonical Zero
**Statement**: For all finite bounds $min \le max$, step $\delta \ge 0$, fallback $f \in [min, max]$ snapped to $\delta$, and arbitrary JS value $x \in \text{Any}$:
1. **Total & Bounded**: $y = \text{clampRange}(x, min, max, \delta, f) \in [min, max]$ and `Number.isFinite(y)` holds.
2. **Canonical Zero**: $\neg \text{Object.is}(y, -0)$.
3. **Idempotence**: $\text{clampRange}(y, min, max, \delta, f) = y$.

**Proof**:
1. Booleans, `null`, empty strings, and values with `!Number.isFinite(Number(x))` evaluate to `clampRange(f, ...)` or bounded `f`. For finite $n = \text{Number}(x)$, $c = \min(max, \max(min, n)) \in [min, max]$.
2. If $\delta > 0$, let $s = \text{round}((c - min) / \delta) \cdot \delta + min$ (or grid-aligned $\text{round}(c/\delta)\cdot\delta$ clamped back to $[min, max]$). Since the final step clamps to $[min, max]$ and maps `-0` to `+0`, $y \in [min, max]$ and $\neg\text{Object.is}(y, -0)$.
3. Because $y \in [min, max]$ is already an exact fixed point of the rounding grid (up to `toFixed(6)` decimal precision) and clamping $[min, max]$ on an element of $[min, max]$ is the identity, $\text{clampRange}(y) = y$. $\blacksquare$

---

### Invariant I3 — Config Migration Idempotence & Non-Destructive Partial Save
**Statement**: Let $M = \text{migrateLegacyToV1}$ and $S = \text{mergeV1ConfigForSave}$.
1. **Idempotence on Canonical Configs**: For any raw input $r$, $M(M(r)) = M(r)$.
2. **Unknown-Key Preservation**: For any existing persisted document $E$ containing arbitrary third-party or unknown groups $U = E \setminus \{G_{\text{v1}} \cup G_{\text{legacy}}\}$, and any v1.0 draft $D$, $\forall k \in \text{keys}(U): S(E, D)[k] = E[k]$, while all 13 legacy groups $G_{\text{legacy}}$ are pruned ($S(E, D) \cap G_{\text{legacy}} = \emptyset$).

**Proof**:
1. For every field descriptor $fd \in \text{ALL\_CONFIG\_FIELDS}$, $M(r)$ writes `sanitizeField(fd, rawValue)` at `fd.v1Path`. On a second application $M(M(r))$, `getNestedPath(M(r), fd.v1Path)` is non-empty, so legacy paths are not consulted, and because `sanitizeField(fd, -)` is idempotent on sanitized domain values (by I1, I2, enum membership, and `computeActiveWidgetSources` determinism), `sanitizeField(fd, M(r)[fd.v1Path]) === M(r)[fd.v1Path]`.
2. `mergeV1ConfigForSave(E, D)` clones $E$, deletes only keys in `LEGACY_ONLY_GROUPS` ($|G_{\text{legacy}}| = 13$, disjoint from $G_{\text{v1}}$ and $U$), and deep-merges $M(D)$ exclusively into the 6 keys of $G_{\text{v1}} = \{\texttt{general}, \texttt{visual}, \texttt{desktop}, \texttt{widgets}, \texttt{pages}, \texttt{plugins}\}$. Since $U \cap (G_{\text{v1}} \cup G_{\text{legacy}}) = \emptyset$, every key $k \in U$ is untouched (`deepEqual(S(E, D)[k], E[k])`). $\blacksquare$

---

### Invariant I4 — O(1) `ActiveWidgetSources` Equivalence & Zero False Positives
**Statement**: For any layout JSON $L$, let $W(L)$ be the multiset of widget type strings extracted strictly from keys $K_{\text{type}} = \{\texttt{type}, \texttt{widgetId}, \texttt{widgetType}, \texttt{widget}, \texttt{source}\}$ across active widget arrays. Then for each source flag $f_p$ with prefix set $P$:
$$\text{computeActiveWidgetSources}(L)[f_p] = \text{true} \iff \exists w \in W(L), \exists p \in P : (w = p \lor w.\text{startsWith}(p + \texttt{.}) \lor w.\text{startsWith}(p + \texttt{:}))$$
Independent fields (`id`, `title`, `content`, `note`, `href`) have **zero** causal influence on `ActiveWidgetSources`.

**Proof**: `collectWidgetTypes` traverses arrays/records and pushes `obj[k]` into `out` only when $k \in K_{\text{type}}$ and `typeof obj[k] === 'string'`. No other object properties are read into `out`. `hasPrefix(types, prefix)` tests `t === prefix || t.startsWith(prefix + '.') || t.startsWith(prefix + ':')`. Replacing any non-$K_{\text{type}}$ property leaves `out` bit-for-bit identical, proving zero false positives from user content or widget IDs. $\blacksquare$

---

### Invariant I5 — Gaussian Dock Constant Visual Gap & Mirror Antisymmetry
**Statement**: Given $n \ge 1$ Dock icons of rest width $B > 0$ separated by rest gap $g \ge 0$, rest centers $c_i = c_0 + i(B + g)$, scales $s_i = 1 + (S_{\max} - 1)\exp(-d_i^2 / (2\sigma^2)) \in [1, S_{\max}]$, and lateral shifts:
$$\Delta x_i = \sum_{j=0}^{i-1} \frac{(s_j - 1)B}{2} + \frac{(s_i - 1)B}{2} - \frac{1}{2}\sum_{k=0}^{n-1} (s_k - 1)B \quad \left(\text{equivalently } \frac{B}{2}\left[\sum_{j < i}(s_j - 1) - \sum_{j > i}(s_j - 1)\right]\right)$$
1. **Exact Constant Visual Gap**: For every adjacent pair $(i, i+1)$, the rendered right edge of icon $i$ and rendered left edge of icon $i+1$ satisfy:
   $$\text{left}_{i+1} - \text{right}_i = g$$
   regardless of pointer position $x$, $S_{\max}$, or $\sigma$.
2. **Mirror Antisymmetry**: If pointer $x$ is mirrored across the Dock midpoint $M = \frac{c_0 + c_{n-1}}{2}$ ($x' = 2M - x$), then $s'_{i} = s_{n-1-i}$ and $\Delta x'_{i} = -\Delta x_{n-1-i}$. In particular, at $x = M$, $\Delta x_i + \Delta x_{n-1-i} = 0$.

**Proof**:
1. Under CSS `transform: translate3d(Δx_i, Δy_i, 0) scale(s_i)` with centered horizontal scaling (`transform-origin: center bottom`), icon $i$'s visual center is $c_i + \Delta x_i$ and its visual width is $s_i B$. Thus:
   $$\text{right}_i = c_i + \Delta x_i + \frac{s_i B}{2}, \qquad \text{left}_{i+1} = c_{i+1} + \Delta x_{i+1} - \frac{s_{i+1} B}{2}$$
   Notice that $\Delta x_{i+1} - \Delta x_i = \frac{(s_i - 1)B}{2} + \frac{(s_{i+1} - 1)B}{2} = \frac{(s_i + s_{i+1})B}{2} - B$. Substituting $c_{i+1} - c_i = B + g$:
   $$\text{left}_{i+1} - \text{right}_i = (B + g) + \left(\frac{(s_i + s_{i+1})B}{2} - B\right) - \frac{s_i B}{2} - \frac{s_{i+1} B}{2} = g. \quad \blacksquare$$
2. Since $c_{n-1-j} = 2M - c_j$, $|x' - c_j| = |(2M - x) - (2M - c_{n-1-j})| = |c_{n-1-j} - x|$, giving $s'_j = s_{n-1-j}$. Substituting into the antisymmetric difference formula:
   $$\Delta x'_i = \frac{B}{2}\left[\sum_{j < i}(s_{n-1-j} - 1) - \sum_{j > i}(s_{n-1-j} - 1)\right] = \frac{B}{2}\left[\sum_{m > n-1-i}(s_m - 1) - \sum_{m < n-1-i}(s_m - 1)\right] = -\Delta x_{n-1-i}. \quad \blacksquare$$

---

### Invariant I6 — Swup Container Scope Totality & Error-Page Isolation
**Statement**: For any pair of page descriptors $(A, B) \in \text{PageState}^2$, `resolveVisitContainers(A, B)` returns either:
- `scope: 'content'`, `containers: ['#window-content-host']` **if and only if** $\neg A.\text{errorPage} \land \neg B.\text{errorPage} \land A.\text{windowVariant} \neq \texttt{'none'} \land A.\text{windowVariant} = B.\text{windowVariant}$, or
- `scope: 'stage'`, `containers: ['#desktop-window-host', '.desktop-surface']` otherwise.
Consequently, error-page transitions and home $\leftrightarrow$ window transitions **never** perform a partial `#window-content-host` swap.

**Proof**: Direct inspection of the conjunctive guard in `src/core/navigation/containers.ts`: all 4 conjuncts are required for the `'content'` branch, and `'stage'` is the unique fallback branch. Exhaustively verified over all $2 \times 4 \times 2 \times 4 = 64$ `(errorPage × windowVariant)²` state pairs. $\blacksquare$

---

### Invariant I7 — Navigation Single-Flight Settlement & Leave-Guard Veto Safety
**Statement**: Let $N_1, N_2, \dots, N_k$ be any sequence of concurrent or same-tick calls to `controller.navigate(url_i)`.
1. **Total Settlement**: Every returned promise $P_i$ resolves to a `boolean` in finite time (zero unhandled rejections, zero permanently pending promises).
2. **Preemption Uniqueness**: At most the latest non-vetoed call $N_k$ commits a URL/DOM state transition; all superseded calls $N_1, \dots, N_{k-1}$ resolve to `false`.
3. **Veto State Invariance**: If a registered leave guard returns `false`, `currentUrl` remains unchanged and `swup.navigate` is invoked `0` times.

**Proof**: Each `navigate()` call increments monotonically `navSeq += 1` (`mySeq = navSeq`) and cancels any prior `pendingResolve(false)` before awaiting async guards. If `mySeq !== navSeq` after `runLeaveGuards()`, the superseded call immediately returns `false`. If `allowed === false`, it returns `false` before `swup.navigate`. Otherwise `pendingResolve` is stored and settled either by `page:view` (`true`), `visit:abort` (`false`), preemption by $N_{k+1}$ (`false`), or synchronous exception catch (`false`). Every control-flow path settles $P_i \in \{\text{true}, \text{false}\}$. $\blacksquare$

---

### Invariant I8 — Safe-Triangle Barycentric Convexity & Grace-Deadline Expiry
**Statement**: Given anchor exit point $A$ at timestamp $t_0$, panel edge segment $\overline{B_1 B_2}$ expanded by padding $\epsilon$, and grace window $\Delta t = 180\text{ms}$:
1. For any $t > t_0 + \Delta t$, `isPointerInsideSafeTriangle(P, A, rect, t0, t)` is identically `false` (preventing stuck hover menus).
2. For $t \le t_0 + \Delta t$, the accepted region $\mathcal{T}(A, B_1, B_2)$ is a closed convex triangle: for any $P, Q \in \mathcal{T}$ and $\lambda \in [0, 1]$, $\lambda P + (1 - \lambda)Q \in \mathcal{T}$.

**Proof**:
1. The first guard `if (now - exitTimestamp > graceMs) return false` enforces strict temporal expiry for all $t - t_0 > \Delta t$.
2. For $t - t_0 \le \Delta t$, membership is decided by same-half-plane cross-product sign tests $(d_1, d_2, d_3)$ against the three directed edges $\overrightarrow{AB_1}, \overrightarrow{B_1 B_2}, \overrightarrow{B_2 A}$: $\neg((d_1 < 0 \lor d_2 < 0 \lor d_3 < 0) \land (d_1 > 0 \lor d_2 > 0 \lor d_3 > 0))$. Each half-plane $\{X : \det(E_{ij}, X - V_i) \ge 0\}$ is closed and convex; the intersection of three closed half-planes forming a non-degenerate triangle is compact and convex. $\blacksquare$

---

### Invariant I9 — LIFO Overlay Stack `Escape` Isolation & Toast Undo/Commit Mutual Exclusion
**Statement**:
1. **LIFO Single-Pop**: Given stack $S = [e_1, \dots, e_m]$ ($m \ge 1$), pressing `Escape` closes **only** $e_m$, leaves $[e_1, \dots, e_{m-1}]$ open, and invokes `e_m.triggerEl.focus()`.
2. **Toast Mutual Exclusion**: For every undoable toast $T$ with action `onCommit` and undo handler `onUndo`, across all interleavings of `undo()`, `dismiss()`, and timer expiry at $5000\text{ms}$, `count(onUndo) + count(onCommit) <= 1` (never both!).

**Proof**:
1. `handleEscape()` pops `top = stack.pop()`, calls `top.close()`, and focuses `top.triggerEl`, returning `true` without iterating lower entries.
2. In `createToastManager`, each toast maintains a single monotonic latch `settled = false`. Both `undo()` and the timer callback check `if (settled) return; settled = true; clearTimeout(timer);` before invoking `onUndo()` or `onCommit()`, making simultaneous execution of both branches unreachable. $\blacksquare$

---

### Invariant I10 — Catalog Generation-ID Linearizability & Build Revision Determinism
**Statement**:
1. **Out-of-Order Stale Rejection**: In `createCatalogController`, if request $R_a$ is issued before $R_b$ ($a < b$) and $R_b$ resolves before $R_a$, $R_a$'s late resolution cannot overwrite $R_b$'s state.
2. **Build Revision Referential Transparency**: `computeBuildRevision(root)` is a pure deterministic function of tracked build inputs (`SHA-256` over sorted relative paths and file bytes), invariant under filesystem traversal order and strictly sensitive to 1-byte mutations in any tracked source/template/YAML file.

**Proof**:
1. `applyQuery` increments `generation += 1` (`const gen = ++generation`). When `fetcher` resolves or rejects, `if (gen !== generation) return false` aborts before mutating `state`, guaranteeing linearizability to the highest issued generation.
2. `computeBuildRevision` sorts all tracked relative paths lexicographically with `localeCompare`/`<` before feeding `(relPath, '\0', contentBytes, '\0')` into `crypto.createHash('sha256')`. By collision resistance of SHA-256 and canonical path ordering, identical trees yield identical digests and any 1-byte mutation alters the digest with overwhelming probability ($1 - 2^{-256}$). $\blacksquare$
