// ukagai GUI. Strings that come from outside are inserted with textContent; innerHTML is only for marked / pele output.
// Display strings go through t() (i18n.js); the language is read from <html data-lang>.
import { t, applyStatic, currentLang } from "./i18n.js";
import { sanitize } from "./sanitize.js";
import { icon } from "./icons.js";
import { createAside } from "./aside.js";

const MULTI_SELECT_SEPARATOR = ", "; // same value as src/contract.ts
const FOLD_LINES = 9;

// Section headings, English first and Japanese alias second. Same content as SECTION in src/hook/explain.ts.
const SECTION = {
  why: ["Why this decision is needed now", "なぜ今この判断が要るか"],
  options: ["Options", "選択肢"],
  recommendation: ["Recommendation", "推奨"],
  diagram: ["Diagram", "図"],
  checked: ["What I checked", "確かめたこと"],
  diff: ["Related diff", "関係する差分"],
  blockerWhy: ["Why I stopped", "なぜ止まったか"],
  blockerTodo: ["What you need to do", "人にしてほしいこと"],
  impact: ["Scope and reversibility", "影響範囲と可逆性"],
  terms: ["Terms", "用語"],
  unknowns: ["What only you know", "あなたにしか分からないこと"],
  assumptions: ["Assumptions", "前提"],
  against: ["Counterargument", "反論"],
  affects: ["Affected", "影響を受けるもの"],
  quizWhy: ["Why this question now", "なぜ今この質問か"],
  quizPremise: ["Premise", "前提"],
  quizHow: ["How to answer", "答え方"],
};
// Fixed option labels of a blocker (a "(Recommended)" suffix is allowed on the first).
const BLOCKER_LABELS = {
  done: ["Done. Continue", "完了。続けて", "対応した。続けて"],
  skip: ["Skip this step and continue", "この手順を飛ばして続けて", "この手順は飛ばして続けて"],
  stop: ["Stop here", "ここで止める", "ここで中断"],
};
// What a blocker's fixed card shows, by display language (the answer value stays what the agent wrote)
const BLOCKER_SHOWN = { en: { done: "Done. Continue", skip: "Skip this step and continue", stop: "Stop here" }, ja: { done: "完了。続けて", skip: "この手順を飛ばして続けて", stop: "ここで止める" } };
// A sentence that gives the condition under which another option is right. Same content as RECOMMEND_COND in src/hook/explain.ts.
const RECOMMEND_COND =
  /なら(?!ない|ず)|なければ(?!なら)|場合|とき(?!どき)|であれば|際[はに]|\bif\b|\bwhen\b|\bunless\b|\botherwise\b|\bin case\b/i;
// Codex approvals arrive as a question headed "Approval" with Allow / Deny: the command in backticks is shown in monospace, and Deny is never "cannot be undone"
const isApproval = (d) => d.kind === "answer_question" && d.request.questions.length === 1 && /^approval$/i.test((d.request.questions[0].header ?? "").trim());
// A message-delivery question still waiting for its answer: the human may withdraw it without answering (POST .../withdraw)
const withdrawable = (d) => !!d && d.delivery === "message" && d.kind === "answer_question" && d.status === "pending";
const isDenyLabel = (s) => /^(deny|denied|reject|拒否|却下)\b|^(拒否|却下)/i.test(normLabel(s ?? ""));
// Table column detection (header cell text). The first column is always the option label.
const COLUMN_HAPPENS = /happens|outcome|起きること/i;
const COLUMN_RISK = /risk|リスク/i;
// Column names of the explanation file: the two known ones follow the display language, any other (Cost...) stays as written
const columnLabel = (name) => (COLUMN_HAPPENS.test(name) ? t("col_happens") : COLUMN_RISK.test(name) ? t("col_risk") : name);
// Words in a risk cell. Same lists as UNDO_BAD_WORDS / UNDO_WORDS in src/hook/explain.ts (N0): checked in that order, so
// "cannot be restored" is red only. English is matched at word boundaries, Japanese anywhere.
const UNDO_BAD_WORDS =
  /\b(cannot|can't|can not|couldn't|won't) be (undone|restored|reverted|recovered|rolled back)\b|\bno way back\b|\birreversibl[ey]\b|\bunrecoverable\b|\bpermanent(ly)?\b|戻せない|戻せません|元に戻らない|元に戻せない|復元できない|取り消せない|二度と|(後から|あとから|後で|あとで)[^。]{0,20}?ことはでき(ない|ません)/i;
const UNDO_WORDS =
  /\b(undo|undone|revert|reverted|roll ?back|rolled back|restore|restored|reinstall|recreate|re-run|rerun|git (checkout|revert|reset|stash)|delete the|remove the|ukagai uninstall)\b|(?:^|[.;:]\s+|\b(?:you|we) can |\bby )(?:uninstall|switch back|turn (?:it|them) off|(?:change|set|turn) (?:it|them) back)\b|戻せ|戻る|戻す|元に戻|消せ|やり直|再実行|再作成|復元|戻し方|取り消し(は|の)?不要|直せ(?!ない|ません)|補え(?!ない|ません)|再開(でき|すれば|するときは|するには)|(いつでも|あとで|後で|後から)[^。]{0,20}?(マージ|merge|push|入れ替え|差し替え|切り替え|試|戻|直|消|止め|閉じ|続け|独立|外|有効|無効|再開|再)[^。]{0,6}?(でき(る|ます)|られ(る|ます)|(?<![さかまわたなばがら])れ(る|ます)|[えけげせてねべめ](る|ます)|足せば|直す)(?!と困|が困|のは困)|(止め|解除|閉じ|消し|削除)るには|(解除|閉じ|消し|削除)れば|(止め|解除|閉じ|消し|削除)られ(?!ない|ません)|(終わったら|不要になったら)[^。]{0,10}?(止め|消(す(?!の)|せば|して)|閉じ|削除)|close すれば|何も(変わら(ない|ず)(?!まま)|残ら|有効化され|外に出)|残るもの(は|が)(ない|ありません)/i;
const hasBad = (s) => UNDO_BAD_WORDS.test(s ?? "");

// <coined> Suspicious identifiers (U1). Same rules as the coined-terms section of src/hook/explain.ts (COINED_ALLOW / COINED_TOKEN /
// COINED_PHASE_* / extractCoined / termDefines); test/gui/cannot.test.ts runs this block next to explain.ts and compares the results.
const COINED_ALLOW_WORDS =
  "CI CD CLI API GUI TUI SSE URL URI HTTP HTTPS JSON YAML TOML HTML CSS JS TS PR OSS DB UI UX OK NG ID CPU GPU RAM GB MB KB TB MS TTY ANSI SQL SSH TLS SSL DNS IP TCP UDP GCP AWS GCS S3 IAM VM OS PID ENV NPM PNPM CDN SVG PNG JPG PDF CSV UTF IDE LSP MCP LLM AI QA ADR README TODO FAQ EOF CRUD REST RPC GRPC JWT SDK ETA TBD WIP NFKC SGR ESC CJK IME UTC ISO RFC HEAD SHA RSA AES HMAC GPT IPV MD5 MP3 MP4 EC2 K8S P50 P90 P95 P99 " +
  "ARM64 ARM32 X86 X64 ES5 ES6 ES7 E2E W3C X11 CO2 H2O V8 R2 U2 Z3 A100 H100 H264 H265 AV1 VP9 DB2 IE11 PS5 PS4 SOC2 SAML2 PCI MPEG D3 BM25 B2B B2C C2C P2P I18N L10N A11Y OIDC " +
  "M1 M2 M3 M4 L1 L2 L3 L4 Q1 Q2 Q3 Q4 H1 H2 T1 T2 T3 " +
  "C4 TS5 PG16 S3A F-16 B-52";
const COINED_ALLOW = new Set(COINED_ALLOW_WORDS.split(" "));
const COINED_TOKEN = /\b[A-Z]{1,4}\d{0,3}-[A-Z0-9]{1,4}\b|\b[A-Z]{1,4}\d{1,3}[A-Z]?\b/g;
const COINED_SKIP =
  /\bFY\d{2,4}\b|\bCVE-\d{4}-\d+\b|\b(?:US|EU|AP|SA|CA|ME|AF|ASIA|EUROPE|NORTHAMERICA)-[A-Z]+-?\d\b|\bPCI-DSS\b|\bP-?\d{3}\b|\bMPEG-\d\b|\bPM2\.5\b|\b(?:RS|HS|ES|PS)(?:256|384|512)\b|\bPG\d{2}\b|\bL\d+-L?\d+\b|#L\d+|\bV\d{3,}\b|\b[Ss]tage \d+(?= passed)|(?:ステップ|フェーズ|段階|工程|ラウンド)\s?\d+(?=\s?[件個本])|(?:[\w.-]+\/){2,}[\w.-]*|[\w-]+\.(?:md|txt|ts|tsx|js|mjs|py|rb|rs|go|json|ya?ml|toml|sh|sql|html)\b/g;
const PHASE_WORDS = ["Phase", "Step", "Stage", "Sprint", "Milestone", "Gate", "Track", "Wave", "Round", "Batch", "Lane"];
const anyCase = (w) => [...w].map((c) => `[${c.toUpperCase()}${c.toLowerCase()}]`).join("");
const COINED_PHASE_EN = new RegExp(
  `\\b(?:${PHASE_WORDS.map(anyCase).join("|")})\\s?(\\d{1,3}[A-Za-z]?|[A-Z][A-Z0-9]{0,2})(?![A-Za-z0-9]|-[A-Z0-9])`,
  "g",
);
const COINED_PHASE_JA = /(?:フェーズ|ステップ|段階|工程|ゲート|トラック|ラウンド|第)\s?([0-9A-Z]{1,3})(?![A-Za-z0-9]|-[A-Z0-9])/g;
const TERM_POINTER = /plan\s*の行|the plan item|see plan|計画の項目/gi;
const TERM_MIN_CHARS = 12;

function coinedAllowed(token) {
  if (COINED_ALLOW.has(token)) return true;
  const prefix = /^[A-Z]+/.exec(token)?.[0] ?? "";
  return prefix.length >= 3 && COINED_ALLOW.has(prefix);
}

function extractCoined(text) {
  const s = text
    .normalize("NFKC")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(COINED_SKIP, (m) => " ".repeat(m.length));
  const found = [];
  for (const m of s.matchAll(COINED_TOKEN)) {
    const t = m[0];
    if (coinedAllowed(t)) continue;
    if (/v\d[\w.]*-$/i.test(s.slice(Math.max(0, m.index - 24), m.index))) continue; // part of a version such as v0.2.0-DT1
    found.push({ at: m.index, token: t });
  }
  for (const re of [COINED_PHASE_EN, COINED_PHASE_JA]) {
    for (const m of s.matchAll(re)) {
      if (COINED_ALLOW.has(m[1].toUpperCase())) continue;
      found.push({ at: m.index, token: m[0] });
    }
  }
  const out = [];
  for (const f of found.sort((a, b) => a.at - b.at)) if (!out.includes(f.token)) out.push(f.token);
  return out;
}

// A Terms definition that says something: at least 12 characters once pointers such as "plan の行" are removed
function termDefines(definition) {
  const rest = definition.normalize("NFKC").replace(TERM_POINTER, "").replace(/^[\s\p{P}\p{S}]+/u, "").trim();
  return [...rest].length >= TERM_MIN_CHARS;
}
// </coined>
// Option colors: --opt-0..3 in app.css; the recommended option uses the accent
const optColor = (i, recommended) => (recommended ? "var(--accent)" : `var(--opt-${i % 4})`);
// A weighty answer needs Enter twice within this time; everything else is POSTed at once
const CONFIRM_MS = 3000;
const NONE_TYPES = [
  ["Missing option", "none_missing"],
  ["Wrong premise", "none_premise"],
  ["Need more evidence", "none_evidence"],
  ["Ask me later", "none_later"],
];
const NONE_PREFIX = "None of these"; // the answer is `None of these — <type>: <text>`
// "Can't answer this…": the answer is `Cannot answer — <reason>: <detail>` (reason names are always English)
const CANNOT_PREFIX = "Cannot answer";
const CANNOT_REASONS = [["Undefined terms", "cannot_terms"], ["Unclear", "cannot_unclear"], ["Too much at once", "cannot_much"]];

let autoFocusing = false; // syncTyping focuses a text box on its own: that focus does not tick the card
let selecting = false; // setCursor clicks the radio itself: that click is not a send
const decisions = new Map();
const drafts = new Map(); // id -> { sel: Map<qIndex, Set<label>>, free: Map<qIndex, {on, text}>, rejecting, reason }
let shownId = null;
let ui = null; // controls of the shown decision (for the keyboard)

const $ = (id) => document.getElementById(id);

// ---- Settings (GET /api/settings, SSE settings.updated; edited on /settings) ----
// Same shape as the Settings schema in src/contract.ts. `loaded` below does not depend on it: the defaults apply until the first fetch lands
const DEFAULT_SETTINGS = { lang: "en", theme: "system", hints: true, checkpoints: { enabled: true, codex_delay_s: 180, terminal_delivery: true }, plans: { auto_show: false, instruction_presets: [] }, notify: { sound: false, browser: false, title_badge: true }, files: { dirs: [] } };
let settings = DEFAULT_SETTINGS;
function applySettings(s) {
  const prev = settings;
  settings = { ...DEFAULT_SETTINGS, ...s, plans: { ...DEFAULT_SETTINGS.plans, ...s.plans }, notify: { ...DEFAULT_SETTINGS.notify, ...s.notify }, files: { ...DEFAULT_SETTINGS.files, ...s.files } };
  const filesChanged = JSON.stringify(prev.files) !== JSON.stringify(settings.files);
  if (filesChanged) mdFiles.clear(); // what could be read has changed: every file is asked for again
  const root = document.documentElement;
  if (settings.theme === "system") delete root.dataset.theme; else root.dataset.theme = settings.theme;
  // highlight.js ships two stylesheets switched by media query: pin the one that matches the theme
  // (the links carry data-hljs="light|dark": their media is rewritten here, so it cannot be what finds them)
  for (const link of document.querySelectorAll("link[data-hljs]")) {
    const dark = link.dataset.hljs === "dark";
    link.media = settings.theme === "system" ? `(prefers-color-scheme: ${dark ? "dark" : "light"})` : dark === (settings.theme === "dark") ? "all" : "not all";
  }
  document.body.classList.toggle("no-hints", !settings.hints);
  if (settings.lang !== currentLang()) root.dataset.lang = settings.lang; // the MutationObserver below re-renders in the new language
  else if (loaded) { // plan auto-show and the title badge show without a reload
    const changed = (k) => JSON.stringify(prev[k]) !== JSON.stringify(settings[k]);
    if (changed("plans") && settings.plans.auto_show && shownId == null) advance();
    fillChips(); // the instruction presets show without a reload
    refreshItems();
    if (filesChanged) redrawForFiles();
  }
}
// The readable folders changed: the open document is drawn again (its images and footnote files are asked for again), and the Markdown boxes that were open are reopened
function redrawForFiles() {
  const open = [...document.querySelectorAll(".fr-toggle[data-md][aria-expanded=true]")].map((b) => b.dataset.md);
  models.clear();
  renderAll();
  if (!open.length) return;
  let tries = 0;
  const reopen = () => {
    for (const path of open.splice(0)) {
      const b = [...document.querySelectorAll(".fr-toggle[data-md]")].find((x) => x.dataset.md === path && x.getAttribute("aria-expanded") !== "true");
      if (b) toggleMarkdown(b); else open.push(path);
    }
    if (open.length && ++tries < 40) setTimeout(reopen, 50);
  };
  setTimeout(reopen, 0);
}
const settingsReq = () => fetch("/api/settings", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((s) => { if (s) applySettings(s); }, () => {});
const openSettings = () => { stashDrafts(); location.href = "/settings"; };

// Show which build of app.js is running (index.html appends ?v=<version>)
const BUILD = (() => { try { return new URL(import.meta.url).searchParams.get("v") ?? "?"; } catch { return "?"; } })();
// The key hint lives in the footer row (full width, one line); the build stamp is fixed at the bottom right
// Key names in a hint (`↑↓ Move · Enter Send`) are bold: the first word of a " · " segment when it is a key (↑↓, Enter…, Esc, Tab, one character)
const KEY_WORD = /^(?:↑↓|←→|[←→↑↓]|Enter\S*|Esc|Tab|Space|[0-9][0-9\-\/]*|[A-Za-z,.?\/])$/;
function boldKeys(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const node of nodes) {
    if (node.parentElement?.closest("b")) continue;
    const prev = node.previousSibling;
    const leads = !prev || prev.nodeType === 1 || /· $/.test(prev.data);
    const frag = document.createDocumentFragment();
    let changed = false;
    node.data.split(/( · )/).forEach((part, i) => {
      const m = i % 2 === 0 && (i > 0 || leads) ? /^(\s*)(\S+)(\s.+)$/s.exec(part) : null;
      if (m && KEY_WORD.test(m[2])) {
        frag.append(m[1], el("b", { text: m[2] }), m[3]);
        changed = true;
      } else frag.append(part);
    });
    if (changed) node.replaceWith(frag);
  }
  return root;
}
function setHint(node) {
  const foot = $("foot");
  if (node) boldKeys(node);
  foot.replaceChildren(...(node ? [node] : []));
  foot.hidden = !node;
}

// A card that carries a text box: while the cursor is on it the box has the focus (caret at the end), off it the box is blurred.
// The hint line says so (`.on-text` swaps in the "Type your reply" hint)
function syncTyping(box, on) {
  if (!box) return;
  if (on) {
    if (document.activeElement !== box) {
      autoFocusing = true;
      box.focus();
      autoFocusing = false;
      const n = box.value.length;
      box.setSelectionRange(n, n);
    }
  } else if (document.activeElement === box) box.blur();
  $("foot").querySelector(".hint")?.classList.toggle("on-text", on);
}

// Focus by hand (a click in the box, `i`) or Esc moves the hint with it
for (const [type, on] of [["focusin", true], ["focusout", false]]) {
  document.addEventListener(type, (ev) => {
    if (ev.target instanceof HTMLInputElement && ev.target.classList.contains("free-text") && (ev.target.closest(".opt") || !on)) $("foot").querySelector(".hint")?.classList.toggle("on-text", on && !!ev.target.closest(".opt"));
  });
}

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}

// ---- API ----

function showBanner(msg) {
  const b = $("banner");
  b.textContent = msg;
  b.hidden = false;
}

// While the server is unreachable (SSE error): a red banner and the empty-state text say so; on recovery, a 2-second "Reconnected" toast
let connDown = false;
function renderEmptyText() {
  $("empty-title").textContent = connDown ? t("empty_title_down") : t("empty_title");
  $("empty-sub").textContent = connDown ? t("empty_sub_down", { origin: location.origin }) : t("empty_sub");
}
function setConnDown(down) {
  if (down === connDown) return;
  connDown = down;
  if (down) showBanner(t("cannot_connect", { origin: location.origin }));
  else { $("banner").hidden = true; toast(t("reconnected"), { kind: "ok" }); }
  renderEmptyText();
}

// When the cookie expires after a server restart, refetch GET / to renew it (once, even if called concurrently)
let refreshing = null;
function refreshAuth() {
  refreshing ??= fetch("/", { credentials: "same-origin", cache: "no-store" })
    .then((r) => r.ok, () => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function api(path, init) {
  const go = () => fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  let res = await go();
  if (res.status === 401 && (await refreshAuth())) res = await go();
  if (res.status === 401) {
    showBanner(t("reload_page"));
    throw new Error("unauthorized");
  }
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw Object.assign(new Error(j.error ?? `HTTP ${res.status}`), { status: res.status, body: j }); // sendPlanInstruct reads status; too_long reads body
  }
  return res.status === 204 ? null : res.json();
}

const post = (path, body) => api(path, { method: "POST", body: JSON.stringify(body) });

// Diagnostics for serve.log (POST /api/gui/log): never throws, never shows anything. TAB tells this page's lines from another tab's
const TAB = Math.random().toString(36).slice(2, 10);
function guiLog(event, fields = {}) {
  try {
    fetch("/api/gui/log", {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, tab: TAB, hidden: document.hidden ? 1 : 0, ...fields }),
    }).catch(() => {});
  } catch {}
}
const lagOf = (d) => Math.max(0, Date.now() - Date.parse(d.created_at)) || 0;
// The first arrival of each pending decision in this page, and the first time it is put on screen
const seenLogged = new Set();
const shownLogged = new Set();
function logSeen(d, via) {
  if (d?.status !== "pending" || seenLogged.has(d.id)) return;
  seenLogged.add(d.id);
  guiLog("decision_seen", { decision: d.id, kind: d.kind, via, lag_ms: lagOf(d) });
}
function logShown(d) {
  if (d?.status !== "pending" || shownLogged.has(d.id)) return;
  shownLogged.add(d.id);
  guiLog("decision_shown", { decision: d.id, kind: d.kind, lag_ms: lagOf(d) });
}
let errorsLogged = 0;
const logError = (message) => { if (errorsLogged++ < 20) guiLog("error", { message: String(message ?? "").slice(0, 300) }); };
window.addEventListener("error", (e) => logError(e.message));
window.addEventListener("unhandledrejection", (e) => logError(e.reason?.message ?? e.reason));
// A tab back after 30 s or more out of sight, and a tab the browser froze and resumed
let hiddenSince = document.hidden ? Date.now() : null;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenSince = Date.now(); return; }
  const ms = hiddenSince === null ? 0 : Date.now() - hiddenSince;
  hiddenSince = null;
  if (ms >= 30000) guiLog("visible", { hidden_ms: ms });
});
let frozenAt = null;
document.addEventListener("freeze", () => { frozenAt = Date.now(); });
document.addEventListener("resume", () => { guiLog("resume", frozenAt === null ? {} : { frozen_ms: Date.now() - frozenAt }); frozenAt = null; });

// The URL of a document image: local files go through GET /api/files (decision=<id> or plan=<name>, path as written); everything else (http, data:, file:, ...) is dropped
function imageUrl(src, doc) {
  if (!doc?.id || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return null;
  let written = src;
  try { written = decodeURIComponent(src); } catch {}
  const who = isPlanId(doc.id) ? `plan=${encodeURIComponent(planNameOf(doc.id))}` : `decision=${encodeURIComponent(doc.id)}`;
  return `/api/files?${who}&path=${encodeURIComponent(written)}`;
}

// Images after the HTML is materialized: external ones (and anything else that slipped past the regex via entities) are removed; local paths become /api/files URLs
// with the alt text as caption, a button that opens the lightbox, and the alt text with "image not found" when the file cannot be loaded
// An embedded HTML page may run ukagai's frame helper (zoom, wheel, height) only where the iframe `csp` attribute (CSP Embedded Enforcement, Chromium) is supported: it makes every document the frame
// loads enforce the server's policy (data-frame-csp on <html>, the same string the page is served with). Elsewhere the frame has no scripts at all (sandbox="")
const FRAME_CSP = document.documentElement.getAttribute("data-frame-csp") ?? "";
const FRAME_SCRIPTS = FRAME_CSP !== "" && "csp" in HTMLIFrameElement.prototype;
const frameAttrs = FRAME_SCRIPTS ? { sandbox: "allow-scripts", csp: FRAME_CSP } : { sandbox: "" };
// The new-tab link: a top-level tab has no embedder to enforce a policy, so the server serves that view without any script
const tabUrl = (src) => `${src}${src.includes("?") ? "&" : "?"}view=tab`;
function documentImages(container, doc) {
  for (const img of [...container.querySelectorAll("img")]) {
    const src = imageUrl((img.getAttribute("src") ?? "").trim(), doc);
    if (!src) { img.remove(); continue; }
    const alt = img.getAttribute("alt") ?? "";
    if (/\.html?$/i.test((img.getAttribute("src") ?? "").trim().split(/[?#]/)[0])) { // an HTML page: a sandboxed frame (docs/spec/markdown.md 2.13)
      const name = (img.getAttribute("src") ?? "").trim().split(/[?#]/)[0].split("/").pop();
      const frame = el("figure", { class: "doc-frame" },
        el("div", { class: "doc-frame-bar" },
          el("span", { class: "doc-frame-name" },
            el("span", { class: "doc-frame-alt", title: alt || name, text: alt || name }), el("span", { class: "chip", title: name, text: name })),
          // In a narrow frame (container query in app.css) the buttons show only their icon; the text stays as title / aria-label
          framePickButton("doc-frame-pick"),
          el("a", { class: "doc-frame-open", href: tabUrl(src), target: "_blank", rel: "noopener", title: t("frame_newtab"), "aria-label": t("frame_newtab") }, icon("external-link"), el("span", { class: "btn-text", text: t("frame_newtab") })),
          el("button", { class: "doc-frame-full", type: "button", "data-src": src, "data-title": alt || name, title: t("frame_full"), "aria-label": t("frame_full") }, icon("maximize"), el("span", { class: "btn-text", text: t("frame_full") }))),
        el("iframe", { class: "doc-frame-view", ...frameAttrs, src, loading: "lazy", title: alt || name }));
      frame.querySelector("iframe").addEventListener("load", (ev) => frameLoaded(ev.target));
      img.replaceWith(frame);
      const fp = frame.parentElement;
      if (fp?.tagName === "P" && fp.childNodes.length === 1) fp.replaceWith(frame);
      continue;
    }
    img.setAttribute("src", src);
    img.setAttribute("loading", "lazy");
    img.setAttribute("draggable", "false"); // a pointer drag draws a region (comments), not the browser's drag ghost
    const fig = el("figure", { class: "doc-img" });
    const open = el("button", { class: "doc-img-open", type: "button", "aria-label": t("image_open", { alt: alt || t("image") }) });
    img.replaceWith(fig);
    open.append(img);
    fig.append(open);
    if (alt) fig.append(el("figcaption", { text: alt }));
    img.addEventListener("error", () => fig.replaceChildren(el("span", { class: "img-alt", text: alt }), " ", el("span", { class: "img-missing", text: t("image_missing") })), { once: true });
    const p = fig.parentElement;
    if (p?.tagName === "P" && p.childNodes.length === 1) p.replaceWith(fig); // a lone image is a block
  }
}

// Markdown into a container: sanitized, external images dropped, the dialect (docs/spec/markdown.md) applied. `doc`: the decision or plan the text belongs to (images)
function setMarkdown(container, md, doc) {
  const cols = [];
  const src = extractColumns(closeDetails(md ?? ""), cols);
  container.innerHTML = sanitize(window.marked.parse(src, { async: false }));
  dialect(container, doc);
  cols.forEach((parts, i) => {
    const mark = [...container.querySelectorAll("p")].find((p) => p.textContent === columnsToken(i));
    if (!mark) return;
    const box = el("div", { class: `cols n${Math.min(parts.length, 3)}` });
    parts.forEach((part, k) => {
      const col = el("div", { class: k < 3 ? "col md" : "col rest md" }); // the 4th and later columns stack below the first three, in order
      col.innerHTML = sanitize(window.marked.parse(part, { async: false }));
      dialect(col, doc);
      box.append(col);
    });
    mark.replaceWith(box);
  });
}

// An unclosed <details> would swallow every later section (the Options table included): it ends at the next `## ` heading (outside code fences)
function closeDetails(md) {
  if (!/<details\b/i.test(md)) return md;
  const out = [];
  let depth = 0;
  let fence = "";
  for (const ln of md.replace(/\r\n?/g, "\n").split("\n")) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; }
    else if (!fence) {
      if (depth > 0 && /^## /.test(ln)) { out.push("", ...Array(depth).fill("</details>"), ""); depth = 0; }
      depth += (ln.match(/<details\b/gi) ?? []).length - (ln.match(/<\/details\s*>/gi) ?? []).length;
      if (depth < 0) depth = 0;
    }
    out.push(ln);
  }
  return out.join("\n");
}

// `::: columns` ... `---` ... `:::` outside code fences: each container becomes a one-line placeholder paragraph and its columns go to `out`
const columnsToken = (i) => `UKAGAICOLUMNS${i}END`;
function extractColumns(md, out) {
  if (!/^:::[ \t]*columns[ \t]*$/m.test(md)) return md;
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const kept = [];
  let fence = "";
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; }
    if (fence || f || !/^:::[ \t]*columns[ \t]*$/.test(ln)) { kept.push(ln); continue; }
    const parts = [[]];
    let fence2 = "";
    let j = i + 1;
    for (; j < lines.length; j++) {
      const g = /^ {0,3}(`{3,}|~{3,})/.exec(lines[j]);
      if (g) { if (!fence2) fence2 = g[1][0]; else if (g[1][0] === fence2) fence2 = ""; }
      if (!fence2 && !g && /^:::[ \t]*$/.test(lines[j])) break;
      if (!fence2 && !g && /^---[ \t]*$/.test(lines[j])) parts.push([]);
      else parts.at(-1).push(lines[j]);
    }
    if (j >= lines.length) { kept.push(ln); continue; } // no closing :::, so it is plain text
    out.push(parts.map((p) => p.join("\n")).filter((p) => p.trim()));
    kept.push("", columnsToken(out.length - 1), "");
    i = j;
  }
  return kept.join("\n");
}

// The dialect on parsed DOM (safe to call once per fresh container)
const BADGES = "done todo doing blocked risk skip";
const BADGE_RE = new RegExp(`^(\\s*)\\[(${BADGES.replaceAll(" ", "|")})\\][ \\t]?`);
// A file reference is `path`, `path:12`, `path:12-30`, `path:12:3` (the column is ignored), `path#L12` or `path#L12-L20`. The path ends in an extension (`.ts`: a dot, a letter, up to 5 more
// letters or digits), or has no extension but a `/` and a line part (`src/Makefile:3`) or starts with `./` `../` `/` `~/`; so `and/or`, `origin/main`, `16/9` and `v1.2:3` are plain code.
// src/tui/markdown.ts fileRef is the same grammar: test/gui/fixtures/fileref-cases.json pins both
const REF_EXT = /\.[a-z][a-z0-9]{0,5}$/i;
const REF_ANCHOR = /^(?:~\/|\.{1,2}\/|\/)/;
const PATH_SHAPE = /^(?:~\/|\.{1,2}\/|\/)?(?:[\p{L}\p{M}\p{N}_@.+-]+\/)*[\p{L}\p{M}\p{N}_@.+-]+$/u;
const FILEREF_TAIL = /(?::(\d+)(?:-(\d+)|:\d+)?|#L(\d+)(?:-L(\d+))?)$/;
// A reference split for display, or null: `up` and `near` are the folders (`near`: the closest one), `base` the file name, `tail` the line part as written; `line` / `end` are numbers or null
function fileRefParts(text) {
  const s = text.trim();
  const m = FILEREF_TAIL.exec(s);
  const path = m ? s.slice(0, m.index) : s;
  if (!PATH_SHAPE.test(path) || !(REF_EXT.test(path) || REF_ANCHOR.test(path) || (m && path.includes("/")))) return null;
  const cut = path.lastIndexOf("/") + 1;
  const dir = path.slice(0, cut);
  const split = dir.slice(0, -1).lastIndexOf("/") + 1;
  const line = m ? Number(m[1] ?? m[3]) : 0;
  const end = m ? Number(m[2] ?? m[4] ?? 0) : 0;
  return { path, up: dir.slice(0, split), near: dir.slice(split), base: path.slice(cut), tail: m ? m[0] : "", line: line || null, end: end > line ? end : null };
}
function dialect(container, doc) {
  documentImages(container, doc);
  taskLists(container);
  stepsLists(container);
  inlineMarks(container);
  statusBadges(container);
  codeDecor(container, doc);
}

// `- [x]` items: the checkbox marked emits becomes a ☑ / ☐ glyph, done items are dimmed
function taskLists(container) {
  for (const box of container.querySelectorAll("input")) {
    const li = box.parentElement;
    if (li?.tagName !== "LI" || li.firstElementChild !== box && li.firstElementChild?.firstElementChild !== box) { box.remove(); continue; }
    const done = box.hasAttribute("checked");
    li.classList.add("task");
    li.classList.toggle("done", done);
    li.parentElement?.classList.add("tasks");
    box.replaceWith(el("span", { class: "task-box", role: "img", "aria-label": t(done ? "task_done" : "task_open"), text: done ? "☑" : "☐" }));
  }
  for (const box of container.querySelectorAll("li > p > input")) box.remove();
}

// `## Steps` / `## 手順` followed by an ordered list: a timeline
function stepsLists(container) {
  for (const h of container.querySelectorAll("h2")) {
    if (!/^(steps|手順)$/i.test((h.textContent ?? "").trim())) continue;
    for (let n = h.nextElementSibling; n && !/^H[1-6]$/.test(n.tagName); n = n.nextElementSibling) {
      if (n.tagName === "OL") { n.classList.add("steps"); break; }
    }
  }
}

// ==mark== in text (not in code or a diagram, not across other inline elements)
function inlineMarks(container) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest("pre, code, mark, svg") || !n.data.includes("==") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const n of nodes) {
    const parts = n.data.split(/(?<!=)==(?=[^\s=])([^=\n]*?[^\s=])==(?!=)/);
    if (parts.length < 3) continue;
    n.replaceWith(...parts.map((p, i) => (i % 2 ? el("mark", { text: p }) : p)));
  }
}

// [done] [todo] [doing] [blocked] [risk] [skip] at the start of a list item or table cell (or right after its bold title: `**Title** [done]`)
function statusBadges(container) {
  for (const host of container.querySelectorAll("li, td, th")) {
    let first = host.firstChild;
    if (first?.nodeType === Node.ELEMENT_NODE && first.tagName === "P") first = first.firstChild;
    let anchor = null; // the node the badge goes after (null: the start)
    if (first?.nodeType === Node.ELEMENT_NODE && first.tagName === "STRONG") { anchor = first; first = first.nextSibling; }
    while (first?.nodeType === Node.TEXT_NODE) {
      const m = BADGE_RE.exec(first.data);
      if (!m || (anchor && !m[1])) break;
      first.data = first.data.slice(m[0].length);
      const badge = el("span", { class: `badge ${m[2]}`, text: m[2] });
      if (anchor) first.before(" ", badge, " "); else first.before(badge, " ");
      anchor = null;
    }
  }
}

// Code blocks: a `title="…"` tab (text only); inline code that names a repository file becomes a copy chip
function codeDecor(container, doc) {
  for (const pre of container.querySelectorAll("pre[data-title]")) {
    const wrap = el("div", { class: "codefile" }, el("div", { class: "codefile-tab", text: pre.getAttribute("data-title") }));
    pre.before(wrap);
    wrap.append(pre);
  }
  for (const c of container.querySelectorAll("code")) {
    const r = c.closest("pre") || c.classList.contains("cbadge") ? null : fileRefParts(c.textContent ?? "");
    if (!r) continue;
    c.classList.add("cbadge", "fileref");
    c.tabIndex = 0;
    shortRef(c, r, doc);
  }
}

// A file reference as a short chip: the file name and the line stand out, the closest folder is muted, the folders above it are hidden by CSS
// (the text stays in the DOM: the copy, the title and the preserve tests read the full path). With a line, a button next to it opens the code
function shortRef(code, r, doc) {
  const text = code.textContent ?? "";
  if (text !== text.trim() || !r.base) return;
  code.classList.add("short");
  code.title = text;
  code.replaceChildren(...[
    r.up && el("span", { class: "fr-up", text: r.up }),
    r.near && el("span", { class: "fr-dir", text: r.near }),
    el("span", { class: "fr-base", text: r.base }),
    r.tail && el("span", { class: "fr-line", text: r.tail }),
  ].filter(Boolean));
  // Only a document of a real decision has a working directory to read from (not the plan drawer); a heading or summary is a click target of its own.
  // The button carries what it needs (cloneNode copies it into the unknowns row and the assumptions box); one handler on the document serves them all
  if (r.line && doc?.id && !isPlanId(doc.id) && doc.session?.cwd && !code.closest("h1, h2, h3, h4, h5, h6, summary, a, button")) {
    const label = t("src_show", { path: text });
    code.after(el("button", { type: "button", class: "fr-toggle", tabindex: "-1", "aria-expanded": "false", "aria-label": label, title: label, "data-decision": doc.id, "data-path": r.path, "data-line": String(r.line), "data-end": r.end ? String(r.end) : null, "data-ref": text }, chevron()));
  } else if (isMdRef(r) && doc?.id && !doc.noMdPeek && !code.closest("h1, h2, h3, h4, h5, h6, summary, a, button")) {
    code.after(mdPeekButton(r.path, doc));
  }
}

document.addEventListener("click", (e) => {
  const btn = e.target instanceof Element ? e.target.closest(".fr-toggle") : null;
  if (btn) (btn.dataset.md ? toggleMarkdown(btn) : toggleSource(btn));
});

// The chevron of the ▸ button, drawn (not a font glyph, which comes out tiny); CSS turns it down when the snippet is open
function chevron() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 12 12", width: "13", height: "13", class: "fr-chev", "aria-hidden": "true", focusable: "false" })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, "path");
  for (const [k, v] of Object.entries({ d: "M4 1.5 8.5 6 4 10.5", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })) path.setAttribute(k, v);
  svg.append(path);
  return svg;
}

const openSnips = new WeakMap(); // button -> the snippet it opened

// Open or close the lines around the reference, under the paragraph / list item / table cell that holds the button
async function toggleSource(btn) {
  const open = openSnips.get(btn);
  if (open) {
    open.remove();
    openSnips.delete(btn);
    btn.setAttribute("aria-expanded", "false");
    return;
  }
  const snip = el("div", { class: "src-snip", role: "group", "aria-label": btn.dataset.ref ?? "", text: t("src_loading") });
  const host = btn.closest("p, li, td, th, dd");
  if (!host) btn.parentElement.after(snip); else if (host.tagName === "P") host.after(snip); else host.append(snip);
  openSnips.set(btn, snip);
  btn.setAttribute("aria-expanded", "true");
  try {
    const q = new URLSearchParams({ decision: btn.dataset.decision ?? "", path: btn.dataset.path ?? "", line: btn.dataset.line ?? "" });
    if (btn.dataset.end) q.set("end", btn.dataset.end);
    const res = await api(`/api/source?${q}`);
    if (openSnips.get(btn) === snip) snip.replaceChildren(...snippetView(res));
  } catch {
    if (openSnips.get(btn) === snip) { snip.classList.add("missing"); snip.textContent = t("src_missing"); }
  }
}

// ---- A Markdown file referenced from a footnote (or text): a folded box under it (docs/spec/markdown.md 2.12) ----

const isMdRef = (r) => !r.line && /\.md$/i.test(r.path);
const mdPeekButton = (path, doc) => {
  const label = t("md_show", { path });
  return el("button", { type: "button", class: "fr-toggle", tabindex: "-1", "aria-expanded": "false", "aria-label": label, title: label, "data-decision": doc.id, "data-md": path }, chevron());
};
// One fetch per file of a document (the closed footnote row and the opened box share it): `{ text }`, `{ outside }` (the folder it lies in, which is not
// among the readable ones yet: the 404 of the server names it) or `{ missing: true }`. Emptied when the readable folders change
const mdFiles = new Map();
function fetchMd(path, doc) {
  const url = imageUrl(path, doc);
  if (!url) return Promise.resolve({ missing: true });
  const key = `${doc.id}|${path}`;
  let p = mdFiles.get(key);
  if (!p) {
    mdFiles.set(key, (p = fetch(url, { credentials: "same-origin" }).then(async (r) => {
      if (r.ok) return { text: await r.text() };
      const j = r.status === 404 ? await r.json().catch(() => null) : null;
      return typeof j?.outside === "string" && j.outside ? { outside: j.outside } : { missing: true };
    }, () => ({ missing: true }))));
  }
  return p;
}
// The home directory (for `~` in a folder name), asked once from the folder picker's first listing; null when it cannot be told
let homeDirP = null;
const homeDir = () => (homeDirP ??= fetch("/api/dirs", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null), () => null).then((j) => (typeof j?.path === "string" ? j.path : null)));
const tildeHome = (p, home) => (home && p === home ? "~" : home && p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p);
// PUT the settings with `dir` added to the readable folders (the whole object, as the settings page does); the new settings are applied at once, so the open document is drawn again
async function allowDir(dir) {
  const get = await fetch("/api/settings", { credentials: "same-origin" });
  if (!get.ok) throw new Error(`HTTP ${get.status}`);
  const cur = await get.json();
  const files = { ...DEFAULT_SETTINGS.files, ...cur.files };
  const put = await fetch("/api/settings", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...cur, files: { ...files, dirs: [...files.dirs, dir] } }) });
  const body = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(body.error === "invalid folder" && body.reason ? t(`set_files_reason_${body.reason}`, { path: String(body.path ?? dir) }) : (body.error ?? `HTTP ${put.status}`));
  return body;
}
// The box of a file in a folder that may not be read yet: what is wrong, a button that allows the folder, and a link to the settings page
async function outsideBox(box, dir, again) {
  const home = await homeDir();
  const err = el("p", { class: "md-peek-err", role: "alert" });
  const allow = el("button", { type: "button", class: "md-peek-btn md-peek-allow" }, icon("folder-check"), el("span", { class: "btn-text", text: t("md_allow", { dir: tildeHome(dir, home) }) }));
  allow.addEventListener("click", async () => {
    allow.disabled = true;
    err.textContent = "";
    try {
      const prev = JSON.stringify(settings.files);
      applySettings(await allowDir(dir));
      if (JSON.stringify(settings.files) === prev) { mdFiles.clear(); again(); } // already allowed: nothing was redrawn, so read the file again here
    } catch (e) {
      err.textContent = String(e?.message ?? e);
      allow.disabled = false;
    }
  });
  const manage = el("a", { class: "md-peek-link", href: "/settings#files", target: "_blank", rel: "noopener" }, icon("settings"), el("span", { class: "btn-text", text: t("md_manage") }));
  box.classList.add("missing", "outside");
  box.replaceChildren(el("p", { class: "md-peek-note", text: t("md_outside") }), el("div", { class: "md-peek-actions" }, allow, manage), err);
}
// The first ATX heading outside code fences (else the first non-empty line), clipped, and the number of lines
function mdSummary(text) {
  let fence = "";
  let heading = "";
  let first = "";
  for (const ln of text.replace(/\r\n?/g, "\n").split("\n")) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; continue; }
    if (fence) continue;
    const h = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(ln);
    if (h) { heading = h[1]; break; }
    if (!first && ln.trim()) first = ln.trim();
  }
  const clipped = (heading || first).slice(0, 80);
  const lines = text === "" ? 0 : text.replace(/\n$/, "").split("\n").length;
  return { heading: clipped, lines };
}
// Relative image / HTML paths of a Markdown file mean "next to that file": made explicit before they reach imageUrl (the server's root checks still apply)
function mdRelativeImages(md, path) {
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  const join = (rel) => {
    const out = dir.split("/").filter(Boolean);
    for (const seg of rel.split("/")) {
      if (seg === "" || seg === ".") continue;
      if (seg === "..") { if (out.length && out.at(-1) !== "..") out.pop(); else if (!dir.startsWith("/")) out.push(".."); } else out.push(seg);
    }
    return (dir.startsWith("/") ? "/" : "") + out.join("/");
  };
  let fence = "";
  return md.replace(/\r\n?/g, "\n").split("\n").map((ln) => {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = ""; return ln; }
    if (fence) return ln;
    return ln.replace(/(!\[[^\]]*\]\(\s*)([^)\s]+)/g, (m, a, u) => (/^(?:[a-z][a-z0-9+.-]*:|\/|#|~)/i.test(u) ? m : a + join(u)));
  }).join("\n");
}
// Bare `/…/x.md` and `~/…/x.md` in a footnote definition become code, so they are handled like a path in backticks
function wrapMdPaths(text) {
  return text.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/(^|[\s（])((?:~\/|\/)(?:[\p{L}\p{M}\p{N}_@.+-]+\/)*[\p{L}\p{N}_@+-][\p{L}\p{M}\p{N}_@.+-]*\.md)(?![\p{L}\p{M}\p{N}_/.@+-])/gu, "$1`$2`"))).join("");
}

const openPeeks = new WeakMap(); // button -> the box it opened
async function toggleMarkdown(btn) {
  const open = openPeeks.get(btn);
  if (open) {
    open.remove();
    openPeeks.delete(btn);
    btn.setAttribute("aria-expanded", "false");
    return;
  }
  const path = btn.dataset.md ?? "";
  const doc = { id: btn.dataset.decision ?? "", noMdPeek: true }; // one level: no further › on a .md reference inside the box
  const box = el("div", { class: "md-peek", role: "group", "aria-label": path, text: t("src_loading") });
  const fnRow = btn.closest(".fn-def");
  if (fnRow) fnRow.after(box);
  else {
    const host = btn.closest("p, li, td, th, dd");
    if (!host) btn.parentElement.after(box); else if (host.tagName === "P") host.after(box); else host.append(box);
  }
  openPeeks.set(btn, box);
  btn.setAttribute("aria-expanded", "true");
  await fillPeek(btn, box, path, doc);
}
async function fillPeek(btn, box, path, doc) {
  const got = await fetchMd(path, doc);
  if (openPeeks.get(btn) !== box) return;
  if (got.outside) { await outsideBox(box, got.outside, () => fillPeek(btn, box, path, doc)); return; }
  if (got.missing) { box.classList.add("missing"); box.textContent = t("md_missing"); return; }
  const text = got.text;
  box.classList.remove("missing", "outside");
  const body = el("div", { class: "md-peek-body md" });
  const full = el("button", { type: "button", class: "md-peek-btn", text: t("frame_full"), onclick: () => openMdFull(path, body, btn) });
  const close = el("button", { type: "button", class: "md-peek-btn", text: t("frame_close"), onclick: () => { toggleMarkdown(btn); btn.focus({ preventScroll: true }); } });
  box.replaceChildren(el("div", { class: "md-peek-bar" }, el("span", { class: "md-peek-path", title: path, text: path }), full, close), body);
  setMarkdown(body, mdRelativeImages(text, path), doc);
  const fade = () => box.classList.toggle("overflows", body.scrollHeight - body.scrollTop - body.clientHeight > 2);
  body.addEventListener("scroll", fade, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(fade).observe(body);
  fade();
  await enhance(body).catch(() => {}); // Mermaid, highlighting
  fade();
}

// The rendered file at a readable width in the shared overlay (Esc closes it)
function openMdFull(path, body, opener) {
  opener.focus({ preventScroll: true });
  const copy = body.cloneNode(true);
  copy.classList.add("mdfull-body");
  const head = el("div", { class: "frame-bar" }, el("span", { class: "frame-title", title: path, text: path }), el("button", { class: "frame-btn", type: "button", text: t("frame_close"), onclick: closeOverlay }));
  openOverlay("mdfull", path, copy, { head });
}

// The head row (muted folder, bold file name, the lines) and the numbered lines; the referenced ones are marked. Text only
function snippetView(res) {
  const cut = res.path.lastIndexOf("/") + 1;
  const [a, b] = res.hit;
  const head = el("div", { class: "src-head" }, el("span", { class: "src-path" }, res.path.slice(0, cut), el("b", { text: res.path.slice(cut) })), el("span", { class: "src-range", text: a === b ? `L${a}` : `L${a}–${b}` }));
  const rows = res.lines.map((text, i) => {
    const n = res.start + i;
    return el("div", { class: n >= a && n <= b ? "src-row hit" : "src-row" }, el("span", { class: "src-n", text: String(n) }), el("span", { class: "src-t", text }));
  });
  return [head, el("div", { class: "src-lines" }, ...rows)];
}

// ```lang title="…" fences: marked drops everything after the language, so the renderer keeps the title on the <pre> (read by codeDecor)
if (window.marked?.use) {
  window.marked.use({
    renderer: {
      code(token) {
        const info = token.lang ?? "";
        const m = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')/.exec(info);
        if (!m) return false;
        const lang = /^[\w+#.-]+(?=\s|$)/.exec(info)?.[0] ?? "";
        const esc = token.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        return `<pre data-title="${escAttr(m[1] ?? m[2])}"><code${lang ? ` class="language-${escAttr(lang)}"` : ""}>${esc}\n</code></pre>\n`;
      },
    },
  });
}

// ---- Display helpers ----

// Plain text for headings (Markdown marks removed)
const plainMd = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[ \t]*#+[ \t]*/, "").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
const NONE_REASON_KEYS = { loop_guard: "none_loop_guard", plan_mode: "none_plan_mode", not_required: "none_not_required" };

// A title with its backticked spans in monospace (only for approvals; elsewhere the text stays as written)
const codeSpans = (text, cls, on) => (on ? text.split(/(`[^`]+`)/).filter(Boolean) : [text]).map((p) => (/^`[^`]+`$/.test(p) && on ? el("code", { class: cls, text: p.slice(1, -1) }) : p));

const isCheckpoint = (d) => d.kind === "checkpoint";
const hasExplanation = (d) => !!d.explanation && d.explanation.attached_via !== "none";

function cwdTail(d) {
  return d.session.cwd.split("/").filter(Boolean).pop() || d.session.cwd;
}

function titleOf(d) {
  const title = rawTitleOf(d);
  return d.kind === "approve_plan" ? plainMd(title) || t("plan_approval") : title;
}

function rawTitleOf(d) {
  let title = d.explanation?.title;
  if (!title && hasExplanation(d) && d.kind === "answer_question") title = parseFrontMatter(d.explanation.markdown).fm.title;
  if (title) return title;
  if (d.readonly) return d.title;
  if (isCheckpoint(d)) return `${t("checkpoint_title")} · ${d.session.title || cwdTail(d)}`;
  if (d.kind === "approve_plan") return /^#[ \t]+(.+?)[ \t]*$/m.exec(d.request.plan ?? "")?.[1] ?? t("plan_approval");
  return d.session.title || d.request.questions[0]?.question || t("question");
}

// A decision stopped on work only a human can do (auth, permissions...). explanation.type or the front matter type
function isBlocker(d) {
  const ex = d.explanation;
  if (!ex) return false;
  if (ex.type) return ex.type === "blocker";
  return d.kind === "answer_question" && hasExplanation(d) && parseFrontMatter(ex.markdown).fm.type === "blocker";
}

// A comprehension quiz: a question with no recommendation (explanation.type or the front matter type)
function isQuiz(d) {
  const ex = d.explanation;
  if (!ex) return false;
  if (ex.type) return ex.type === "quiz";
  return d.kind === "answer_question" && hasExplanation(d) && parseFrontMatter(ex.markdown).fm.type === "quiz";
}

// A plan carries them in explanation.reversibility / scope (the hook ran parsePlanImpact); when absent, read the plan's own
// "Scope and reversibility" lines (same pattern as parsePlanImpact in src/hook/explain.ts)
function planImpactOf(d) {
  const plan = d.kind === "approve_plan" ? String(d.request?.plan ?? "") : "";
  const out = {};
  for (const line of plan.split(/\r?\n/)) {
    const m = /^\s*(?:[-*+]\s+)?\**(reversibility|可逆性|scope|影響範囲)\**\s*[:：]\s*\**`?([A-Za-z]+)`?\**/i.exec(line);
    if (!m) continue;
    const key = /^(reversibility|可逆性)$/i.test(m[1]) ? "reversibility" : "scope";
    const val = m[2].toLowerCase();
    if (out[key] === undefined && (key === "reversibility" ? ["reversible", "costly", "irreversible"] : ["file", "repo", "machine", "external"]).includes(val)) out[key] = val;
  }
  return out;
}

function reversibilityOf(d) {
  const ex = d.explanation;
  if (ex?.reversibility) return ex.reversibility;
  if (d.kind === "approve_plan") return planImpactOf(d).reversibility;
  if (ex && d.kind === "answer_question" && hasExplanation(d)) return parseFrontMatter(ex.markdown).fm.reversibility;
  return undefined;
}

function scopeOf(d) {
  const ex = d.explanation;
  if (ex?.scope) return ex.scope;
  if (d.kind === "approve_plan") return planImpactOf(d).scope;
  if (ex && d.kind === "answer_question" && hasExplanation(d)) return parseFrontMatter(ex.markdown).fm.scope;
  return undefined;
}

function elapsed(iso) {
  const sec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (sec < 60) return t("elapsed_s", { n: sec });
  if (sec < 3600) return t("elapsed_m", { n: Math.floor(sec / 60) });
  if (sec < 86400) return t("elapsed_h", { n: Math.floor(sec / 3600) });
  return t("elapsed_d", { n: Math.floor(sec / 86400) });
}

function diffBlock(text) {
  const pre = el("pre", { class: "diff" });
  for (const line of text.split("\n")) {
    const cls = /^(diff |index |\+\+\+ |--- )/.test(line) ? "file" : line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "";
    pre.append(el("span", { class: cls, text: line + "\n" }));
  }
  return pre;
}

// Screen order: blockers, then questions and plans, then progress checkpoints (each group oldest first); the plan files come after all of them
const rank = (d) => (isCheckpoint(d) ? 2 : isBlocker(d) ? 0 : 1);
const pendingList = () =>
  [...decisions.values()].filter((d) => d.status === "pending").sort((a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at));

const kindLabel = (d) => (d.kind === "approve_plan" ? t("kind_plan") : isCheckpoint(d) ? t("checkpoint_kind") : t("kind_question"));

// Session state by id (GET /api/sessions, SSE session.updated): the idle note of a checkpoint reads it
const sessions = new Map();
const sessionIdle = (d) => sessions.get(d.session.session_id)?.state === "idle";
const idleNoteText = (d) => t(sessions.get(d.session.session_id)?.terminal ? "checkpoint_idle_terminal" : "checkpoint_idle");
function syncIdleNote(sid) {
  const d = decisions.get(shownId);
  if (!d || !isCheckpoint(d) || d.session.session_id !== sid) return;
  const note = document.querySelector("#decision .cp-idle");
  if (note) { note.hidden = !sessionIdle(d); note.textContent = idleNoteText(d); }
}

// ---- Toasts ----
// Stacked vertically right above the submit button in the right column (on top of the .actions edge), at most 3. Bottom right when nothing is shown
const toastBox = el("div", { class: "toasts", "aria-hidden": "true" }); // visual only: announcements go through the fixed live regions below
document.body.append(toastBox);
const TOAST_MAX = 3;
// Fixed live regions (index.html): never moved, so assistive tech keeps tracking them. Re-set after a short timeout (rAF is paused in hidden tabs) so an identical text is announced again
function announce(msg, urgent = false) {
  const r = $(urgent ? "live-urgent" : "live");
  r.textContent = "";
  setTimeout(() => { r.textContent = msg; }, 50);
}
function toast(msg, { kind = "", ms = 2000 } = {}) {
  announce(msg, kind === "lost");
  const box = el("div", { class: `toast ${kind}`.trim(), text: msg });
  toastBox.append(box);
  while (toastBox.children.length > TOAST_MAX) toastBox.firstElementChild.remove();
  setTimeout(() => box.remove(), ms);
}
function placeToasts() {
  const a = document.querySelector("#decision .actions");
  if (a) { if (toastBox.parentElement !== a) a.prepend(toastBox); } else if (toastBox.parentElement !== document.body) document.body.append(toastBox);
  toastBox.classList.toggle("floating", toastBox.parentElement === document.body);
}

const clip = (s, n = 40) => (s.length > n ? s.slice(0, n) + "…" : s);
const LOST_KEYS = { answer_lost: "lost_answer_lost", hook_disconnected: "lost_hook_disconnected", cancelled: "lost_cancelled", fallback: "lost_fallback" };
// A decision whose answer comes as a message from the ukagai mod (delivery "message"): its own words for what happened to it.
// `superseded` only for an answer that was not delivered (a newer plan, or the re-call time limit); a pending plan a newer one replaced is just cancelled
const MSG_LOST_REASONS = ["session_end", "expired", "undeliverable", "typed_in_terminal", "superseded", "withdrawn"];
const msgLostKey = (d) =>
  d.delivery === "message" && (d.status === "answer_lost" || (d.status === "cancelled" && d.status_reason !== "superseded")) && MSG_LOST_REASONS.includes(d.status_reason) ? `lost_${d.status_reason}` : null;
// When the status of a decision that is not shown changes
function notifyBackground(prev, d) {
  if (!prev || prev.status === d.status) return;
  if (isCheckpoint(d) && d.status === "cancelled") return; // superseded / expired / new prompt: removed silently
  const title = clip(titleOf(d));
  if (msgLostKey(d)) toast(t(msgLostKey(d), { title, note: d.delivery_note ?? "" }), { kind: "lost", ms: 4000 });
  else if (d.status === "cancelled" && prev.status === "pending") toast(t("cancelled_title", { title }), { kind: "lost", ms: 4000 });
  else if (LOST_KEYS[d.status]) toast(t(LOST_KEYS[d.status], { title }), { kind: "lost", ms: 4000 });
  else if (d.status === "answered") toast(isCheckpoint(d) ? (d.response?.kind === "continue" ? t("delivered_title", { title }) : t("checkpoint_sent")) : t("delivered_title", { title }), { kind: "soft" });
}

// ---- Ask panel (public/aside.js): what it needs to know about the shown item ----

// null while nothing is shown. A plan file card carries its session in `session_id`, a decision in `session.session_id`; sessionId null = nothing to ask (checkpoints are not asked about)
function asideContext() {
  const d = isPlanId(shownId) ? shownPlanPd() : decisions.get(shownId);
  if (!d || d.status !== "pending") return null;
  if (isCheckpoint(d)) return null;
  const plan = d.kind === "approve_plan";
  const sid = (d.readonly ? d.session_id : d.session?.session_id) || null;
  let options = [];
  let recommended = null;
  if (!plan) {
    options = (d.request.questions[0]?.options ?? []).map((o) => o.label);
    try { recommended = modelFor(d).v2?.cards.find((c) => c.recommended)?.option.label ?? null; } catch {}
    recommended ??= options.find((o) => SUFFIX_RE.test(o)) ?? null;
  }
  const repo = d.readonly ? (sessions.get(sid)?.cwd ? cwdName(sessions.get(sid).cwd) : t("aside_agent")) : repoOf(d);
  return { sessionId: sid, decisionId: d.id, title: titleOf(d), kind: plan ? "plan" : "question", repo, options, recommended };
}
const cwdName = (cwd) => WT_RE.exec(cwd)?.[1] ?? (cwd.split("/").filter(Boolean).pop() || cwd);
const aside = createAside({
  t, el, icon, api, toast, lang: currentLang,
  context: asideContext,
  setMarkdown: (container, md) => setMarkdown(container, md),
});

// ---- Pending button / title ----

// Pending button: at the right end of the header's first row. Park it in body before #head is rebuilt so it is not destroyed
const pendingBtn = $("pending-btn");
const pendingCount = $("pending-count");

// The Settings link sits in the same slot after it (floating at the top right while there is no header)
const settingsLink = $("settings-link");
const askBtn = $("ask-btn");
settingsLink.addEventListener("click", () => stashDrafts()); // typed text survives the page change (restored like after a rebuild reload)
function stashPending() {
  if (pendingBtn.parentElement !== document.body) document.body.prepend(pendingBtn);
  if (settingsLink.parentElement !== document.body) document.body.prepend(settingsLink);
  settingsLink.classList.add("floating");
  askBtn.hidden = true; // floating at the top right there is no room for it, and there is no item to ask about
}
function placePending() {
  const slot = document.querySelector("#head .hd-meta");
  if (slot) {
    if (pendingBtn.parentElement !== slot) slot.append(pendingBtn);
    if (settingsLink.parentElement !== slot || settingsLink.previousElementSibling !== pendingBtn) slot.append(settingsLink);
    settingsLink.classList.remove("floating");
    if (askBtn.parentElement !== slot || askBtn.nextElementSibling !== settingsLink) slot.insertBefore(askBtn, settingsLink);
  } else stashPending();
}

// The tab icon: the same mark as favicon.svg drawn with canvas primitives; with n >= 1 pending the square carries the count (cap "5+"),
// red when a blocker waits (like the title's waiting cue). Always on, independent of notify.title_badge. Redraws only when the key changes.
let faviconKey = "";
let faviconPng = null;
function updateFavicon(n, blocked) {
  const key = n <= 0 ? "0" : `${Math.min(n, 6)}${blocked ? "b" : ""}`;
  if (key === faviconKey) return;
  const link = document.getElementById("favicon");
  let cv, g;
  try { cv = document.createElement("canvas"); g = cv.getContext && cv.getContext("2d"); } catch { return; }
  if (!g || !link) return;
  faviconKey = key;
  // The static PNG fallback link would compete with the drawn icon: take it out while a count shows, put it back at 0
  const png = document.querySelector('link[rel=icon][type="image/png"]:not(#favicon)');
  if (png) { faviconPng = png; png.remove(); }
  if (n <= 0) {
    link.href = "/public/favicon.svg";
    link.type = "image/svg+xml";
    if (faviconPng) link.after(faviconPng);
    return;
  }
  cv.width = cv.height = 64;
  const bg = getComputedStyle(document.documentElement).getPropertyValue(blocked ? "--red" : "--accent").trim();
  g.fillStyle = bg || (blocked ? "#dc2626" : "#2563eb");
  g.beginPath(); g.roundRect(0, 0, 64, 64, 14); g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold ${n > 5 ? 38 : 50}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.fillText(n > 5 ? "5+" : String(n), 32, 35);
  const next = link.cloneNode();
  next.href = cv.toDataURL("image/png");
  next.type = "image/png"; // the drawn icon is a PNG data URL, not the SVG the link started as
  link.replaceWith(next); // a replaced element makes the browser refetch the icon
}

let announcedCount = 0;
let loaded = false; // set once the first loadAll() has filled the queue, so the initial load is not announced item by item
function renderHeader() {
  const n = itemIds().length;
  if (loaded && n > announcedCount) announce(t("announce_pending", { n }));
  announcedCount = n;
  pendingCount.textContent = String(n);
  // With one item only the shown one exists, so hide it. With auto-show off a waiting plan is only reachable through the drawer: keep the button
  pendingBtn.hidden = drawerIds().length < 2 && !(newPlans().length > queuedPlans().length); // a plan kept out of the queue (auto_show off, or no session yet) is reached through the drawer
  const blocked = pendingList().some(isBlocker);
  // title_badge only drops the (N) count; the "waiting" cue of a blocker stays
  document.title = n > 0 ? `${settings.notify.title_badge ? `(${n}) ` : ""}ukagai${blocked ? ` · ${t("title_waiting")}` : ""}` : "ukagai";
  updateFavicon(n, blocked);
}

// Header: repository / branch / worktree chips, reversibility, scope. branch is the only context field that may be rendered
const tildePath = (p) => p.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");

const WT_RE = /\/\.herdr\/worktrees\/([^/]+)\/([^/]+)/;
const repoOf = (d) => WT_RE.exec(d.session.cwd)?.[1] ?? cwdTail(d);
const worktreeOf = (d) => WT_RE.exec(d.session.cwd)?.[2];

// A stable accent per repository. The same algorithm is in src/tui/model.ts (repoSlot / repoAnsi), so a repo has the same colour in the GUI and the TUI:
// FNV-1a (32 bit) over the repo name (the working directory when there is none) -> slot = hash % 12 -> hue = (238 + slot * 27) % 360
// (the 12 hues skip 200-235, the UI accent blue). The TUI gives each slot the nearest ANSI colour (see SLOT_ANSI in model.ts).
// `plans/` is a neutral grey in both (no hue: --repo-sat 0%).
const repoSlot = (name) => {
  let h = 0x811c9dc5;
  for (const ch of name) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % 12;
};
const repoStyle = (d) => `--repo-hue:${(238 + repoSlot(repoOf(d)) * 27) % 360}`;

// Where the decision comes from, as one line: `ukagai ⎇ main ⧉ worktree` (the full working directory is the tooltip)
const whereText = (d) => [repoOf(d), d.context?.branch ? `⎇ ${d.context.branch}` : "", worktreeOf(d) ? `⧉ ${worktreeOf(d)}` : ""].filter(Boolean).join(" ");

// Drawer row: the repo first and bold, the rest dim
function whereLine(d) {
  const rest = whereText(d).slice(repoOf(d).length);
  return el("div", { class: "where", title: tildePath(d.session.cwd) }, el("span", { class: "repo-dot", style: repoStyle(d) }), el("b", { text: repoOf(d) }), rest);
}

// Row 2 of the header: `● repo ⎇ branch ⧉ worktree · scope · age` in one muted line (the full working directory is the tooltip).
// The dot carries the repo colour; the text stays one string so the ellipsis cuts from the end
function ctxWhere(d, ...extra) {
  const chip = (cls, ...kids) => el("span", { class: "chip " + cls }, ...kids);
  const scope = scopeOf(d);
  const line = el("span", { class: "chips hd-where" },
    el("span", { class: "chip repo", title: tildePath(d.session.cwd) }, el("span", { class: "repo-dot", style: repoStyle(d) }), repoOf(d)),
    d.context?.branch ? chip("branch", `⎇ ${d.context.branch}`) : null,
    worktreeOf(d) ? chip("worktree", `⧉ ${worktreeOf(d)}`) : null,
    scope ? chip("scope", scope) : null,
    el("span", { class: "chip age", "data-created": d.created_at, text: elapsed(d.created_at) }));
  for (const x of extra.filter(Boolean)) line.append(x);
  return line;
}

// The only box next to the title is the reversibility mark, and only when it is not "reversible"
function revBadge(d) {
  const rev = reversibilityOf(d);
  if (rev === "irreversible") return el("span", { class: "badge irreversible", text: t("irreversible") });
  if (rev === "costly") return el("span", { class: "badge costly", text: t("costly") });
  return null;
}

// First sentence of a recap (ends at 。！？!? or a full stop followed by a space); the whole text when there is no end mark
const firstSentence = (text) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return /^(.+?(?:[。！？!?]+|\.(?=\s|$)))/u.exec(flat)?.[1] ?? flat;
};

// A quiz question is several paragraphs (subject, why now, premise, then the question): the head shows only the last one
const lastParagraph = (q) => q.split(/\n[ \t]*\n/).filter((p) => p.trim() !== "").at(-1)?.trim() ?? q;

// The header (full width, above both columns) is two rows. Row 1: the title (the only large text; 1-2 lines ending in …, click or `.` shows all) and the
// reversibility mark when it is costly / irreversible. Row 2: the context line (origin · scope · age, plus the band of a blocker / quiz and the pending pill).
// What used to sit below the title (goal row, checkpoint note, headline, condition) is the top of the left column: see renderBodyTop
function renderHead(d) {
  const head = $("head");
  stashPending();
  head.replaceChildren();
  head.hidden = !d;
  head.className = "hd";
  head.style.cssText = "";
  head.onclick = null;
  if (!d) return;
  head.style.cssText = repoStyle(d);
  const dr = draftOf(d);
  const title = titleOf(d);
  const blocker = isBlocker(d);
  const quiz = isQuiz(d);
  head.classList.toggle("blocker", blocker);
  head.classList.toggle("quiz", quiz);
  head.append(
    el("div", { class: "hd-title" },
      el("div", { class: "v2-title clampable", title: plainMd(title) }, ...codeSpans(title, "approval-cmd", isApproval(d))),
      revBadge(d)),
    el("div", { class: "hd-ctx" },
      blocker ? el("span", { class: "blocker-band", text: t("blocker_band") }) : null,
      quiz ? el("span", { class: "quiz-band", text: t("quiz_band") }) : null,
      ctxWhere(d, d.kind === "approve_plan" ? planMetaLine(d) : null),
      el("button", { class: "more-chip", type: "button", tabindex: "-1", hidden: true, onclick: () => toggleExpand(dr) }, t("show_all")),
      el("div", { class: "hd-meta" })));
  head.onclick = (e) => {
    if (e.target.closest(".v2-title")) toggleExpand(dr);
  };
  renderBodyTop(d);
  loadHistory(d);
  head.classList.toggle("expanded", !!dr.expanded);
  placePending();
}

// The top of the left column, in this order: the goal row, the checkpoint note, the headline (first sentence of the recommendation / the question / the plan
// question / the quiz question; a checkpoint draws none because its recap is the body), the condition line. renderLeft has already filled the column
function renderBodyTop(d) {
  const root = $("background");
  const dr = draftOf(d);
  const title = titleOf(d);
  let headline = null;
  if (isCheckpoint(d)) headline = null;
  else if (d.kind === "approve_plan") headline = el("div", { class: "headline plain clampable", text: t("plan_question") });
  else if (d.request.questions.length === 1 && isQuiz(d)) headline = el("div", { class: "headline plain quiz-q", text: lastParagraph(d.request.questions[0].question) });
  else if (d.request.questions.length === 1 && modelFor(d).v2) headline = modelFor(d).v2.headline ?? null;
  else if (!isApproval(d) && d.request.questions.length === 1 && title !== d.request.questions[0].question) headline = el("div", { class: "headline plain clampable", text: d.request.questions[0].question });
  if (headline) headline.onclick = () => toggleExpand(dr);
  const cond = d.kind === "answer_question" && d.request.questions.length === 1 ? modelFor(d).v2?.cond : null;
  for (const e of root.querySelectorAll(":scope > .hd-goal, :scope > .cp-optional, :scope > .headline, :scope > .hd-cond")) e.remove();
  root.prepend(...[
    isCheckpoint(d) ? el("div", { class: "cp-optional", text: t("checkpoint_optional") }) : null,
    headline,
    cond ? el("div", { class: "hd-cond clampable", title: cond }, el("span", { class: "cond-label", text: t("cond_label") }), " ", cond) : null,
  ].filter(Boolean));
  renderGoal(d);
}

// ---- Session history: the Goal row (top of the left column) and the panel (`s`) ----

// session_id -> { at, data } (fresh for 5 minutes) with `pending` while a refetch runs. Stale data is still data: the Goal row, `s` and the panel
// keep using it, and the TTL only decides whether loadHistory fetches again. A failed first fetch is not stored, so the next time the decision is shown retries
const HISTORY_TTL_MS = 5 * 60 * 1000;
const histories = new Map();
const oneLine = (s) => s.replace(/\s+/g, " ").trim();

function historyOf(d) {
  const h = d ? histories.get(d.session.session_id) : null;
  return h?.data ?? null;
}
const historyFresh = (h) => !!h?.data && Date.now() - h.at < HISTORY_TTL_MS;

// Chronological list for the panel: the first instruction, then the recent ones. `recent` overlaps `first` when the session is short
// (same rule as historyItems in src/tui/history.ts)
// A reply typed into the terminal is an ordinary user record in the transcript: the checkpoint row below stands for it
const REPLY_PREFIX = "[ukagai] Reply to your progress recap:";
const isTypedReply = (e) => String(e?.text ?? "").startsWith(REPLY_PREFIX);
function historyItems(h, sid) {
  if (!h) return [];
  const rest = (h.first && h.recent.length >= h.total ? h.recent.slice(1) : h.recent).filter((e) => !isTypedReply(e));
  // The session's answered checkpoints (instruct / stop) sit among the instructions with a delivered mark; continue shows nothing
  const replies = [...decisions.values()]
    .filter((x) => isCheckpoint(x) && x.session.session_id === sid && x.status === "answered" && x.response && x.response.kind !== "continue")
    .map((x) => ({ first: false, at: x.response.decided_at, text: x.response.text || t("checkpoint_stop"), delivered: !!x.response.delivered_at }));
  // An approval answered with an instruction reads "Instructed: …"
  const instructed = [...decisions.values()]
    .filter((x) => x.kind === "approve_plan" && x.session.session_id === sid && x.response?.instruct)
    .map((x) => ({ first: false, at: x.response.decided_at, text: t("plan_instructed", { text: x.response.text }) })); // no delivered mark: the hook answers the waiting ExitPlanMode itself
  const later = [...rest.map((e) => ({ first: false, ...e })), ...replies, ...instructed].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return [...(h.first && !isTypedReply(h.first) ? [{ first: true, ...h.first }] : []), ...later];
}

// Lazy fetch when a decision is shown. One request per session (concurrent shows share it); failures are ignored
async function loadHistory(d) {
  const sid = d.session.session_id;
  const cur = histories.get(sid);
  if (cur?.pending || historyFresh(cur)) return;
  histories.set(sid, { ...cur, pending: true });
  try {
    const data = await api(`/api/decisions/${encodeURIComponent(d.id)}/history`);
    histories.set(sid, { at: Date.now(), data });
  } catch {
    if (cur?.data) histories.set(sid, cur); // keep the stale data; the next show retries
    else histories.delete(sid);
    return;
  }
  const shown = decisions.get(shownId);
  if (shown?.session.session_id === sid) { renderGoal(shown); syncHistoryHint(shown); }
  if (overlay?.kind === "history" && overlay.sid === sid) refreshHistory(sid);
}

// The goal row, first child of the left column: `Goal: <first instruction>` in dim text, one line, ending in … (CSS), with `· N instructions` when there
// are 2 or more. Without history the row is not drawn at all. The click handler is on the row itself
function renderGoal(d) {
  const root = $("background");
  root.querySelector(":scope > .hd-goal")?.remove();
  const h = historyOf(d);
  if (!d || !h?.first) return;
  const text = oneLine(h.first.text);
  if (!text) return;
  root.prepend(el("div", { class: "hd-goal", role: "button", tabindex: "-1", title: t("history_title"), onclick: () => openHistory(d) },
    el("span", { class: "goal-text" }, el("span", { class: "goal-label", text: t("goal").replace(/[:：]$/, "") }), ` ${text}`),
    h.total >= 2 ? el("span", { class: "goal-n", text: t("history_count", { n: h.total }) }) : null));
}

// `s History` in the hint line, shown while the history has more than one instruction (same condition as the TUI footer)
const hasHistoryHint = (d) => (historyOf(d)?.total ?? 0) > 1;
function syncHistoryHint(d) {
  for (const e of document.querySelectorAll("#decision .hs")) e.hidden = !hasHistoryHint(d);
}

function fillHistoryList(list, items) {
  list.replaceChildren();
  items.forEach((it, i) => {
    list.append(el("div", { class: "hist-row", "data-i": String(i), onclick: () => { overlay.sel = i; overlay.full = true; syncHistory(); } },
      el("span", { class: "hist-at", text: it.at ? t("history_ago", { t: elapsed(it.at) }) : "" }),
      el("span", { class: "hist-first", text: it.first ? t("history_first") : "" }),
      el("span", { class: "hist-text", text: oneLine(it.text) }),
      it.delivered === undefined ? null : el("span", { class: "hist-mark", text: t(it.delivered ? "history_delivered" : "history_undelivered") })));
  });
}

// The refetch of stale data returned while the panel is open: redraw the list in place, keeping the selection (and the full-text view)
function refreshHistory(sid) {
  const items = historyItems(histories.get(sid)?.data ?? null, sid);
  if (!items.length) return;
  overlay.items = items;
  overlay.sel = Math.min(overlay.sel, items.length - 1);
  fillHistoryList(overlay.listEl, items);
  syncHistory();
}

function openHistory(d) {
  const sid = d.session.session_id;
  const items = historyItems(historyOf(d), sid);
  loadHistory(d); // no-op while fresh; stale data is shown now and replaced when the fetch returns
  if (!items.length) return;
  const list = el("div", { class: "hist-list" });
  fillHistoryList(list, items);
  const full = el("pre", { class: "hist-full", hidden: true });
  const hint = el("div", { class: "overlay-hint" });
  openOverlay("history", t("history_title"), el("div", {}, list, full, hint), { sid, items, sel: 0, full: false, listEl: list, fullEl: full, hintEl: hint });
  syncHistory();
}

function syncHistory() {
  if (overlay?.kind !== "history") return;
  const { items, sel, full, listEl, fullEl, hintEl } = overlay;
  listEl.hidden = full;
  fullEl.hidden = !full;
  if (full) fullEl.textContent = items[sel].text;
  hintEl.textContent = t(full ? "history_full_hint" : "history_hint");
  for (const r of listEl.children) r.classList.toggle("sel", Number(r.dataset.i) === sel);
  listEl.children[sel]?.scrollIntoView({ block: "nearest" });
}

// ---- Plans: the files in ~/.claude/plans flow in like decisions ----

// A plan is an item next to the pending decisions. Its id is `plan:<file name>` (shownId may hold one). A plan is "new" while it is unread
// and was written in the last 24 h: only new plans are auto-shown and counted; the others are not shown anywhere (they stay on disk and in the API).
// One plan and its approval decision are one item: a pending approve_plan whose planFilePath names the file hides the plan row.
const plans = new Map(); // name -> PlanSummary (from GET /api/plans and SSE)
const planData = new Map(); // name -> { name, title, mtime, markdown, read, } (fetched when shown or new)
const PLAN_ID = "plan:";
const PLAN_NEW_MS = 24 * 3600 * 1000;
const isPlanId = (id) => typeof id === "string" && id.startsWith(PLAN_ID);
const planNameOf = (id) => id.slice(PLAN_ID.length);
const baseName = (p) => String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";
const isNewPlan = (p) => !p.read && Date.now() - Date.parse(p.mtime) < PLAN_NEW_MS;
const planFileOf = (d) => (d?.kind === "approve_plan" ? baseName(d.request?.planFilePath) : "");
const newPlans = () => {
  const paired = new Set(pendingList().map(planFileOf).filter(Boolean));
  return [...plans.values()].filter((p) => isNewPlan(p) && !paired.has(p.name)).sort((a, b) => b.mtime.localeCompare(a.mtime));
};
// Every item in order: pending decisions (oldest first), then new plans (newest first)
const isNewName = (name) => queuedPlans().some((x) => x.name === name);
// Settings `plans.auto_show = false`: new plan files stay out of the queue (shown, counted, cycled); the drawer still lists them
// Only a `ready` plan (the server: complete, session known, not working, no decision pending) is queued, shown automatically or counted; a plan still being
// written is listed in the drawer (labelled "Writing") and turns up in the queue when plan.updated says it is ready
const queuedPlans = () => (settings.plans.auto_show ? newPlans().filter((p) => p.ready) : []);
const itemIds = () => [...pendingList().map((d) => d.id), ...queuedPlans().map((p) => PLAN_ID + p.name)];
const drawerIds = () => [...pendingList().map((d) => d.id), ...newPlans().map((p) => PLAN_ID + p.name)];
const verOf = (d) => !!verView(d);
// The `< > Version` hint: always in the hint line, shown only when the plan has versions (they may arrive after the hint was drawn)
const verHint = (d) => el("span", { class: "vh", hidden: !verOf(d), text: `< > ${t("hint_versions")} · d ${t("hint_ver_old")} · ` });
const planPd = (data) => ({ id: PLAN_ID + data.name, kind: "approve_plan", readonly: true, status: "pending", title: data.title, mtime: data.mtime, request: { plan: data.markdown, planFilePath: data.name }, session_id: data.session_id });
const shownPlanPd = () => (isPlanId(shownId) && planData.has(planNameOf(shownId)) ? planPd(planData.get(planNameOf(shownId))) : null);
const ageText = (iso) => t("history_ago", { t: elapsed(iso) });
// The Instruct card needs a session that is known and not working (the agent could not take the text between prompt and stop)
const planCanInstruct = (pd) => !!pd.session_id && sessions.get(pd.session_id)?.state !== "working";
let shownCanInstruct = false;
const planStatsText = (p) => [count("plan_sections", p.sections), count("plan_lines", p.lines)].join(" · ");

async function fetchPlan(name) {
  return api(`/api/plans/${encodeURIComponent(name)}`);
}

// The shown plan's session started or stopped working: the Instruct card appears or goes away
function syncPlanInstruct(sid) {
  const pd = shownPlanPd();
  if (pd && pd.session_id === sid && planCanInstruct(pd) !== shownCanInstruct) renderAll();
}

// Fetch the body of a plan into planData. true when it is there
async function ensurePlanData(name) {
  if (planData.has(name)) return true;
  try { planData.set(name, await fetchPlan(name)); return true; } catch { return false; }
}

function markPlanRead(name) {
  const p = plans.get(name);
  if (!p || p.read) return;
  p.read = true;
  post(`/api/plans/${encodeURIComponent(name)}/read`, { mtime: p.mtime }).catch(() => {});
}

// Replace the whole list (page load, SSE reconnect). A shown plan whose file changed or vanished meanwhile is brought up to date
async function loadPlans(data) {
  const list = Array.isArray(data?.plans) ? data.plans : [];
  const seen = new Set(list.map((p) => p.name));
  for (const name of [...plans.keys()]) if (!seen.has(name)) dropPlan(name);
  for (const p of list) await applyPlan(p);
  const first = queuedPlans()[0] ?? newPlans()[0]; // the one advance() shows; the rest load when shown
  if (first) await ensurePlanData(first.name);
}

// Take a plan summary in. A cached body that is stale is refetched when the plan is on screen (the returned promise) and dropped otherwise
function applyPlan(p) {
  plans.set(p.name, p);
  const cached = planData.get(p.name);
  if (!cached || (cached.mtime === p.mtime && cached.session_id === p.session_id)) return null;
  if (shownId === PLAN_ID + p.name) return refreshPlanData(p.name);
  planData.delete(p.name);
  return null;
}

function dropPlan(name) {
  plans.delete(name);
  planData.delete(name);
  planStates.delete(PLAN_ID + name);
  outlines.delete(PLAN_ID + name);
  dropComments(PLAN_ID + name);
  drafts.delete(PLAN_ID + name);
}

function onPlanRemoved(name) {
  dropPlan(name);
  if (shownId === PLAN_ID + name) { advance(); return; }
  refreshItems();
}

function onPlanUpdated(p) {
  if (applyPlan(p)) return;
  if (shownId == null && settings.plans.auto_show && isNewName(p.name)) {
    ensurePlanData(p.name).then((ok) => { if (ok && shownId == null && isNewName(p.name)) show(PLAN_ID + p.name); });
    return;
  }
  refreshItems();
}

// The header count and the drawer; the shown screen is untouched
function refreshItems() {
  renderHeader();
  renderList();
}

// The shown plan changed on disk: fetch it and re-render in place (scroll kept); planOutline carries the open / read state over to the new text
async function refreshPlanData(name) {
  let data;
  try { data = await fetchPlan(name); } catch { return; }
  const old = planData.get(name);
  planData.set(name, data);
  if (shownId !== PLAN_ID + name) return;
  refreshShownVersions();
  if (old?.markdown === data.markdown && old?.session_id === data.session_id) return; // only the mtime moved: nothing to redraw (the age text keeps ticking)
  const keep = $("background").scrollTop;
  const keepRight = $("decision").scrollTop;
  renderAll();
  $("background").scrollTop = keep;
  $("decision").scrollTop = keepRight;
}

// ---- The plan screen (read only) ----

function renderPlanHead(pd) {
  const head = $("head");
  stashPending();
  head.replaceChildren();
  head.hidden = false;
  head.className = "hd";
  head.style.cssText = "--repo-hue:0;--repo-sat:0%";
  head.onclick = null;
  const cap = t("plan_kind").replace(/^./, (c) => c.toUpperCase());
  head.append(
    el("div", { class: "hd-title" }, el("div", { class: "v2-title", title: pd.title, text: pd.title })),
    el("div", { class: "hd-ctx" },
      el("span", { class: "chips hd-where" },
        el("span", { class: "chip repo", title: "plans/" }, el("span", { class: "repo-dot" }), "plans/"),
        el("span", { class: "chip" }, cap),
        el("span", { class: "chip age", "data-created": pd.mtime, "data-tpl": "plan_updated_ago", text: t("plan_updated_ago", { age: ageText(pd.mtime) }) }),
        planMetaLine(pd)),
      el("div", { class: "hd-meta" })));
  placePending();
}

// Right column of a plan file: the Instruct card (when the session is known) and one text action, `Done reading`.
// A long plan starts in the plan zone (the sections in the left column); a short one starts on the card
function renderPlanRight(pd) {
  document.body.append(toastBox);
  const right = $("decision");
  right.classList.remove("split", "zone-on");
  $("background").classList.remove("zone-on");
  const wasTyping = document.activeElement?.id === "instruct";
  document.activeElement?.blur?.();
  right.replaceChildren();
  const outline = planOutline(pd);
  const dr = draftOf(pd);
  const canInstruct = planCanInstruct(pd);
  shownCanInstruct = canInstruct;
  const zoneNow = () => (outline ? planState(pd, outline).zone : "opts");
  if (outline && !canInstruct) planState(pd, outline).zone = "plan"; // nothing to the right
  // The box takes the focus when the card is first shown on a short plan (it is the only thing to act on) and keeps it across a live update
  const focusBox = canInstruct && ((wasTyping && zoneNow() === "opts") || (dr.cursor == null && !outline));
  if (canInstruct) dr.cursor = 0;
  let box = null;
  ui = {
    kind: "planview", toc: !!outline, canInstruct, hasOptions: canInstruct,
    openInstruct() { if (!canInstruct) return; ui.onInstructFocus(); box.ta.focus(); },
    onInstructFocus() { if (outline && zoneNow() !== "opts") { planState(pd, outline).zone = "opts"; syncPlan(pd); setHint(planViewHint(pd, outline, canInstruct)); } box.card.classList.add("cursor"); },
    applyZone() {
      const on = zoneNow() === "opts";
      setHint(planViewHint(pd, outline, canInstruct));
      box?.card.classList.toggle("cursor", on);
      if (on) syncTyping(box?.ta, true); else if (document.activeElement?.id === "instruct") document.activeElement.blur();
    },
  };
  const actions = el("div", { class: "actions" });
  if (canInstruct) {
    box = instructCard(dr, (text, comments) => sendPlanInstruct(pd, dr, text, comments), pd);
    actions.append(box.card);
  }
  actions.append(el("div", { class: "done-reading", role: "button", tabindex: "-1", onclick: doneReading },
    el("span", { text: t("plan_done_reading") }), el("kbd", { text: "Esc" })));
  if (!canInstruct) actions.append(el("div", { class: "plan-unread", id: "plan-no-session", text: t(pd.session_id ? "plan_agent_working" : "plan_no_session") }));
  right.append(actions);
  setHint(planViewHint(pd, outline, canInstruct));
  placeToasts();
  if (outline) syncPlan(pd);
  if (canInstruct) {
    box.card.classList.toggle("cursor", zoneNow() === "opts");
    if (focusBox) syncTyping(box.ta, true);
  }
}

function planViewHint(pd, outline, canInstruct) {
  const zone = outline ? `${t(!canInstruct ? "hint_zone_plan_only" : planZone(pd) === "plan" ? "hint_zone_plan" : "hint_zone_opts")} · ` : "";
  return el("div", { class: "hint" }, zone, verHint(pd), `Esc ${t("plan_done_reading")} · ${canInstruct ? `i ${t("hint_instruct_box")} · m ${t("hint_comment")} · ` : ""}Tab ${t("hint_next")} · a ${t("hint_ask")} · , ${t("hint_settings")}`);
}

// Esc / the text: mark the plan read (unless it already is), then the next item or the idle screen
function doneReading() {
  if (!isPlanId(shownId)) return;
  markPlanRead(planNameOf(shownId));
  advance();
}

function planViewKey(ev) {
  const key = logicalKey(ev);
  const pd = shownPlanPd();
  if (!pd) return;
  if (ev.target instanceof HTMLTextAreaElement) { // typing an instruction: Esc leaves the box keeping the text, ↑ ↓ ← in an empty box leave it too
    if (key === "Escape" || ((key === "ArrowUp" || key === "ArrowDown") && ev.target.value === "")) { ev.preventDefault(); ev.target.blur(); }
    else if (key === "ArrowLeft" && ev.target.value === "" && planOutline(pd)) { ev.preventDefault(); setPlanZone(pd, "plan"); }
    return;
  }
  ev.preventDefault();
  if (key === "Escape") { doneReading(); return; }
  if (key === "i") { if (planCanInstruct(pd)) ui?.openInstruct?.(); else toast(t(pd.session_id ? "plan_agent_working" : "plan_no_session")); return; }
  if (zoneKey(pd, key, ev)) return;
  if (key === "Enter" && ui?.canInstruct && planZone(pd) === "opts") ui.openInstruct();
}

// The zone keys of a long plan. ← / h = the plan zone (the sections in the left column), → / l = the options zone (the right column).
// In the plan zone ↑ ↓ (j k) move the section selection, Enter / Space fold the section, Home End (gg G) go to the first / last, o opens / closes all.
// true when the key was one of them
function zoneKey(d, key, ev) {
  const o = planOutline(d);
  if (!o) return false;
  if (key === "ArrowLeft" || key === "h") { ev.preventDefault(); setPlanZone(d, "plan"); return true; }
  if (key === "ArrowRight" || key === "l") { ev.preventDefault(); setPlanZone(d, "opts"); return true; }
  if (planZone(d) !== "plan") return false;
  const st = planState(d, o);
  const now = Date.now();
  const gg = key === "g" && now - lastG < 1000;
  lastG = key === "g" && !gg ? now : 0;
  let go;
  if (key === "ArrowUp" || key === "k") go = () => planMoveCursor(d, -1);
  else if (key === "ArrowDown" || key === "j") go = () => planMoveCursor(d, 1);
  else if (gg || key === "Home") go = () => planMoveCursor(d, -o.entries.length);
  else if (key === "G" || key === "End") go = () => planMoveCursor(d, o.entries.length);
  else if (key === "Enter" || key === " ") go = () => (st.open.has(st.cur) ? planSetOpen(d, st.cur, false) : planReveal(d, st.cur));
  else if (key === "o") go = () => planToggleAll(d);
  else return false;
  ev.preventDefault();
  ev.target?.blur?.();
  go();
  return true;
}

// ---- Drawer ----

let drawerIdx = 0;

function focusDrawerRow() {
  const rows = $("pending-list").querySelectorAll(".row");
  drawerIdx = clamp(drawerIdx, rows.length);
  rows[drawerIdx]?.focus();
}

function setDrawer(open) {
  if (open) drawerIdx = Math.max(0, drawerIds().indexOf(shownId));
  else if (drawerOpen()) document.activeElement?.blur?.();
  $("drawer").classList.toggle("open", open);
  $("drawer").inert = !open;
  setBackgroundInert(open);
  $("backdrop").hidden = !open;
  pendingBtn.setAttribute("aria-expanded", String(open));
  if (!open && document.activeElement === pendingBtn) pendingBtn.blur(); // keep Enter from being swallowed by the pending button
  if (open) focusDrawerRow();
}

const drawerOpen = () => $("drawer").classList.contains("open");

// While the drawer or an overlay is open, everything behind it is inert (no focus, hidden from assistive tech)
function setBackgroundInert(on) {
  for (const id of ["head", "main", "foot", "empty", "pending-btn"]) $(id).inert = on;
}

function renderList() {
  const list = $("pending-list");
  list.replaceChildren();
  for (const d of pendingList()) {
    const meta = el("div", { class: "meta" },
      el("span", { text: kindLabel(d) }),
      el("span", { class: "age", "data-created": d.created_at, text: elapsed(d.created_at) }));
    // At most one dim mark per row: ● waiting for you, (no explanation), ▸ shown
    if (isBlocker(d)) meta.append(el("span", { class: "mark blocker", title: t("badge_action"), text: "●" }));
    else if (d.kind === "answer_question" && !hasExplanation(d)) meta.append(el("span", { class: "mark", text: `(${t("badge_no_explanation").toLowerCase()})` }));
    else if (d.id === shownId) meta.append(el("span", { class: "mark", title: t("badge_shown"), text: "▸" }));
    const row = el("button", {
      class: "row" + (d.id === shownId ? " current" : ""),
      type: "button",
      onclick: () => { show(d.id); setDrawer(false); },
    }, el("div", { class: "title", text: titleOf(d) }), whereLine(d), meta);
    list.append(el("li", {}, row));
  }
  for (const p of newPlans()) {
    const id = PLAN_ID + p.name;
    const meta = el("div", { class: "meta" },
      el("span", { text: t("plan_kind") }),
      el("span", { class: "age", "data-created": p.mtime, "data-tpl": "plan_row_age", text: ageText(p.mtime) }),
      el("span", { text: planStatsText(p) }),
      p.ready
        ? el("span", { class: "mark", title: id === shownId ? t("badge_shown") : "", text: id === shownId ? "▸" : "●" })
        : el("span", { class: "mark writing", text: t("plan_writing") }));
    list.append(el("li", {}, el("button", { class: "row plan-row" + (id === shownId ? " current" : ""), type: "button", "data-name": p.name, onclick: () => { show(id); setDrawer(false); } },
      el("div", { class: "title", text: p.title }), meta)));
  }
  if (!list.children.length) list.append(el("li", { class: "muted", text: t("no_pending") }));
  else if (drawerOpen()) focusDrawerRow();
}

// ---- Right column: decision ----

// A blocker's three fixed labels are shown in the display language whichever language they arrived in; the value is sent as written
function blockerShown(d, it) {
  if (!isBlocker(d)) return it.label;
  const key = ["done", "skip", "stop"].find((k) => BLOCKER_LABELS[k].some((n) => sameLabel(it.value, n)));
  return key ? BLOCKER_SHOWN[currentLang()][key] : it.label;
}

function draftOf(d) {
  let dr = drafts.get(d.id);
  if (!dr) {
    drafts.set(d.id, (dr = { sel: new Map(), free: new Map(), rejecting: false, reason: "", instruct: "", cursor: null, comments: loadComments(d.id) }));
    const kept = restored[d.id]; // typed text kept across a reload for a new build
    if (kept) {
      for (const [qi, f] of Object.entries(kept.free ?? {})) dr.free.set(Number(qi), { on: !!f.on, text: String(f.text ?? "") });
      if (kept.reason) { dr.reason = kept.reason; dr.rejecting = true; }
      delete restored[d.id];
    }
  }
  return dr;
}

// A new build of app.js reloads the page. Free text being typed survives in sessionStorage (this tab only) and is put back after the reload
const DRAFT_KEY = "ukagai.drafts";
const restored = (() => {
  try { const v = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "{}"); sessionStorage.removeItem(DRAFT_KEY); return v && typeof v === "object" ? v : {}; } catch { return {}; }
})();
function stashDrafts() {
  const out = {};
  for (const [id, dr] of drafts) {
    const free = {};
    for (const [qi, f] of dr.free) if (f.text.trim()) free[qi] = { on: f.on, text: f.text };
    if (Object.keys(free).length || dr.reason.trim()) out[id] = { free, reason: dr.reason };
  }
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(out)); } catch {}
}
let reloading = false;
async function checkBuild() {
  if (reloading || BUILD === "?") return;
  try {
    const { build } = await api("/api/config");
    if (build && build !== "?" && build !== BUILD) { reloading = true; stashDrafts(); location.reload(); }
  } catch {}
}

const STATUS_KEYS = {
  answer_submitted: "status_submitting",
  answered: "status_answered",
  answer_lost: "status_answer_lost",
  hook_disconnected: "status_hook_disconnected",
  fallback: "status_fallback",
  cancelled: "status_cancelled",
};
const MSG_STATUS_KEYS = { answer_submitted: "status_message_queued", answered: "status_message_delivered", fallback: "status_fallback_message" };
// The status line of a decision (null: none). A message-delivery decision says when the answer will reach the agent, and why it is held up
function statusLine(d) {
  // The plan went through without auto mode: the waiting hook's ack or ExitPlanMode's PostToolUse used its grant without switching
  if (d.delivery_flag === "auto_not_applied") return t("note_auto_not_applied");
  if (d.delivery === "message") {
    const lost = msgLostKey(d);
    if (lost) return t(lost, { title: clip(titleOf(d)), note: d.delivery_note ?? "" });
    const live = d.status === "pending" || d.status === "answer_submitted";
    if (live && d.delivery_flag === "no_agent") return t("note_no_agent");
    if (MSG_STATUS_KEYS[d.status]) {
      const text = t(MSG_STATUS_KEYS[d.status]);
      return d.status === "answer_submitted" && d.delivery_note ? `${text} — ${t("note_drop", { note: d.delivery_note })}` : text;
    }
  }
  return STATUS_KEYS[d.status] ? t(STATUS_KEYS[d.status]) : null;
}
const statusText = (d, fallbackKey) => statusLine(d) ?? t(fallbackKey);
// An answered checkpoint was sent, not delivered: its text reaches the agent later (the delivered toast follows)
const answeredText = (d, fallbackKey) => (d.response?.instruct ? t("plan_instructed", { text: clip(d.response.text ?? "") }) : isCheckpoint(d) && d.status === "answered" && d.response?.kind !== "continue" ? t("checkpoint_sent") : statusText(d, fallbackKey));

async function send(d, body) {
  document.querySelectorAll("#decision button").forEach((b) => (b.disabled = true));
  const comments = draftOf(d).comments;
  if (d.kind === "answer_question" && comments.length && !body.comments) body = { ...body, comments }; // every way of answering a question carries the comments
  try {
    const updated = await post(`/api/decisions/${d.id}/answer`, body);
    decisions.set(updated.id, updated);
    dropComments(d.id);
    if (shownId === d.id) {
      toast(answeredText(updated, "sent"));
      advance();
    } else {
      refreshItems();
    }
  } catch (e) {
    if (e.message === "too_long" && e.body) showBanner(t("cmt_too_long", { length: e.body.length, max: e.body.max }));
    else if (e.message !== "unauthorized") showBanner(t("send_failed", { message: e.message }));
    if (shownId === d.id) renderRight(decisions.get(d.id));
  }
}

// A raw option that has no row in the explanation table: strip the (Recommended) suffix and show a recommended badge. The answer value stays the original label
// A quiz option is shown exactly as given: no recommended badge, no preferred start position, the label untouched
// `preview` (AskUserQuestion's optional monospace text) is shown as plain text, and only when it is a string
const previewOf = (o) => (typeof o?.preview === "string" && o.preview.trim() ? o.preview : null);
const quizItem = (o) => ({ label: o.label, value: o.label, lines: o.description ? [{ text: o.description }] : [], badge: false, pref: false, preview: previewOf(o) });
const rawItem = (o) => ({ label: stripSuffix(o.label), value: o.label, lines: o.description ? [{ text: o.description }] : [], badge: SUFFIX_RE.test(o.label), pref: SUFFIX_RE.test(o.label), preview: previewOf(o) });

const clamp = (i, n) => Math.max(0, Math.min(n - 1, i));

async function copyCode(pre) {
  try {
    await navigator.clipboard.writeText((pre.textContent ?? "").replace(/\n$/, ""));
    toast(t("copied"));
  } catch {
    toast(t("copy_failed"));
  }
}

// Scroll the cards area (only it, never the page or the top part) so that the card is fully in view
function revealCard(card) {
  const box = card?.closest(".q-cards");
  if (!box) return;
  const c = card.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (c.top < b.top + 2) box.scrollTop += c.top - b.top - 4;
  else if (c.bottom > b.bottom - 2) box.scrollTop += c.bottom - b.bottom + 4;
}

// Folding of long text: the headline and the card bodies are 2 lines (the card under the cursor shows everything).
// One text button in the header (shown only when something is folded) and `.` toggle everything; the state is per decision
function setExpanded(dr) {
  for (const root of [$("decision"), $("head"), $("background")]) root.classList.toggle("expanded", !!dr.expanded);
  const chip = document.querySelector("#head .more-chip");
  if (chip) chip.textContent = dr.expanded ? t("collapse") : t("show_all");
}
function toggleExpand(dr) {
  dr.expanded = !dr.expanded;
  setExpanded(dr);
  updateMore(dr);
  revealCard($("decision").querySelector(".opt.cursor"));
}
// Show the "Show all" button only when something is folded (or while expanded, so that it can fold again)
function updateMore(dr) {
  const chip = document.querySelector("#head .more-chip");
  if (!chip) return;
  if (dr?.expanded) { chip.hidden = false; return; }
  chip.hidden = ![...document.querySelectorAll("#head .clampable, #background .clampable, #decision .clampable")].some((c) => c.scrollHeight > c.clientHeight + 1);
}
function markClamps(root, dr) {
  setExpanded(dr);
  updateMore(dr);
}

function renderRight(d) {
  document.body.append(toastBox); // park it so replaceChildren does not remove it
  renderRightBody(d);
  placeToasts();
}

window.addEventListener("resize", () => {
  const d = decisions.get(shownId);
  if (d) updateMore(draftOf(d));
  refreshWide();
});

// ---- Weight (Enter twice) ----

function syncConfirm(dr) {
  const bar = document.querySelector("#decision .confirm-bar");
  if (bar) bar.hidden = !dr.confirmKey;
  for (const e of document.querySelectorAll("#decision .confirm-inline")) e.hidden = e.dataset.key !== dr.confirmKey;
  document.querySelector("#decision .btn.primary")?.classList.toggle("confirming", !!dr.confirmKey);
}
function clearConfirm(dr) {
  clearTimeout(dr.confirmTimer);
  dr.confirmKey = null;
  syncConfirm(dr);
}
function armConfirm(d, dr, key) {
  clearTimeout(dr.confirmTimer);
  dr.confirmKey = key;
  dr.confirmTimer = setTimeout(() => { dr.confirmKey = null; if (shownId === d.id) syncConfirm(dr); }, CONFIRM_MS);
  syncConfirm(dr);
}

// Send an answer at once. A weighty one (irreversible, or a chosen option that cannot be undone) needs Enter twice within 3 seconds first
function attempt(d, dr, key, body, weighty) {
  if (weighty && dr.confirmKey !== key) { armConfirm(d, dr, key); return; }
  clearConfirm(dr);
  send(d, body);
}

const confirmBar = (dr) => el("div", { class: "confirm-bar", hidden: !dr.confirmKey, text: t("confirm_again") });

// Withdraw a message-delivery question without an answer: the first press arms, the second one within CONFIRM_MS sends
function withdraw(d, dr) {
  if (dr.confirmKey !== "withdraw") { armConfirm(d, dr, "withdraw"); return; }
  clearConfirm(dr);
  sendWithdraw(d);
}
async function sendWithdraw(d) {
  try {
    const updated = await post(`/api/decisions/${d.id}/withdraw`, {});
    decisions.set(updated.id, updated);
    dropComments(d.id);
    if (shownId === d.id) advance();
    else refreshItems();
  } catch (e) {
    if (e.message !== "unauthorized") showBanner(t("send_failed", { message: e.message }));
    if (shownId === d.id) renderRight(decisions.get(d.id));
  }
}

// ---- Tooltips (terms and footnotes), evidence jump, badge copy ----

const tip = el("div", { class: "tip", role: "tooltip", hidden: true });
document.body.append(tip);
let lastFn = null; // id of the footnote reference last hovered / focused
let fnCursor = -1;
let lastBadge = null;

function showTip(target) {
  const def = target.dataset.def;
  if (!def) return hideTip();
  tip.textContent = target.classList.contains("fn") ? `[${target.dataset.fn}] ${def}` : def;
  tip.hidden = false;
  const r = target.getBoundingClientRect();
  const w = Math.min(360, innerWidth - 16);
  tip.style.maxWidth = `${w}px`;
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left));
  tip.style.left = `${left}px`;
  const below = r.bottom + 8 + tip.offsetHeight < innerHeight || r.top < tip.offsetHeight + 12;
  tip.style.top = `${below ? r.bottom + 6 : r.top - tip.offsetHeight - 6}px`;
}
function hideTip() { tip.hidden = true; }
function tipTarget(e) { return e.target instanceof Element ? e.target.closest(".term[data-def], .fn[data-def]") : null; }
document.addEventListener("mouseover", (e) => {
  const x = tipTarget(e);
  if (x) { if (x.classList.contains("fn")) { lastFn = x.dataset.fn; fnCursor = -1; } showTip(x); } else hideTip();
  const b = e.target instanceof Element ? e.target.closest(".cbadge") : null;
  if (b) lastBadge = b;
});
document.addEventListener("focusin", (e) => {
  const x = tipTarget(e);
  if (x) { if (x.classList.contains("fn")) { lastFn = x.dataset.fn; fnCursor = -1; } showTip(x); } else hideTip();
  const b = e.target instanceof Element ? e.target.closest(".cbadge") : null;
  if (b) lastBadge = b;
});
document.addEventListener("focusout", hideTip);
document.addEventListener("click", (e) => {
  const x = e.target instanceof Element ? e.target.closest(".fn[data-fn]") : null;
  if (x && !x.closest(".fn-def")) { lastFn = x.dataset.fn; jumpEvidence(); return; }
  const b = e.target instanceof Element ? e.target.closest(".cbadge") : null;
  if (b) copyBadge(b);
});

// `e`: scroll the left column to the evidence of the footnote last hovered / focused (else the next one), flashing it for 1 second
function jumpEvidence() {
  const defs = [...document.querySelectorAll("#background .fn-def")];
  if (!defs.length) return;
  let target = lastFn == null ? null : defs.find((x) => x.dataset.fn === lastFn);
  if (!target) { fnCursor = (fnCursor + 1) % defs.length; target = defs[fnCursor]; }
  lastFn = null;
  target.scrollIntoView({ block: "center" });
  target.classList.add("flash");
  setTimeout(() => target.classList.remove("flash"), 1000);
}

async function copyBadge(badge) {
  const text = (badge ?? lastBadge ?? document.querySelector("#background .cbadge"))?.textContent ?? "";
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(t("badge_copied", { text: clip(text) }));
  } catch {
    toast(t("copy_failed"));
  }
}

// ---- Overlays: the term list (`?`) and the comparison table (`v`) ----

let overlay = null; // { kind, el, sel?, v2?, ui? }
function closeOverlay() {
  if (!overlay) return;
  const back = overlay.opener;
  if (document.fullscreenElement === overlay.el) document.exitFullscreen().catch(() => {});
  overlay.el.remove();
  overlay = null;
  if (!drawerOpen()) setBackgroundInert(false);
  reanchorSoon(); // comments made in the overlay get their badges (the text ranges are found again too: reanchor cleared them while the overlay was open)
  syncFrameMarks();
  if (back?.isConnected && back !== document.body && !back.matches("input, textarea")) back.focus({ preventScroll: true });
}
function openOverlay(kind, title, body, extra = {}) {
  closeOverlay();
  const opener = document.activeElement;
  const { head, ...rest } = extra; // `head` replaces the plain title row
  extra = rest;
  const card = el("div", { class: `overlay-card ${kind}`, tabindex: "-1" }, head ?? el("div", { class: "overlay-title" }, el("span", { text: title })), body);
  const root = el("div", { class: `overlay ${kind}`, role: "dialog", "aria-modal": "true", "aria-label": title, onclick: (e) => { if (e.target === root) closeOverlay(); } }, card);
  document.body.append(root);
  overlay = { kind, el: root, opener, ...extra };
  setBackgroundInert(true);
  card.focus({ preventScroll: true });
}

// A document image at full size: the shared overlay (background inert, Esc / a click closes, focus returns to the image button)
function openLightbox(button) {
  const thumb = button.querySelector("img");
  if (!thumb) return;
  const alt = thumb.getAttribute("alt") ?? "";
  button.focus({ preventScroll: true });
  const full = el("img", { class: "lightbox-img", src: thumb.getAttribute("src"), alt, draggable: "false", onclick: closeOverlay });
  const layer = el("div", { class: "rg-layer" });
  openOverlay("lightbox", alt || t("image"), el("div", { class: "lightbox-wrap" }, full, layer), { img: full, layer });
  full.addEventListener("load", paintLightbox);
  paintLightbox();
}
// An embedded HTML page at full size: the shared overlay, asked to be the browser's real full screen (the overlay itself fills the viewport when that is refused).
// A top bar carries the zoom controls; the frame's helper script (src/serve/frame-helper.ts) does the zooming and reports its size / zoom back
const clampZoom = (z) => Math.min(4, Math.max(0.1, z));
function openFrame(button) {
  const title = button.getAttribute("data-title") ?? "";
  const src = button.getAttribute("data-src");
  button.focus({ preventScroll: true });
  const frame = el("iframe", { class: "frame-full", ...frameAttrs, src, title });
  const zoomLabel = el("span", { class: "frame-zoom", text: "100%" });
  const btn = (label, fn) => el("button", { class: "frame-btn", type: "button", text: label, onclick: fn });
  const zoomControls = FRAME_SCRIPTS ? [zoomLabel,
    btn(t("frame_fit"), () => frameZoom("fit")), btn("100%", () => frameZoom(1)),
    btn(t("frame_zoom_out"), () => frameZoom(overlay.zoom / 1.25)), btn(t("frame_zoom_in"), () => frameZoom(overlay.zoom * 1.25))] : [];
  const head = el("div", { class: "frame-bar" },
    el("span", { class: "frame-title", text: title }), framePickButton("frame-btn frame-pick"), ...zoomControls,
    el("a", { class: "frame-btn", href: tabUrl(src), target: "_blank", rel: "noopener", text: t("frame_newtab") }),
    btn(t("frame_close"), closeOverlay));
  openOverlay("frame", title, frame, { head, frame, zoom: 1, zoomLabel });
  frame.addEventListener("load", () => frameLoaded(frame));
  overlay.el.requestFullscreen?.()?.catch?.(() => {});
}
function frameZoom(v) {
  const w = overlay?.kind === "frame" ? overlay.frame.contentWindow : null;
  if (!w) return;
  w.postMessage(v === "fit" ? { ukagai: "fit" } : { ukagai: "zoom", value: clampZoom(v) }, "*");
}
function frameKey(key) {
  if (key === "Escape" && picking()) setPick(picking(), false);
  else if (key === "Escape") closeOverlay();
  else if (key === "+" || key === "=") frameZoom(overlay.zoom * 1.25);
  else if (key === "-") frameZoom(overlay.zoom / 1.25);
  else if (key === "0") frameZoom(1);
  else if (key === "f") frameZoom("fit");
}
// The browser's own Esc leaves full screen even when the focus is inside the frame: that closes the overlay too
document.addEventListener("fullscreenchange", () => { if (overlay?.kind === "frame" && !document.fullscreenElement) closeOverlay(); });
// Reports from the frame helper. Only a message whose source is a frame that is in the document now counts (the origin is opaque, so the window is the identity)
window.addEventListener("message", (e) => {
  const d = e.data;
  if (!d || typeof d !== "object" || !e.source) return;
  const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  const from = overlay?.kind === "frame" && overlay.frame.isConnected && e.source === overlay.frame.contentWindow ? overlay.frame
    : [...document.querySelectorAll("iframe.doc-frame-view")].find((f) => f.contentWindow && f.contentWindow === e.source);
  if (from && frameComment(from, d)) return;
  if (overlay?.kind === "frame" && overlay.frame.isConnected && e.source === overlay.frame.contentWindow) {
    if (d.ukagai === "frame" && num(d.zoom, 0.05, 5)) {
      if (!overlay.modeSent) { overlay.modeSent = true; e.source.postMessage({ ukagai: "mode", overlay: true }, "*"); } // zoom, pinch and zoom keys are the helper's only in full screen
      overlay.zoom = d.zoom;
      overlay.zoomLabel.textContent = `${Math.round(d.zoom * 100)}%`;
    } else if (d.ukagai === "key" && typeof d.key === "string") frameKey(d.key);
    return;
  }
  if (d.ukagai !== "frame" || !num(d.h, 0, 1e6) || !num(d.w, 0, 1e6) || !num(d.zoom, 0.05, 5)) return;
  for (const f of document.querySelectorAll("iframe.doc-frame-view")) {
    if (f.contentWindow && f.contentWindow === e.source) { f._natural = d.h * d.zoom; fitInline(f); }
  }
});
function fitInline(f) { f.style.height = `${Math.round(Math.min(Math.max(f._natural, 120), window.innerHeight * 0.7))}px`; }
window.addEventListener("resize", () => { for (const f of document.querySelectorAll("iframe.doc-frame-view")) if (typeof f._natural === "number") fitInline(f); });
document.addEventListener("click", (e) => {
  const tgt = e.target instanceof Element ? e.target : null;
  const b = tgt?.closest("button.doc-img-open");
  if (b) return openLightbox(b);
  const f = tgt?.closest("button.doc-frame-full");
  if (f) return openFrame(f);
  const pk = tgt?.closest("button.doc-frame-pick, button.frame-pick");
  if (pk) framePick(pk);
});

function openTerms(v2) {
  if (!v2?.terms.length) return;
  const list = el("dl", { class: "terms-list" });
  for (const x of v2.terms) list.append(el("dt", { text: x.term }), el("dd", { text: x.def }));
  openOverlay("terms", t("terms_title"), el("div", {}, list, el("div", { class: "overlay-hint", text: t("terms_hint") })));
}

function openCompare(v2, ui) {
  if (!v2?.hasExtra) return;
  const names = [];
  for (const c of v2.cards) for (const col of c.cols) if (!names.includes(col.name)) names.push(col.name);
  const table = el("table", { class: "cmp" });
  const head = el("tr", {}, el("th"));
  v2.cards.forEach((c, i) => head.append(el("th", { class: "cmp-h" + (c.recommended ? " is-rec" : ""), "data-i": String(i), onclick: () => { overlay.sel = i; syncCompare(); } },
    el("span", { class: "opt-label", style: `--oc:${c.color}` }, el("i", { class: "dot" }), c.label))));
  table.append(el("thead", {}, head));
  const body = el("tbody");
  for (const name of names) {
    const tr = el("tr", {}, el("th", { class: "cmp-row", text: columnLabel(name) }));
    v2.cards.forEach((c, i) => {
      const col = c.cols.find((x) => x.name === name);
      const td = el("td", { class: "cmp-c" + (c.recommended ? " is-rec" : ""), "data-i": String(i) });
      if (col?.cell) td.append(inlineClone(col.cell)); else td.append("—");
      decorate(td, { terms: v2.terms, undef: v2.undef }, { risk: COLUMN_RISK.test(name) });
      tr.append(td);
    });
    body.append(tr);
  }
  table.append(body);
  const wrap = el("div", {}, table, el("div", { class: "overlay-hint", text: t("compare_hint") }));
  openOverlay("compare", t("compare_title"), wrap, { sel: clamp(ui.cursor, v2.cards.length), v2, ui });
  syncCompare();
}
function syncCompare() {
  if (overlay?.kind !== "compare") return;
  for (const e of overlay.el.querySelectorAll("[data-i]")) e.classList.toggle("sel", Number(e.dataset.i) === overlay.sel);
}

function overlayKey(ev) {
  const key = logicalKey(ev);
  if (overlay.kind === "frame") { // Tab / Enter / Space stay with the focused button
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ["Escape", "+", "=", "-", "0", "f"].includes(key)) { ev.preventDefault(); frameKey(key); }
    return;
  }
  ev.preventDefault();
  const d = decisions.get(shownId);
  if (overlay.kind === "history") {
    // Digits, x and n do nothing here. `?` swaps to the term list, `s` closes
    if (overlay.full) {
      if (key === "Escape") { overlay.full = false; syncHistory(); }
      return;
    }
    const n = overlay.items.length;
    if (key === "Escape" || key === "s") closeOverlay();
    else if (key === "?") { closeOverlay(); if (ui?.v2?.terms.length) openTerms(ui.v2); }
    else if (key === "ArrowDown" || key === "j") { overlay.sel = clamp(overlay.sel + 1, n); syncHistory(); }
    else if (key === "ArrowUp" || key === "k") { overlay.sel = clamp(overlay.sel - 1, n); syncHistory(); }
    else if (key === "Home" || key === "End") { overlay.sel = key === "Home" ? 0 : n - 1; syncHistory(); }
    else if (key === "Enter" || key === ".") { overlay.full = true; syncHistory(); }
    return;
  }
  if (key === "s" && overlay.kind === "terms" && historyOf(d)?.first) { openHistory(d); return; }
  if (key === "Escape" || key === "?" && overlay.kind === "terms" || key === "v" && overlay.kind === "compare") { closeOverlay(); return; }
  if (overlay.kind !== "compare") return;
  const n = overlay.v2.cards.length;
  if (key === "ArrowDown" || key === "ArrowRight" || key === "j" || key === "l") overlay.sel = clamp(overlay.sel + 1, n);
  else if (key === "ArrowUp" || key === "ArrowLeft" || key === "k" || key === "h") overlay.sel = clamp(overlay.sel - 1, n);
  else if (key === "Enter") {
    const { sel, ui } = overlay;
    closeOverlay();
    ui.setCursor(sel, true);
    if (ui.multi) return;
    if (!ui.needSubmit) ui.sendCard(sel);
    else if (!ui.submit.disabled) ui.submit.click();
    return;
  }
  syncCompare();
}

// ---- Left column lead: what to doubt (Recommendation body, You decide, Assumptions, Against, Affected) ----

// Affected: a folded row at the end of the left column ("Affected (N)"), a vertical list of `code` when opened
const affectsRow = (v2) => {
  if (!v2?.affects.length) return null;
  const list = el("ul", {});
  for (const a of v2.affects) list.append(el("li", {}, el("code", { text: a })));
  return el("details", { class: "affects" }, el("summary", { text: `${t("affected")} (${v2.affects.length})` }), list);
};

// You decide: always shown (1-3 bullets)
const unknownsRow = (v2) => {
  if (!v2?.unknowns.length) return null;
  const list = el("ul", {});
  for (const li of v2.unknowns) list.append(el("li", {}, ...[...li.cloneNode(true).childNodes]));
  return el("div", { class: "unknowns" }, el("b", { class: "unknowns-cap", text: t("you_decide") }), list);
};

function assumptionsBox(v2) {
  if (!v2?.assumptions.length) return null;
  const list = el("ul", {});
  for (const li of v2.assumptions) list.append(el("li", {}, ...[...li.cloneNode(true).childNodes]));
  return el("div", { class: "assumptions" },
    el("b", { class: "sect-cap", text: t("sec_assumptions") }),
    el("div", { class: "assumptions-hint", text: t("assumptions_hint") }), list);
}

function againstBox(v2) {
  if (!v2?.against) return null;
  return el("div", { class: "against" }, el("b", { class: "against-cap", text: t("against_cap") }), v2.against);
}

// The rest of the recommendation (the headline is in the header) with its callouts in the frame. null when the recommendation was one sentence
const recBox = (v2) => v2?.recBox ? el("div", { class: "rec" }, el("div", { class: "rec-cap", text: v2.recCap ?? t("sec_recommendation") }), el("div", { class: "rec-body" }, v2.recBox)) : null;

function renderRightBody(d) {
  const root = $("decision");
  root.classList.remove("split", "zone-on");
  $("background").classList.remove("zone-on");
  const wasInstruct = document.activeElement?.id === "instruct";
  const wasReason = document.activeElement?.id === "reason";
  if (!drawerOpen()) document.activeElement?.blur?.(); // return focus to body so keys are received on document
  root.replaceChildren();
  ui = null;
  setHint(null);
  if (!d) return;
  const dr = draftOf(d);
  const closed = d.status !== "pending";
  const status = statusLine(d);
  if (status) root.append(el("div", { class: "status", text: status }));

  if (d.kind === "answer_question") {
    const qs = d.request.questions;
    const single = qs.length === 1;
    const v2 = single ? modelFor(d).v2 : null;
    const cards = []; // { input, card } when there is one question (for the arrow keys)
    let freeTextEl = null;
    let noneNote = null;
    let cannotNote = null;
    const qsBox = el("div", { class: "qs" });
    root.classList.toggle("split", single); // one question: the top part stays, only the cards scroll
    qs.forEach((q, qi) => {
      const sel = dr.sel.get(qi) ?? dr.sel.set(qi, new Set()).get(qi);
      const free = dr.free.get(qi) ?? dr.free.set(qi, { on: false, text: "" }).get(qi);
      const box = el("div", { class: "q" + (single ? " split" : "") });
      // top = everything above the cards; cardsBox = the scrolling cards (with several questions both are the plain box)
      const top = single ? el("div", { class: "q-top" }) : box;
      const cardsBox = single ? el("div", { class: "q-cards" }) : box;
      if (single) box.append(top, cardsBox);
      if (single && isApproval(d)) top.append(el("div", { class: "approval-q" }, ...q.question.split(/(`[^`]+`)/).filter(Boolean).map((p) => (/^`[^`]+`$/.test(p) ? el("code", { class: "approval-cmd", text: p.slice(1, -1) }) : p))));
      let items;
      if (v2) {
        // The blocker's steps sit at the top of the left column on a wide window (renderLeft); here only a pointer, or the steps themselves in one column
        if (v2.todoEl) {
          v2.todoPointer = el("div", { class: "todo-pointer", text: t("todo_on_left"), hidden: narrowMq.matches });
          top.append(v2.todoPointer);
          if (narrowMq.matches) top.prepend(v2.todoEl);
        }
        items = [
          ...v2.cards.map((c) => ({ label: c.label, value: c.option.label, lines: c.lines, badge: c.recommended, pref: c.recommended, color: c.color, risk: c.risk, preview: previewOf(c.option) })),
          ...v2.extras.map(rawItem),
        ];
        // A blocker without a recommended row starts on the fixed "Done. Continue" option
        if (isBlocker(d) && !items.some((i) => i.pref)) {
          const done = items.find((i) => BLOCKER_LABELS.done.some((n) => sameLabel(i.value, n)));
          if (done) done.pref = true;
        }
      } else {
        // The header carries the title (and, for one question, the question under it). With several questions each one is headed here
        if (!single) box.append(el("div", { class: "header", text: q.header }), el("div", { class: "question", text: q.question }));
        items = q.options.map(isQuiz(d) ? quizItem : rawItem);
      }
      if (qi === 0 && dr.comments.length && !closed) (single ? top : box).append(commentStrip(d, dr));
      if (single) {
        if (dr.cursor == null) dr.cursor = Math.max(0, items.findIndex((i) => i.pref));
        // For single select, moving = selecting. Pre-select the initial position (the recommended one, else the first)
        if (!closed && !q.multiSelect && sel.size === 0 && !free.on && items.length) sel.add(items[dr.cursor].value);
      }
      for (const it of items) {
        const input = el("input", {
          type: q.multiSelect ? "checkbox" : "radio",
          name: `q${qi}`,
          tabindex: "-1",
          disabled: closed,
          checked: sel.has(it.value),
          onchange: (ev) => {
            if (q.multiSelect) ev.target.checked ? sel.add(it.value) : sel.delete(it.value);
            else { sel.clear(); sel.add(it.value); free.on = false; }
            updateSubmit();
          },
        });
        const shown = blockerShown(d, it);
        const labText = el("span", it.color ? { class: "opt-label", style: `--oc:${it.color}`, text: shown } : { text: shown });
        const lab = el("div", { class: "lab" }, labText, it.badge ? el("span", { class: "rec-badge", text: `★ ${t("recommended")}` }) : null);
        const descs = it.lines.map((l) => {
          const dd = el("div", { class: (l.muted ? "desc muted" : "desc") + (l.extra ? " extra" : "") + " clampable" },
            l.extra ? el("b", { class: "xcol", text: `${columnLabel(l.extra)}: ` }) : null, l.cell ? inlineClone(l.cell) : l.text);
          if (v2) decorate(dd, { terms: v2.terms, undef: v2.undef }, { risk: !!l.muted });
          return dd;
        });
        const idx = cards.length;
        const oneClick = single && !q.multiSelect; // selecting = sending: no Answer button, a click sends (the digit key too)
        const card = el("label", { class: "opt" + (it.badge ? " recommended" : "") + (it.color ? " colored" : ""), style: it.color ? `--oc:${it.color}` : null },
          oneClick && idx < 4 ? el("span", { class: "cardkey", text: String(idx + 1) }) : null, input,
          el("span", { class: "grow" }, lab, ...descs,
            oneClick ? el("div", { class: "confirm-inline", "data-key": `card:${idx}`, hidden: dr.confirmKey !== `card:${idx}`, text: t("confirm_again") }) : null,
            // Selecting or scrolling the preview must not count as the second click that confirms the answer
            it.preview ? el("pre", { class: "opt-preview", text: it.preview, onclick: (ev) => { ev.stopPropagation(); ev.preventDefault(); } }) : null));
        if (single) {
          cards.push({ input, card, risk: it.risk ?? "", value: it.value });
          card.addEventListener("click", (ev) => {
            if (!oneClick) { ui?.setCursor(idx, false); return; }
            if (selecting) return; // setCursor's own radio click: let it check the radio
            ev.preventDefault(); // the label must not forward a second click to the radio
            if (closed || !ui) return;
            ui.setCursor(idx, true);
            ui.sendCard(idx);
          });
        }
        cardsBox.append(card);
      }
      if (single) {
        const none = dr.none;
        const cannot = dr.cannot;
        // One quiet row of two underlined text buttons: "None of these…" (the options are wrong) and "Can't answer this…" (the explanation is unreadable)
        // With no options (a prose question) only free text is left: no None of these / Can't answer
        if (hasOptions(d)) cardsBox.append(el("div", { class: "escape-row" },
          el("div", { class: "none-card" + (none ? " open" : ""), role: "button", tabindex: "-1", onclick: () => { if (!closed) openNone(d); } },
            el("span", { text: t("none_of_these") })),
          el("div", { class: "cannot-card" + (cannot ? " open" : ""), role: "button", tabindex: "-1", onclick: () => { if (!closed) openCannot(d); } },
            el("span", { text: t("cannot_answer") }))));
        if (cannot && !closed) {
          const rows = cannotRows(cannot);
          const panel = el("div", { class: "esc-panel cannot-panel" });
          rows.forEach((row, k) => {
            const cls = (k === cannot.cur ? " cursor" : "");
            if (row.kind === "term") {
              const x = cannot.terms[row.i];
              panel.append(el("div", { class: "cannot-term" + cls + (x.on ? " on" : ""), "data-term": x.t,
                onclick: () => { x.on = !x.on; cannot.cur = k; renderRight(d); } }, el("span", { text: `${x.on ? "☑" : "☐"} ${x.t}` })));
            } else {
              panel.append(el("div", { class: "cannot-reason" + cls, "data-reason": CANNOT_REASONS[row.r][0],
                onclick: () => { cannot.cur = k; if (cannotValue(cannot) == null) renderRight(d); else ui?.submitCannot(); } }, el("span", { text: t(CANNOT_REASONS[row.r][1]) })));
            }
          });
          const reason = reasonOf(cannot);
          cannotNote = el("input", {
            type: "text", class: "cannot-note", placeholder: t(reason === 0 ? "cannot_terms_hint" : "cannot_detail_hint"),
            value: reason === 0 ? cannot.add : cannot.note,
            oninput: (ev) => { if (reasonOf(cannot) === 0) cannot.add = ev.target.value; else cannot.note = ev.target.value; },
          });
          const valid = cannotValue(cannot) != null;
          panel.append(cannotNote);
          if (!valid) panel.append(el("div", { class: "cannot-need", text: t("cannot_need_term") }));
          cardsBox.append(panel);
        }
        if (none && !closed) {
          const panel = el("div", { class: "esc-panel none-panel" });
          NONE_TYPES.forEach(([type, key], k) => panel.append(el("div", {
            class: "none-type" + (k === none.cursor ? " cursor" : ""), "data-type": type,
            onclick: () => { none.cursor = k; syncNone(); ui?.submitNone(); },
          }, el("span", { text: t(key) }))));
          noneNote = el("input", {
            type: "text", class: "none-note", placeholder: t("none_note"), value: none.note,
            oninput: (ev) => { none.note = ev.target.value; },
          });
          panel.append(noneNote);
          cardsBox.append(panel);
        }
      }
      const freeInput = el("input", {
        type: q.multiSelect ? "checkbox" : "radio",
        name: `q${qi}`,
        tabindex: "-1",
        disabled: closed,
        checked: free.on,
        onchange: (ev) => {
          free.on = ev.target.checked;
          if (free.on && !q.multiSelect) sel.clear();
          updateSubmit();
        },
      });
      const freeText = el("input", {
        type: "text", class: "free-text", placeholder: t("free_text"), value: free.text, disabled: closed,
        onfocus: () => { if (!free.on && !autoFocusing) freeInput.click(); },
        oninput: (ev) => {
          free.text = ev.target.value;
          if (free.text && !free.on) freeInput.click();
          else if (!free.text && free.on && q.multiSelect) freeInput.click(); // an empty text is not an answer: untick, so Answer is not blocked
          updateSubmit();
        },
      });
      const freeCard = el("label", { class: "opt free" }, freeInput,
        el("span", { class: "grow" }, el("div", { class: "lab" }, el("span", { text: t("free_text") })), freeText));
      if (single) { const idx = cards.length; cards.push({ input: freeInput, card: freeCard, free: true }); freeTextEl = freeText; freeCard.addEventListener("click", (ev) => {
        if (ev.target === freeText || ev.target === freeInput) { ui?.setCursor(idx, false, true); return; }
        ev.preventDefault(); // no label default action: it would run after this and could take the focus back (Firefox / Safari)
        if (closed || !ui) return;
        if (!free.on && !q.multiSelect) freeInput.click();
        ui.setCursor(idx, false, true);
      }); }
      cardsBox.append(freeCard);
      qsBox.append(box);
    });
    root.append(qsBox);
    const complete = () => qs.every((_, qi) => {
      const f = dr.free.get(qi);
      if (f.on) return f.text.trim() !== "";
      return (dr.sel.get(qi)?.size ?? 0) > 0;
    });
    // The answers as they stand, and whether sending them is weighty (an irreversible decision, or a chosen option whose risk cell says it cannot be undone)
    const collect = () => {
      const answers = {};
      let weighty = reversibilityOf(d) === "irreversible";
      qs.forEach((q, qi) => {
        const sel = dr.sel.get(qi);
        // Answer with the original option.label (not the table's rendering)
        const picked = q.options.map((o) => o.label).filter((l) => sel.has(l));
        const f = dr.free.get(qi);
        if (f.on && !q.multiSelect) picked.length = 0;
        if (f.on) picked.push(f.text.trim());
        if (single && v2) for (const l of picked) if (hasBad(v2.cards.find((c) => c.option.label === l)?.risk)) weighty = true;
        answers[q.question] = picked.join(MULTI_SELECT_SEPARATOR);
      });
      return { answers, weighty };
    };
    // Single select with one question has no Answer button (selecting = sending). Multi select and several questions keep one
    const needSubmit = !single || !!qs[0].multiSelect;
    const submit = needSubmit ? el("button", {
      class: "btn primary", type: "button", id: "submit", disabled: closed || !complete(),
      onclick: () => { const { answers, weighty } = collect(); attempt(d, dr, "submit", { answers }, weighty); },
    }, el("span", { text: t("answer") })) : null;
    function updateSubmit() { if (submit) submit.disabled = closed || !complete(); }
    const canWithdraw = withdrawable(d);
    const withdrawBtn = canWithdraw ? el("button", { class: "btn", type: "button", id: "withdraw", onclick: () => withdraw(d, dr), text: t("withdraw") }) : null;
    const withdrawConfirm = canWithdraw ? el("div", { class: "confirm-inline", "data-key": "withdraw", hidden: dr.confirmKey !== "withdraw", text: t("withdraw_confirm") }) : null;
    const actions = el("div", { class: "actions" }, needSubmit ? confirmBar(dr) : null, withdrawConfirm, withdrawBtn, submit);
    if (single) {
      // `c` (copy the command to run, blockers) and `y` (copy a badge) are one hint
      const copyKey = v2?.todoBox?.querySelector("pre") ? "c" : d.explanation && hasExplanation(d) ? "y" : "";
      const canComment = !closed && hasExplanation(d);
      const letters = [v2?.terms.length ? "?" : "", modelFor(d).fnCount ? "e" : "", v2?.hasExtra ? "v" : "", copyKey, canComment ? "m" : "", ...(hasOptions(d) ? ["n", "x"] : []), canWithdraw ? "w" : ""].filter(Boolean);
      const extraHints = [
        v2?.terms.length ? `? ${t("hint_terms")} · ` : "",
        modelFor(d).fnCount ? `e ${t("hint_evidence")} · ` : "",
        v2?.hasExtra ? `v ${t("hint_compare")} · ` : "",
        copyKey ? `${copyKey} ${t("hint_copy")} · ` : "",
        canComment ? `m ${t("hint_comment")} · ` : "",
        hasOptions(d) ? `n ${t("hint_none")} · ${t("hint_cannot")} · ` : "",
        canWithdraw ? `w ${t("hint_withdraw")} · ` : "",
      ].join("");
      const hs = hasHistoryHint(d);
      // The full line (one line from 900px up), and a short one that CSS swaps in below 900px
      const sendFull = needSubmit ? `Enter ${t("hint_answer")}` : t("hint_send");
      const sendShort = needSubmit ? `Enter ${t("hint_short_answer")}` : t("hint_short_send");
      const full = `↑↓ ${t("hint_move")} · ${qs[0].multiSelect ? `Space ${t("hint_toggle")} · ` : ""}${sendFull} · ${extraHints}`;
      const fullTail = `←→ ${t("hint_next")} · a ${t("hint_ask")} · , ${t("hint_settings")} · Esc`;
      const short = `↑↓ ${t("hint_short_move")} · ${qs[0].multiSelect ? `Space ${t("hint_short_toggle")} · ` : ""}${sendShort} · ${letters.join(" ")}`;
      const shortTail = ` ${t("hint_short_more")} · ←→ ${t("hint_short_next")} · Esc`;
      setHint(el("div", { class: "hint" },
        el("span", { class: "hint-full" }, full, el("span", { class: "hs", hidden: !hs, text: `${t("hint_history")} · ` }), fullTail),
        el("span", { class: "hint-short" }, short, el("span", { class: "hs", hidden: !hs, text: " s" }), shortTail),
        el("span", { class: "hint-type", text: t("hint_type") })));
    }
    root.append(actions);
    const multi = !!qs[0].multiSelect && single;
    ui = {
      kind: "question", cards, multi, submit, needSubmit, optCount: Math.max(0, cards.length - 1), closed, single, v2, freeText: freeTextEl, noneNote, cannotNote,
      copy: v2?.todoBox?.querySelector("pre") ? () => copyCode(v2.todoBox.querySelector("pre")) : null,
      // focus: the cursor landed here by the user (↑↓, a click), so a text-box card takes the focus; the first render does not steal it
      setCursor(i, select, focus = true) {
        if (!cards.length) return;
        i = clamp(i, cards.length);
        if (i !== dr.cursor) clearConfirm(dr);
        dr.cursor = i;
        cards.forEach((c, k) => c.card.classList.toggle("cursor", k === i));
        revealCard(cards[i].card);
        updateMore(dr);
        if (select && !multi && !closed) { selecting = true; cards[i].input.click(); selecting = false; }
        syncTyping(freeTextEl, !closed && focus && !!cards[i].free);
      },
      get cursor() { return dr.cursor ?? 0; },
      toggleExpand: () => toggleExpand(dr),
      // Send card idx (an option, or the free text) at once; weighty ones (irreversible, a risk that cannot be undone, Stop here) need a second send within 3 seconds
      sendCard(idx) {
        if (closed) return;
        const c = cards[idx];
        if (!c) return;
        let answer;
        let weighty = reversibilityOf(d) === "irreversible";
        if (c.free) {
          answer = dr.free.get(0).text.trim();
          if (!answer) return;
        } else {
          answer = c.value;
          if (hasBad(c.risk) && !(isApproval(d) && isDenyLabel(answer))) weighty = true;
          if (isBlocker(d) && BLOCKER_LABELS.stop.some((n) => sameLabel(answer, n))) weighty = true;
        }
        attempt(d, dr, `card:${idx}`, { answers: { [qs[0].question]: answer } }, weighty);
      },
      submitCannot() {
        const value = dr.cannot ? cannotValue(dr.cannot) : null;
        if (value == null) return;
        attempt(d, dr, "cannot", { answers: { [qs[0].question]: value } }, false); // nothing irreversible is chosen: no Enter twice
      },
      submitNone() {
        if (!dr.none) return;
        const [type] = NONE_TYPES[dr.none.cursor];
        const note = dr.none.note.trim();
        attempt(d, dr, "none", { answers: { [qs[0].question]: `${NONE_PREFIX} — ${type}${note ? `: ${note}` : ""}` } }, false); // a type answer chooses nothing irreversible: no Enter twice
      },
    };
    if (single && !closed) ui.setCursor(dr.cursor, false, cards.length === 1); // the free card alone: type at once
    markClamps(root, dr);
    if (single && !closed) revealCard(cards[clamp(dr.cursor, cards.length)]?.card);
    return;
  }

  if (isCheckpoint(d)) { renderCheckpointRight(d, dr, closed, root); return; }

  // approve_plan: the plan column (left) and one option list (right): Approve (auto) / Instruct / Reject
  const qsBox = el("div", { class: "qs" });
  root.append(qsBox);
  const outline = planOutline(d);
  const zoneNow = () => (outline ? planState(d, outline).zone : "opts");
  // One press sends, for every plan; unread sections are only shown (the dim line above the options)
  const approve = el("div", { class: "opt approve-card recommended" + (closed ? " off" : ""), role: "button", "data-card": "approve", onclick: () => { if (!closed) approvePlan(d, dr); } },
    el("span", { class: "cardkey", text: "1" }),
    el("div", { class: "grow" }, el("div", { class: "lab" }, el("span", { text: t("approve_auto") }), el("span", { class: "rec-badge", text: `★ ${t("recommended")}` })),
      dr.comments.length ? el("div", { class: "confirm-inline", "data-key": "approve", hidden: dr.confirmKey !== "approve", text: count("cmt_discard", dr.comments.length) }) : null));
  const unread = el("div", { class: "plan-unread", hidden: !unreadText(d), text: unreadText(d) });
  const actions = el("div", { class: "actions" });
  // The instruction card is always there: the cursor landing on it focuses the box
  const box = closed ? null : instructCard(dr, (text, comments) => send(d, { instruct: true, ...(text ? { text } : {}), ...(comments ? { comments } : {}) }), d);
  if (box) box.card.prepend(el("span", { class: "cardkey", text: "2" }));
  const confirm = el("button", {
    class: "btn danger", type: "button", text: t("send_rejection"),
    onclick: () => send(d, { approve: false, ...(dr.reason.trim() ? { reason: dr.reason.trim() } : {}), ...(dr.comments.length ? { comments: dr.comments } : {}) }),
  });
  const input = el("input", {
    type: "text", id: "reason", placeholder: t("reject_placeholder"), value: dr.reason,
    oninput: (ev) => { dr.reason = ev.target.value; },
    onfocus: () => { if (!autoFocusing && !closed && (ui?.cursor !== 2 || zoneNow() !== "opts")) { dr.rejecting = true; ui?.setCursor(2, false, true); } },
    onkeydown: (ev) => { if (ev.key === "Enter" && !ev.isComposing) confirm.click(); },
  });
  const rejectBox = el("div", { class: "reject-box", hidden: closed || !dr.rejecting }, input, confirm);
  const reject = el("div", { class: "opt reject-card" + (closed ? " off" : ""), role: "button", "data-card": "reject", onclick: (ev) => { if (!closed && !ev.target.closest(".reject-box")) ui.startReject(); } },
    el("span", { class: "cardkey", text: "3" }), el("div", { class: "grow" }, el("div", { class: "lab", text: t("reject") }), rejectBox));
  actions.append(unread, approve);
  if (box) actions.append(box.card);
  actions.append(reject);
  const hist = el("span", { class: "hs", hidden: !hasHistoryHint(d), text: `${t("hint_history")} · ` });
  const hintFor = () => el("div", { class: "hint" }, `${outline ? `${t(zoneNow() === "plan" ? "hint_zone_plan" : "hint_zone_opts")} · ` : `↑↓ ${t("hint_pick")} · Enter ${t("hint_decide")} · `}`, verHint(d), `y ${t("approve")} · n ${t("reject")} · i ${t("hint_instruct_box")} · `, closed ? "" : `m ${t("hint_comment")} · `, hist, `Tab ${t("hint_next")} · a ${t("hint_ask")} · , ${t("hint_settings")}`);
  setHint(hintFor());
  root.append(actions);
  // Slots: 0 Approve, 1 the instruction card (its box), 2 Reject (its reason box)
  const buttons = [approve, box?.card, reject];
  ui = {
    kind: "plan", buttons, closed, approve, toc: !!outline, box, hasOptions: !closed,
    // focus: the cursor landed here by the user (↑↓, a click), so the options zone takes over and a card with a box focuses it; the first render does not steal the focus
    // keep: the box already has the focus (a click, a chip): the cursor and the zone follow it and the focus stays
    setCursor(i, focus = true, keep = false) {
      i = clamp(i, buttons.length);
      if (i === 1 && !box) i = i > dr.cursor ? 2 : 0;
      if (i !== dr.cursor) clearConfirm(dr);
      dr.cursor = i;
      if ((focus || keep) && outline && planState(d, outline).zone !== "opts") { planState(d, outline).zone = "opts"; syncPlan(d); setHint(hintFor()); }
      const on = zoneNow() === "opts";
      buttons.forEach((b, k) => b?.classList.toggle("cursor", on && k === i));
      if (!(keep && i === 1)) syncTyping(box?.ta, !closed && focus && on && i === 1);
      // Reject: landing on it opens the reason box; leaving it with nothing typed closes the box again
      if (i !== 2 && dr.rejecting && !dr.reason.trim()) dr.rejecting = false;
      const landed = !closed && focus && on && i === 2;
      if (landed) dr.rejecting = true;
      rejectBox.hidden = closed || !dr.rejecting;
      if (landed) { autoFocusing = true; input.focus(); autoFocusing = false; }
      else if (document.activeElement === input && !(keep && i === 2)) input.blur();
    },
    startReject() { if (!closed) ui.setCursor(2, true); },
    // `i`, a click on the card: the cursor goes to the card and the box takes the focus
    openInstruct() { if (!closed) ui.setCursor(1, true); },
    onInstructFocus() { if (!autoFocusing && !closed && (ui.cursor !== 1 || zoneNow() !== "opts")) ui.setCursor(1, false, true); },
    applyZone() { ui.setCursor(dr.cursor ?? 0, zoneNow() === "opts"); setHint(hintFor()); },
    get cursor() { return dr.cursor ?? 0; },
    toggleExpand: () => toggleExpand(dr),
  };
  if (dr.cursor == null && box && dr.comments.length) dr.cursor = 1; // comments are waiting: the instruction card is where the cursor starts
  if (!closed) ui.setCursor(dr.cursor ?? 0, false);
  if (wasInstruct && box && zoneNow() === "opts") syncTyping(box.ta, true); // a live update keeps the box focused
  if (wasReason && dr.rejecting && !closed && zoneNow() === "opts") { autoFocusing = true; input.focus(); autoFocusing = false; }
  markClamps(root, dr);
  if (outline) syncPlan(d);
}

// A progress checkpoint: three cards (continue / instruct / stop), one press each. The instruction card holds the free-text box (Enter sends it).
// Nothing blocks on it, so there is no None of these / Can't answer and no second press for Stop here
function renderCheckpointRight(d, dr, closed, root) {
  root.classList.add("split");
  const free = dr.free.get(0) ?? dr.free.set(0, { on: false, text: "" }).get(0);
  const top = el("div", { class: "q-top" }, el("div", { class: "cp-idle", hidden: !sessionIdle(d), text: idleNoteText(d) }));
  const cardsBox = el("div", { class: "q-cards" });
  const cards = [];
  const instruct = el("input", {
    type: "text", class: "free-text", placeholder: t("checkpoint_placeholder"), value: free.text, disabled: closed,
    onfocus: () => { if (ui && ui.cursor !== 1) ui.setCursor(1); },
    oninput: (ev) => { free.text = ev.target.value; },
  });
  const defs = [
    { key: "continue", rec: true, body: { kind: "continue" } },
    { key: "instruct", input: instruct },
    { key: "stop", body: { kind: "stop" } },
  ];
  defs.forEach((def, idx) => {
    const lab = el("div", { class: "lab" }, el("span", { text: t(`checkpoint_${def.key}`) }), def.rec ? el("span", { class: "rec-badge", text: `★ ${t("recommended")}` }) : null);
    const card = el("label", { class: "opt" + (def.rec ? " recommended" : ""), "data-card": def.key },
      el("span", { class: "cardkey", text: String(idx + 1) }),
      el("span", { class: "grow" }, lab, def.input ?? null));
    card.addEventListener("click", (ev) => {
      if (ev.target === instruct) return;
      ev.preventDefault();
      if (closed || !ui) return;
      if (idx === 1) ui.openInstruct(); else { ui.setCursor(idx); ui.sendCard(idx); }
    });
    cards.push({ card, def });
    cardsBox.append(card);
  });
  root.append(el("div", { class: "qs" }, el("div", { class: "q split" }, top, cardsBox)));
  root.append(el("div", { class: "actions" }));
  setHint(el("div", { class: "hint" }, el("span", { class: "hint-full", text: t("hint_checkpoint") }), el("span", { class: "hint-short", text: t("hint_checkpoint") }), el("span", { class: "hint-type", text: t("hint_type") })));
  ui = {
    kind: "checkpoint", cards, closed, instruct,
    setCursor(i, focus = true) {
      i = clamp(i, cards.length);
      dr.cursor = i;
      cards.forEach((c, k) => c.card.classList.toggle("cursor", k === i));
      revealCard(cards[i].card);
      syncTyping(instruct, !closed && focus && i === 1);
    },
    get cursor() { return dr.cursor ?? 0; },
    toggleExpand: () => toggleExpand(dr),
    openInstruct() { if (closed) return; ui.setCursor(1); instruct.focus(); },
    // Continue and Stop go at once; the instruction card sends its text (an empty box takes the focus instead)
    sendCard(idx) {
      if (closed) return;
      const def = cards[idx]?.def;
      if (!def) return;
      if (def.body) { send(d, def.body); return; }
      const text = free.text.trim();
      if (text) send(d, { kind: "instruct", text });
      else instruct.focus();
    },
  };
  if (!closed) ui.setCursor(dr.cursor ?? 0);
  markClamps(root, dr);
}

// "None of these…": open the type picker under the card (the answer is `None of these — <type>: <note>`)
// Neither a free-text-only question nor an approval (Allow / Deny) has the None of these / Can't answer escapes
const hasOptions = (d) => (d.request.questions?.[0]?.options?.length ?? 0) > 0 && !isApproval(d);
function openNone(d) {
  if (!hasOptions(d)) return;
  const dr = draftOf(d);
  dr.none = { cursor: 0, note: "" };
  dr.cannot = null;
  renderRight(d);
}

// "Can't answer this…": reasons with the suspicious identifiers ticked under "Undefined terms" in one list (the cursor walks reasons and terms).
// The answer is `Cannot answer — <reason>: <detail>`; `tick` (a clicked identifier) is ticked, and added when the scan did not find it
function openCannot(d, tick) {
  if (!d || d.status !== "pending" || d.kind !== "answer_question" || d.request.questions.length !== 1 || !hasOptions(d)) return;
  const dr = draftOf(d);
  dr.none = null;
  if (!dr.cannot) {
    const terms = (modelFor(d).v2?.undef ?? []).map((x) => ({ t: x, on: true }));
    dr.cannot = { cur: terms.length ? 0 : 1, terms, note: "", add: "" };
  }
  const c = dr.cannot;
  if (tick) {
    const x = c.terms.find((y) => y.t === tick);
    if (x) x.on = true; else c.terms.push({ t: tick, on: true });
    c.cur = 0;
  }
  renderRight(d);
  document.querySelector("#decision .cannot-panel")?.scrollIntoView({ block: "nearest" });
}
function closeCannot(d) {
  draftOf(d).cannot = null;
  renderRight(d);
}
// Rows of the panel: "Undefined terms", its terms, "Unclear", "Too much at once"
const cannotRows = (c) => [{ kind: "reason", r: 0 }, ...c.terms.map((_, i) => ({ kind: "term", i })), { kind: "reason", r: 1 }, { kind: "reason", r: 2 }];
const reasonOf = (c) => { const row = cannotRows(c)[c.cur]; return row.kind === "term" ? 0 : row.r; };
// The answer value for the row under the cursor; null when it cannot be sent (Undefined terms needs at least one tick)
function cannotValue(c) {
  const r = reasonOf(c);
  const name = CANNOT_REASONS[r][0];
  if (r === 0) {
    const ticked = c.terms.filter((x) => x.on).map((x) => x.t);
    return ticked.length ? `${CANNOT_PREFIX} — ${name}: ${ticked.join(", ")}` : null;
  }
  const note = c.note.trim();
  return `${CANNOT_PREFIX} — ${name}${note ? `: ${note}` : ""}`;
}
function closeNone(d) {
  draftOf(d).none = null;
  renderRight(d);
}
function syncNone() {
  const d = decisions.get(shownId);
  const none = d && draftOf(d).none;
  if (!none) return;
  document.querySelectorAll("#decision .none-type").forEach((e, k) => e.classList.toggle("cursor", k === none.cursor));
}

// ---- Inline comments (その場コメント): select text in the left column, write a note in a popover, send the notes with the answer ----
// A comment is the contract's `Comment` (src/contract.ts). They live in the card's draft (`dr.comments`) and are mirrored to localStorage,
// so a reload keeps them. Highlights use the CSS Custom Highlight API (the rendered Markdown DOM is never touched); the numbered badges
// sit in an absolutely positioned layer at the end of #background.

const COMMENTS_MAX = 30;
const INSTRUCTION_BUDGET = 4000; // the server's limit on the text it composes (existing text + comment block)
const CMT_PREFIX = "ukagai.comments.";
const CMT_TTL_MS = 7 * 24 * 3600 * 1000;
const CMT_SKIP = "button, svg, script, style, textarea, input, select, .cmt-layer, .ver-bar, .ver-oldbtn, .ver-gone, .ver-oldall, .ps-mark, .ps-upd, .ps-meta, .plan-crumb, .md-peek";
const CMT_BLOCK = "p, li, h1, h2, h3, h4, h5, h6, td, th, tr, pre, summary, blockquote, div, dt, dd, figcaption";
const CMT_HEAD = "h1, h2, h3, h4, h5, h6, details.plan-sec > summary, details.plan-sub > summary";

function cmtId() {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

// ---- Storage ----

// The shape the server accepts (src/contract.ts); a stored entry that does not fit is dropped, or its send would be refused
function validComment(c) {
  if (!c || typeof c !== "object") return false;
  if (typeof c.id !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(c.id)) return false;
  if (!["text", "element", "region"].includes(c.kind)) return false;
  if (!c.source || typeof c.source !== "object" || !["plan", "explanation", "page", "image"].includes(c.source.kind)) return false;
  if (typeof c.note !== "string" || c.note.trim() === "" || c.note.trim().length > 1000) return false;
  if (c.kind === "text" && typeof c.quote !== "string") return false;
  if (c.kind === "region") {
    const r = c.rect;
    if (!(r && [r.x, r.y, r.w, r.h].every(Number.isInteger) && r.x >= 0 && r.y >= 0 && r.w >= 1 && r.h >= 1)) return false;
  }
  if (c.mark !== undefined && !(typeof c.mark === "string" && /^[0-9a-f]{16}$/.test(c.mark))) return false;
  return true;
}
function loadComments(id) {
  try {
    const v = JSON.parse(localStorage.getItem(CMT_PREFIX + id) ?? "null");
    if (v && Date.now() - v.at < CMT_TTL_MS && Array.isArray(v.comments)) return v.comments.filter(validComment).slice(0, COMMENTS_MAX);
  } catch {}
  return [];
}
function saveComments(id, list) {
  try {
    if (list.length) localStorage.setItem(CMT_PREFIX + id, JSON.stringify({ at: Date.now(), comments: list }));
    else localStorage.removeItem(CMT_PREFIX + id);
  } catch {}
}
function dropComments(id) {
  try { localStorage.removeItem(CMT_PREFIX + id); } catch {}
  const dr = drafts.get(id);
  if (dr) dr.comments = [];
}
// Drop what is older than 7 days, and (when `keep` is given) what belongs to an item that is no longer pending
function pruneComments(keep) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(CMT_PREFIX)) continue;
      let old = true;
      try { old = Date.now() - JSON.parse(localStorage.getItem(key)).at >= CMT_TTL_MS; } catch {}
      if (old || (keep && !keep(key.slice(CMT_PREFIX.length)))) localStorage.removeItem(key);
    }
  } catch {}
}
pruneComments();

// ---- Where a comment can be made ----

// The shown item when it can take comments: a pending question with an explanation, a plan decision (not an earlier version),
// a plan file card that has a session to send to. null otherwise
// `inOverlay`: the full-screen page and the lightbox take comments too (their own code asks with true)
function commentTarget(inOverlay = false) {
  if ((overlay && !(inOverlay && (overlay.kind === "frame" || overlay.kind === "lightbox"))) || drawerOpen()) return null;
  const d = shownPlanPd() ?? decisions.get(shownId);
  if (!d || d.status !== "pending") return null;
  if (d.kind === "answer_question") return hasExplanation(d) ? { d, source: "explanation" } : null;
  if (d.kind !== "approve_plan") return null;
  if (d.readonly) return planCanInstruct(d) ? { d, source: "plan" } : null;
  const view = verView(d);
  return view && view.idx !== view.last ? null : { d, source: "plan" };
}

// ---- Text index of the left column ----
// text = the visible text with whitespace collapsed (U+2060 and GUI decorations left out), "\n" between blocks.
// segs = [{ node, start, len, raw }]: raw[k] is the offset in node.data of the k-th kept character; node null = a "\n" between blocks

function textIndex(root) {
  const segs = [];
  let text = "";
  let lastBlock = null;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest(CMT_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const block = n.parentElement.closest(CMT_BLOCK);
    const pre = !!n.parentElement.closest("pre");
    const raw = [];
    let s = "";
    let prev = text.at(-1) ?? " "; // the start of the document counts as a space
    for (let i = 0; i < n.data.length; i++) {
      let c = n.data[i];
      if (c === "⁠") continue;
      if (!pre && /\s/.test(c)) {
        if (/\s/.test(prev)) continue;
        c = " ";
      }
      raw.push(i);
      s += c;
      prev = c;
    }
    if (!s) continue;
    if (lastBlock && block !== lastBlock && !/\s$/.test(text)) {
      segs.push({ node: null, start: text.length, len: 1, raw: [] });
      text += "\n";
    }
    lastBlock = block;
    segs.push({ node: n, start: text.length, len: s.length, raw });
    text += s;
  }
  return { text, segs };
}

// kept characters of seg before the raw offset `off`
function keptBefore(seg, off) {
  let lo = 0;
  let hi = seg.raw.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (seg.raw[mid] < off) lo = mid + 1; else hi = mid;
  }
  return lo;
}
// The real segment holding index i (a "\n" between blocks moves on to the next text)
function segAt(idx, i) {
  for (const seg of idx.segs) if (seg.node && i < seg.start + seg.len && i >= seg.start) return seg;
  for (const seg of idx.segs) if (seg.node && seg.start >= i) return seg;
  return null;
}
// [s, e) of the text selected by a Range, trimmed; null when it holds no text
function spanOfRange(idx, range) {
  let s = -1;
  let e = -1;
  for (const seg of idx.segs) {
    if (!seg.node || !range.intersectsNode(seg.node)) continue;
    const a = seg.node === range.startContainer ? keptBefore(seg, range.startOffset) : 0;
    const b = seg.node === range.endContainer ? keptBefore(seg, range.endOffset) : seg.len;
    if (b <= a) continue;
    if (s < 0) s = seg.start + a;
    e = seg.start + b;
  }
  if (s < 0) return null;
  while (s < e && /\s/.test(idx.text[s])) s++;
  while (e > s && /\s/.test(idx.text[e - 1])) e--;
  if (e - s > 500) e = s + 500;
  return e > s ? { s, e } : null;
}
// The Range over [s, e) of the index
function rangeOfSpan(idx, s, e) {
  const a = segAt(idx, s);
  if (!a || a.start >= e) return null;
  let b = null;
  for (const seg of idx.segs) if (seg.node && seg.start < e && e <= seg.start + seg.len) { b = seg; break; }
  if (!b) return null;
  const r = document.createRange();
  r.setStart(a.node, a.raw[Math.max(0, s - a.start)] ?? 0);
  r.setEnd(b.node, b.raw[e - b.start - 1] + 1);
  return r;
}

// ---- Section (heading path) ----

const headLevel = (h) => /^H(\d)$/.exec(h.tagName)?.[1] * 1 || (h.parentElement.classList.contains("plan-sub") ? 3 : 2);
const headText = (h) => {
  const copy = (h.querySelector(":scope > .ps-title") ?? h).cloneNode(true);
  for (const b of copy.querySelectorAll(".ver-badge, .ver-oldbtn, .ver-gone, .ver-old")) b.remove(); // the New / Changed badge and the fold controls of a revised plan are not part of the heading
  return clip((copy.textContent ?? "").replaceAll("⁠", "").replace(/\s+/g, " ").trim(), 120);
};
// The headings above `node` (outermost first, at most 6). For a plan the bold step title that starts the node's list item / paragraph comes last
function sectionPath(heads, node, plan) {
  const stack = [];
  for (const h of heads) {
    if (!(h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    const level = headLevel(h);
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    stack.push({ level, text: headText(h) });
  }
  const path = stack.map((x) => x.text).filter(Boolean);
  if (plan) {
    const block = (node.nodeType === 1 ? node : node.parentElement)?.closest("li, p");
    const first = block?.firstElementChild;
    if (first && /^(STRONG|B)$/.test(first.tagName) && (block.textContent ?? "").trimStart().startsWith((first.textContent ?? "").trim())) {
      const step = clip((first.textContent ?? "").replace(/\s+/g, " ").trim(), 120);
      if (step && path.at(-1) !== step) path.push(step);
    }
  }
  return path.slice(-6);
}
const commonTail = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; };
const commonHead = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };

// Find the span of a text comment in the current text. Candidates are scored by prefix / suffix; one inside the same section wins first
function findQuote(idx, heads, c, plan) {
  const q = c.quote;
  if (!q) return null;
  const at = [];
  for (let i = idx.text.indexOf(q); i >= 0 && at.length < 200; i = idx.text.indexOf(q, i + 1)) at.push(i);
  if (!at.length) return null;
  const want = (c.section ?? []).join("\n");
  let best = at[0];
  let bestScore = -1;
  for (const i of at) {
    let score = commonTail(idx.text.slice(Math.max(0, i - 64), i), c.prefix ?? "") + commonHead(idx.text.slice(i + q.length, i + q.length + 64), c.suffix ?? "");
    if (want && at.length > 1) {
      const seg = segAt(idx, i);
      if (seg && sectionPath(heads, seg.node, plan).join("\n") === want) score += 1000;
    }
    if (score > bestScore) { best = i; bestScore = score; }
  }
  return { s: best, e: best + q.length };
}

// ---- Highlights and badges ----

const cmtRanges = new Map(); // comment id -> Range (text comments that were found)
let cmtLayer = null;
let cmtFrame = 0;
let cmtFull = false;

// Schedule a repaint (full: find every text comment again first)
function reanchorSoon(full = true) {
  cmtFull ||= full;
  if (cmtFrame) return;
  cmtFrame = requestAnimationFrame(() => {
    cmtFrame = 0;
    const f = cmtFull;
    cmtFull = false;
    if (f) reanchor(); else paintComments();
  });
}
// After a left column render has fully finished (the async enhancement too)
function settleComments(left, d) {
  reanchorSoon();
  const waits = [left, d?.kind === "answer_question" ? modelFor(d).enhanced : null].filter(Boolean);
  if (waits.length) Promise.all(waits).catch(() => {}).then(() => reanchorSoon());
  watchLeft();
}
const leftWatcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => reanchorSoon(false)) : null;
function watchLeft() {
  if (!leftWatcher) return;
  leftWatcher.disconnect();
  for (const child of $("background").children) if (!child.classList.contains("cmt-layer")) leftWatcher.observe(child);
}
window.addEventListener("resize", () => reanchorSoon(false));
document.addEventListener("toggle", () => reanchorSoon(), true); // a <details> opened or closed

// Find every text comment again. A comment that cannot be found is kept and marked orphan; one found again loses the mark
function reanchor() {
  const tgt = commentTarget();
  cmtRanges.clear();
  if (!tgt) { paintComments(); return; }
  const dr = draftOf(tgt.d);
  const texts = dr.comments.filter((c) => c.kind === "text" && c.source.kind !== "page");
  let flipped = false;
  // a comment on a page or an image has no text to find: it is anchored while the frame / image of that file is still on the page
  for (const c of dr.comments) {
    if (c.source.kind !== "page" && c.source.kind !== "image") continue;
    const here = !c.source.file || !!anchorOf(c);
    if (here && c.orphan) { delete c.orphan; flipped = true; } else if (!here && !c.orphan) { c.orphan = true; flipped = true; }
  }
  if (texts.length) {
    const root = $("background");
    const idx = textIndex(root);
    const heads = [...root.querySelectorAll(CMT_HEAD)];
    for (const c of texts) {
      const hit = findQuote(idx, heads, c, tgt.source === "plan");
      const range = hit && rangeOfSpan(idx, hit.s, hit.e);
      if (range) { cmtRanges.set(c.id, range); if (c.orphan) { delete c.orphan; flipped = true; } }
      else if (!c.orphan) { c.orphan = true; flipped = true; }
    }
  }
  if (flipped) { saveComments(tgt.d.id, dr.comments); rerenderPlanCard(tgt.d); }
  paintComments();
}

function rectOfRange(range) {
  const r = range.getClientRects()[0];
  if (r && (r.width || r.height)) return { r, folded: false };
  // inside a closed <details>: the badge sits at the outermost closed summary
  let closed = null;
  for (let p = range.startContainer.parentElement; p && p !== $("background"); p = p.parentElement) if (p.tagName === "DETAILS" && !p.open) closed = p;
  const s = closed?.firstElementChild?.getBoundingClientRect();
  return s && (s.width || s.height) ? { r: s, folded: true } : null;
}

function paintComments() {
  paintLightbox();
  const root = $("background");
  const tgt = commentTarget();
  const list = tgt ? draftOf(tgt.d).comments : [];
  if (typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function") {
    const ranges = [...cmtRanges.values()].filter((r) => r.startContainer.isConnected);
    if (ranges.length) CSS.highlights.set("ukagai-comment", new Highlight(...ranges)); else CSS.highlights.delete("ukagai-comment");
  }
  cmtLayer = root.querySelector(":scope > .cmt-layer");
  if (!list.length) { cmtLayer?.remove(); syncFrameMarks(); return; }
  if (!cmtLayer) cmtLayer = el("div", { class: "cmt-layer", "aria-hidden": "false" });
  if (cmtLayer.parentElement !== root || root.lastElementChild !== cmtLayer) root.append(cmtLayer);
  const box = root.getBoundingClientRect();
  const badges = [];
  const perFrame = new Map(); // a frame's badges sit side by side along its top edge
  list.forEach((c, i) => {
    if (c.source.kind === "page" || c.source.kind === "image") { paintOther(badges, box, root, c, i, perFrame); return; }
    const range = cmtRanges.get(c.id);
    const hit = range && rectOfRange(range);
    if (!hit) return;
    badges.push(el("button", {
      class: "cmt-badge" + (hit.folded ? " folded" : ""), type: "button", tabindex: "-1", "data-id": c.id, "aria-label": `${t("cmt_aria")} ${i + 1}`, text: String(i + 1),
      style: `left:${Math.round(hit.r.left - box.left + root.scrollLeft - 8)}px;top:${Math.round(hit.r.top - box.top + root.scrollTop - 9)}px`,
      onclick: () => focusComment(c.id),
    }));
  });
  cmtLayer.replaceChildren(...badges);
  syncFrameMarks();
}

// The frame (page comments) or the image (region comments) of a comment's file in the left column, or null
const fileOfUrl = (url) => {
  try {
    const u = new URL(url, location.href);
    if (u.pathname !== "/api/files") return "";
    const written = (u.searchParams.get("path") ?? "").replace(/[\u0000-\u001f\u007f]/g, "");
    if (written.startsWith("/")) return written;
    const decision = u.searchParams.get("decision");
    const d = decision ? decisions.get(decision) : null;
    const doc = (d?.explanation?.path ?? d?.request?.planFilePath ?? "").replace(/#ukagai-explain$/, "");
    if (!doc.startsWith("/")) return written; // a plan file card: the plans folder is not known here, the written path stays relative
    const parts = doc.split("/").slice(0, -1);
    for (const seg of written.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); }
    return (parts.join("/") || "/").replace(/[\u0000-\u001f\u007f]/g, "");
  } catch { return ""; }
};
const frameFile = (frame) => fileOfUrl(frame.getAttribute("src") ?? "");
function anchorOf(c) {
  const root = $("background");
  const sel = c.source.kind === "image" ? "figure.doc-img img" : "iframe.doc-frame-view";
  return [...root.querySelectorAll(sel)].find((x) => (c.source.kind === "image" ? fileOfUrl(x.getAttribute("src") ?? "") : frameFile(x)) === (c.source.file ?? "")) ?? null;
}
// Badges (and, for a region, its outline) of a comment on a page or an image, drawn in the same layer
function paintOther(badges, box, root, c, i, perFrame) {
  const x = anchorOf(c);
  if (!x) return;
  const r = x.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const at = (left, top, cls) => el("button", {
    class: `cmt-badge${cls}`, type: "button", tabindex: "-1", "data-id": c.id, "aria-label": `${t("cmt_aria")} ${i + 1}`, text: String(i + 1),
    style: `left:${Math.round(left - box.left + root.scrollLeft)}px;top:${Math.round(top - box.top + root.scrollTop)}px`,
    onclick: () => focusComment(c.id),
  });
  if (c.kind === "region" && c.rect && x.naturalWidth) {
    const k = r.width / x.naturalWidth;
    const rl = r.left + c.rect.x * k;
    const rt = r.top + c.rect.y * k;
    badges.push(el("div", { class: "rg-box", style: `left:${Math.round(rl - box.left + root.scrollLeft)}px;top:${Math.round(rt - box.top + root.scrollTop)}px;width:${Math.max(2, Math.round(c.rect.w * k))}px;height:${Math.max(2, Math.round(c.rect.h * k))}px` }));
    badges.push(at(rl - 8, rt - 9, ""));
    return;
  }
  const n = perFrame.get(x) ?? 0;
  perFrame.set(x, n + 1);
  badges.push(at(r.left + 6 + n * 21, r.top - 9, ""));
}

// A frame's document (re)loaded: its helper starts with nothing, so the marks and a pick still on (the button shows it) are sent again
function frameLoaded(frame) {
  syncFrameMarks(frame, true);
  if (picking() === frame) frame.contentWindow?.postMessage({ ukagai: "pick", on: true }, "*");
}

// Tell a frame which elements carry comments (it outlines them). Only a changed list is sent; `force` after the frame (re)loaded
function syncFrameMarks(only, force = false) {
  const tgt = commentTarget(true);
  const list = tgt ? draftOf(tgt.d).comments : [];
  const frames = only ? [only] : [...document.querySelectorAll("iframe.doc-frame-view, iframe.frame-full")];
  for (const f of frames) {
    if (!f.isConnected || !f.contentWindow) continue;
    const file = frameFile(f);
    const items = [];
    list.forEach((c, i) => { if (c.source.kind === "page" && c.selector && (c.source.file ?? "") === file) items.push({ n: i + 1, sel: c.selector }); });
    const key = JSON.stringify(items);
    if (!force && f._marks === key) continue;
    f._marks = key;
    f.contentWindow.postMessage({ ukagai: "marks", items }, "*");
  }
}

// ---- Making a comment from the selection ----

// Build a text comment from the selection in the left column and open the popover for it. true when it did
function commentFromSelection() {
  const tgt = commentTarget();
  if (!tgt) return false;
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return false;
  const range = sel.getRangeAt(0);
  const root = $("background");
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
  for (const x of root.querySelectorAll("svg, button, input, textarea, select")) if (!x.closest(".cmt-layer") && range.intersectsNode(x)) return false;
  for (const x of root.querySelectorAll(".md-peek")) if (range.intersectsNode(x)) return false; // a file shown in a folded box is not part of the explanation
  const idx = textIndex(root);
  const span = spanOfRange(idx, range);
  if (!span) return false;
  const dr = draftOf(tgt.d);
  if (dr.comments.length >= COMMENTS_MAX) { toast(t("cmt_max", { max: COMMENTS_MAX }), { kind: "lost" }); return true; }
  const seg = segAt(idx, span.s);
  const draft = {
    id: cmtId(), kind: "text", source: { kind: tgt.source },
    quote: idx.text.slice(span.s, span.e),
    prefix: idx.text.slice(Math.max(0, span.s - 64), span.s),
    suffix: idx.text.slice(span.e, span.e + 64),
    note: "",
  };
  const section = seg ? sectionPath([...root.querySelectorAll(CMT_HEAD)], seg.node, tgt.source === "plan") : [];
  if (section.length) draft.section = section;
  const rect = range.getBoundingClientRect();
  sel.removeAllRanges();
  const asking = aside.canAsk() ? () => aside.ask({ source: tgt.source, text: draft.quote }) : undefined; // the same selection, as a side question
  openCommentPopover(rect, draft, { n: dr.comments.length + 1, onSave: (note) => addComment(tgt, { ...draft, note }), onAsk: asking });
  return true;
}

// Add a finished comment of any kind (the later pickers call this with their own comment)
function addComment(tgt, comment) {
  const dr = draftOf(tgt.d);
  if (dr.comments.length >= COMMENTS_MAX) return;
  dr.comments.push(comment);
  if (dr.comments.length === 1 && tgt.d.kind === "approve_plan" && !tgt.d.readonly) dr.cursor = 1; // the instruction card
  commentsChanged(tgt.d);
}
function commentsChanged(d) {
  saveComments(d.id, draftOf(d).comments);
  reanchor();
  rerenderPlanCard(d);
}
function removeComment(id) {
  const tgt = commentTarget();
  if (!tgt) return;
  const dr = draftOf(tgt.d);
  dr.comments = dr.comments.filter((c) => c.id !== id);
  commentsChanged(tgt.d);
}
function editComment(tgt, c, rect) {
  const dr = draftOf(tgt.d);
  openCommentPopover(rect, { ...c }, {
    n: dr.comments.indexOf(c) + 1,
    onSave: (note) => { c.note = note; commentsChanged(tgt.d); },
    onDelete: () => removeComment(c.id),
  });
}

// Scroll the left column to the comment (unfolding its plan section) and reopen its popover
function focusComment(id) {
  const tgt = commentTarget();
  const c = tgt && draftOf(tgt.d).comments.find((x) => x.id === id);
  if (!c) return;
  const range = cmtRanges.get(id);
  let rect = document.querySelector(`#decision .cmt-row[data-id="${id}"]`)?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, 80, 1, 1);
  if (range) {
    for (let p = range.startContainer.parentElement; p && p !== $("background"); p = p.parentElement) {
      if (p.tagName !== "DETAILS") continue;
      if (p.dataset.i != null) planSetOpen(tgt.d, Number(p.dataset.i), true); else p.open = true;
    }
    range.startContainer.parentElement.scrollIntoView({ block: "center" });
    const r = range.getBoundingClientRect();
    if (r.width || r.height) rect = r;
    reanchorSoon(false);
  }
  editComment(tgt, c, rect);
}

// `m`: comment on the selection, else move to the comment list
function commentKey() {
  if (commentFromSelection()) return;
  const row = document.querySelector("#decision .cmt-row");
  if (row) row.focus();
  else toast(t("cmt_none_hint"));
}

$("background").addEventListener("mouseup", (ev) => {
  if (ev.target instanceof Element && ev.target.closest(".cmt-badge")) return;
  if (pop && pop.ta.value.trim()) return; // a note is half written: keep that popover
  setTimeout(commentFromSelection, 0);
});

// ---- Comments on a page in a frame and on a region of an image ----

// A frame element is picked with the frame helper (src/serve/frame-helper.ts): the parent turns picking on, the helper outlines what the pointer is over and reports the click.
// Text selected inside the page is reported by the helper on mouseup. Without the helper (FRAME_SCRIPTS false) the button comments on the whole page.
let pickFrame = null; // the iframe that is picking now
const picking = () => (pickFrame?.isConnected ? pickFrame : null);
const frameOfButton = (b) => b.closest(".doc-frame")?.querySelector("iframe.doc-frame-view") ?? (overlay?.kind === "frame" ? overlay.frame : null);

function framePickButton(cls) {
  const label = t(FRAME_SCRIPTS ? "cmt_pick" : "cmt_page");
  return el("button", { class: cls, type: "button", "aria-pressed": "false", title: label, "aria-label": label }, icon("message-square"), el("span", { class: "btn-text", text: label }));
}
function setPick(frame, on, notify = true) {
  const prev = picking();
  if (notify && prev && (prev !== frame || !on)) prev.contentWindow?.postMessage({ ukagai: "pick", on: false }, "*");
  pickFrame = on ? frame : null;
  if (notify && on) { frame.contentWindow?.postMessage({ ukagai: "pick", on: true }, "*"); toast(t("cmt_pick_on")); }
  for (const b of document.querySelectorAll("button.doc-frame-pick, button.frame-pick")) {
    const hot = !!pickFrame && frameOfButton(b) === pickFrame;
    b.setAttribute("aria-pressed", String(hot));
    b.classList.toggle("on", hot);
  }
}
function framePick(btn) {
  const frame = frameOfButton(btn);
  const tgt = commentTarget(true);
  if (!frame || !tgt) return;
  if (!FRAME_SCRIPTS) { pageComment(tgt, frame); return; }
  setPick(frame, picking() !== frame);
}
// Esc ends picking before anything else sees it (the helper does the same when the focus is inside the frame)
document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape" || !picking() || pop) return;
  ev.preventDefault();
  ev.stopPropagation();
  setPick(picking(), false);
}, true);

const draftFile = (file) => (file && file.length <= 300 ? { file } : {});
// A comment on the whole page (no frame helper to pick an element with)
function pageComment(tgt, frame) {
  const dr = draftOf(tgt.d);
  if (dr.comments.length >= COMMENTS_MAX) { toast(t("cmt_max", { max: COMMENTS_MAX }), { kind: "lost" }); return; }
  const title = clip(frame.getAttribute("title") ?? "", 120);
  const draft = { id: cmtId(), kind: "element", source: { kind: "page", ...draftFile(frameFile(frame)) }, ...(title ? { text: title } : {}), note: "" };
  openCommentPopover(frame.getBoundingClientRect(), draft, { n: dr.comments.length + 1, onSave: (note) => addComment(tgt, { ...draft, note }) });
}

// A report from the helper of `frame` (`d` is untrusted: every field is checked and clipped here). true when it was one of the comment messages
function frameComment(frame, d) {
  if (d.ukagai === "pick-cancel") { if (picking() === frame) setPick(frame, false, false); return true; }
  const picked = d.ukagai === "picked";
  if (!picked && d.ukagai !== "selected") return false;
  if (picked) { if (picking() !== frame) return true; setPick(frame, false, false); } // the helper turns picking off after one pick
  const cap = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const r = d.rect;
  if (!r || typeof r !== "object" || !["x", "y", "w", "h"].every((k) => typeof r[k] === "number" && Number.isFinite(r[k]) && Math.abs(r[k]) <= 1e6)) return true;
  const tgt = commentTarget(true);
  if (!tgt || (pop && pop.ta.value.trim())) return true;
  const dr = draftOf(tgt.d);
  if (dr.comments.length >= COMMENTS_MAX) { toast(t("cmt_max", { max: COMMENTS_MAX }), { kind: "lost" }); return true; }
  const draft = { id: cmtId(), kind: picked ? "element" : "text", source: { kind: "page", ...draftFile(frameFile(frame)) }, note: "" };
  const sel = cap(d.sel, 200);
  if (sel && !/[\u0000-\u001f]/.test(sel)) draft.selector = sel;
  if (picked) {
    const tag = cap(d.tag, 40);
    const text = cap(d.text, 120).trim();
    if (/^[a-z][a-z0-9-]*$/.test(tag)) draft.tag = tag;
    if (text) draft.text = text;
  } else {
    const quote = cap(d.quote, 500).trim();
    if (!quote) return true;
    draft.quote = quote;
    const prefix = cap(d.prefix, 64);
    const suffix = cap(d.suffix, 64);
    if (prefix) draft.prefix = prefix;
    if (suffix) draft.suffix = suffix;
  }
  // the helper's rect is in the frame's viewport pixels (getBoundingClientRect already includes the helper's zoom), so the frame's own position is all that is added
  const fr = frame.getBoundingClientRect();
  const within = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const left = within(fr.left + r.x, fr.left, fr.right);
  const top = within(fr.top + r.y, fr.top, fr.bottom);
  const anchor = { left, top, right: within(fr.left + r.x + r.w, left, fr.right), bottom: within(fr.top + r.y + r.h, top, fr.bottom) };
  openCommentPopover(anchor, draft, { n: dr.comments.length + 1, onSave: (note) => addComment(tgt, { ...draft, note }) });
  return true;
}

// Regions: a pointer drag of more than 4 px on a document image (inline or in the lightbox) draws a dashed rectangle; a plain click still opens the lightbox
const DRAG_MIN = 4;
let drag = null; // { img, x, y, on, box }
const dragRect = (g, x, y) => {
  const ir = g.img.getBoundingClientRect();
  const within = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const x0 = within(Math.min(g.x, x), ir.left, ir.right);
  const x1 = within(Math.max(g.x, x), ir.left, ir.right);
  const y0 = within(Math.min(g.y, y), ir.top, ir.bottom);
  const y1 = within(Math.max(g.y, y), ir.top, ir.bottom);
  return { left: x0, top: y0, right: x1, bottom: y1, ir };
};
document.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0 || !ev.isPrimary || !(ev.target instanceof Element)) return;
  const img = ev.target.closest(".doc-img-open img, img.lightbox-img");
  if (!img || !commentTarget(true)) return;
  drag = { img, x: ev.clientX, y: ev.clientY, on: false, box: null };
});
document.addEventListener("pointermove", (ev) => {
  if (!drag) return;
  if (!drag.on && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) <= DRAG_MIN) return;
  drag.on = true;
  drag.box ??= document.body.appendChild(el("div", { class: "rg-draw" }));
  const r = dragRect(drag, ev.clientX, ev.clientY);
  drag.box.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.right - r.left}px;height:${r.bottom - r.top}px`;
});
document.addEventListener("pointerup", (ev) => {
  const g = drag;
  drag = null;
  g?.box?.remove();
  if (!g?.on) return;
  // the click that follows a drag must not open (or close) the lightbox
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
  document.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => document.removeEventListener("click", swallow, true), 0);
  regionComment(g.img, dragRect(g, ev.clientX, ev.clientY));
});
document.addEventListener("pointercancel", () => { drag?.box?.remove(); drag = null; });

// `r`: the dragged rectangle in viewport pixels (+ the image's rect); the comment's rect is in the image's natural pixels
function regionComment(img, r) {
  const tgt = commentTarget(true);
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!tgt || !nw || !nh || !r.ir.width || !r.ir.height) return;
  const dr = draftOf(tgt.d);
  if (dr.comments.length >= COMMENTS_MAX) { toast(t("cmt_max", { max: COMMENTS_MAX }), { kind: "lost" }); return; }
  const kx = nw / r.ir.width;
  const ky = nh / r.ir.height;
  const x = Math.min(nw - 1, Math.max(0, Math.round((r.left - r.ir.left) * kx)));
  const y = Math.min(nh - 1, Math.max(0, Math.round((r.top - r.ir.top) * ky)));
  const rect = { x, y, w: Math.max(1, Math.min(nw - x, Math.round((r.right - r.left) * kx))), h: Math.max(1, Math.min(nh - y, Math.round((r.bottom - r.top) * ky))) };
  const draft = { id: cmtId(), kind: "region", source: { kind: "image", ...draftFile(fileOfUrl(img.getAttribute("src") ?? "")) }, rect, note: "" };
  openCommentPopover(r, draft, {
    n: dr.comments.length + 1, async: true,
    onSave: async (note) => addComment(tgt, { ...draft, mark: await uploadMark(tgt.d, img, rect), note }),
  });
}

// The region plus padding (max(64 px, half the region) per axis, kept inside the image), the region outlined in red, long edge at most 2048: saved by the server, which returns its id
async function uploadMark(d, img, rect) {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const padX = Math.max(64, Math.round(rect.w / 2));
  const padY = Math.max(64, Math.round(rect.h / 2));
  const cx = Math.max(0, rect.x - padX);
  const cy = Math.max(0, rect.y - padY);
  const cw = Math.min(nw, rect.x + rect.w + padX) - cx;
  const ch = Math.min(nh, rect.y + rect.h + padY) - cy;
  const scale = Math.min(1, 2048 / Math.max(cw, ch));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cw * scale));
  canvas.height = Math.max(1, Math.round(ch * scale));
  const g = canvas.getContext("2d");
  g.drawImage(img, cx, cy, cw, ch, 0, 0, canvas.width, canvas.height);
  g.strokeStyle = "#dc2626";
  g.lineWidth = 3;
  g.strokeRect((rect.x - cx) * scale, (rect.y - cy) * scale, rect.w * scale, rect.h * scale);
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("no image");
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  const png = url.slice(url.indexOf(",") + 1);
  const { id } = await post("/api/marks", isPlanId(d.id) ? { plan: planNameOf(d.id), png } : { decision: d.id, png });
  return id;
}

// The regions of the comments on the lightbox's image (outlined with their numbers; percentages, so a resize needs no repaint)
function paintLightbox() {
  if (overlay?.kind !== "lightbox") return;
  const { img, layer } = overlay;
  const tgt = commentTarget(true);
  const file = fileOfUrl(img.getAttribute("src") ?? "");
  const boxes = [];
  (tgt ? draftOf(tgt.d).comments : []).forEach((c, i) => {
    if (c.kind !== "region" || !c.rect || c.source.kind !== "image" || (c.source.file ?? "") !== file || !img.naturalWidth) return;
    const pc = (v, of) => `${(v / of) * 100}%`;
    boxes.push(el("div", { class: "rg-box", style: `left:${pc(c.rect.x, img.naturalWidth)};top:${pc(c.rect.y, img.naturalHeight)};width:${pc(c.rect.w, img.naturalWidth)};height:${pc(c.rect.h, img.naturalHeight)}` },
      el("span", { class: "cmt-n", text: String(i + 1) })));
  });
  layer.replaceChildren(...boxes);
}

// ---- The popover ----

let pop = null; // { el, ta, close }
function closeCommentPopover() {
  pop?.close();
}

// Open the comment popover just below `anchorRect` (above when there is no room): a header (number + quote / element / region), a textarea, and Cancel / Add
// (Save + Delete when editing). `draft` is a Comment (its note may be empty); `n` is its number in the list.
// Esc and ⌘/Ctrl+Enter never reach the global key handler. Clicking outside closes it when the note is empty and leaves it open otherwise.
// onSave(note) gets the trimmed note; onDelete (editing only) shows a Delete button
// `async: true`: onSave returns a promise; the popover waits (buttons and Esc are off), closes when it resolves and shows the error and stays open when it rejects
function openCommentPopover(anchorRect, draft, { onSave, onDelete, onAsk, n = 1, async = false } = {}) {
  closeCommentPopover();
  const label = draft.kind === "text" ? `“${clip(draft.quote ?? "", 80)}”`
    : draft.kind === "element" ? `${draft.selector ? (draft.tag ?? t("cmt_element")) : t("cmt_page_whole")}${draft.text ? ` “${clip(draft.text, 60)}”` : draft.selector ? ` ${clip(draft.selector, 60)}` : ""}`
    : t("cmt_region", { w: draft.rect?.w ?? 0, h: draft.rect?.h ?? 0, x: draft.rect?.x ?? 0, y: draft.rect?.y ?? 0 });
  const editing = !!draft.note || !!onDelete;
  draft = { ...draft, note: draft.note ?? "" };
  const add = el("button", { class: "btn primary", type: "button", disabled: !draft.note.trim(), onclick: () => save() }, el("span", { text: t(editing ? "cmt_save" : "cmt_add") }), el("kbd", { text: "⌘↵" }));
  const ta = el("textarea", {
    class: "cmt-pop-ta", rows: "3", maxlength: "1000", "aria-label": t("cmt_aria"), placeholder: t("cmt_placeholder"),
    oninput: () => { add.disabled = !ta.value.trim(); },
  });
  ta.value = draft.note ?? "";
  let busy = false;
  const err = el("div", { class: "cmt-pop-err", role: "alert", hidden: true });
  const root = el("div", { class: "cmt-pop", role: "dialog", "aria-label": t("cmt_aria") },
    el("div", { class: "cmt-pop-head" }, el("span", { class: "cmt-n", text: String(n) }), el("span", { class: "cmt-pop-q", title: label, text: label })),
    ta, err,
    el("div", { class: "cmt-pop-actions" },
      onDelete ? el("button", { class: "btn danger", type: "button", onclick: () => { if (busy) return; close(); onDelete(); } }, t("cmt_delete")) : null,
      el("span", { class: "grow" }),
      onAsk ? el("button", { class: "btn cmt-ask", type: "button", onclick: () => { if (busy) return; close(); onAsk(); } }, el("span", { text: t("aside_btn") })) : null,
      el("button", { class: "btn", type: "button", onclick: () => { if (!busy) close(); } }, el("span", { text: t("cmt_cancel") }), el("kbd", { text: "Esc" })),
      add));
  const save = async () => {
    const note = ta.value.trim().slice(0, 1000);
    if (!note || busy) return;
    if (!async) { close(); onSave?.(note); return; }
    busy = true;
    err.hidden = true;
    add.disabled = true;
    ta.disabled = true;
    try {
      await onSave(note);
      busy = false;
      close();
    } catch (e) {
      busy = false;
      ta.disabled = false;
      add.disabled = false;
      err.textContent = t("cmt_upload_failed", { error: e?.message ?? String(e) });
      err.hidden = false;
      ta.focus();
    }
  };
  // In the capture phase on the document: nothing typed while the popover is open reaches the global key handler (Esc on a plan card would move on)
  const onKey = (ev) => {
    ev.stopPropagation();
    if (ev.key === "Escape") { ev.preventDefault(); if (!busy) close(); }
    else if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey) && !ev.isComposing) { ev.preventDefault(); save(); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "c" && ev.target === ta && !ta.value && draft.quote) {
      ev.preventDefault();
      navigator.clipboard?.writeText(draft.quote).then(() => toast(t("copied")), () => toast(t("copy_failed")));
    }
  };
  const onDown = (ev) => {
    if (busy || root.contains(ev.target) || ta.value.trim()) return;
    if (ev.target instanceof Element && ev.target.closest(".cmt-badge")) return; // the badge reopens its own popover after this one closes
    close();
  };
  const close = () => {
    if (pop?.el !== root) return;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onDown, true);
    window.removeEventListener("resize", place);
    root.remove();
    pop = null;
  };
  const place = () => {
    const w = Math.min(340, innerWidth - 16);
    root.style.width = `${w}px`;
    const h = root.offsetHeight;
    const left = Math.max(8, Math.min(innerWidth - w - 8, anchorRect.left));
    let top = anchorRect.bottom + 8;
    if (top + h > innerHeight - 8 && anchorRect.top - h - 8 >= 8) top = anchorRect.top - h - 8;
    root.style.left = `${left}px`;
    root.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top))}px`;
  };
  (document.fullscreenElement ?? document.body).append(root); // in the browser's full screen only that element and its children are shown
  pop = { el: root, ta, close };
  place();
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onDown, true);
  window.addEventListener("resize", place);
  ta.focus();
  return pop;
}

// ---- The right column ----

// "where" of a comment in the list: section › "quote" / the element / the region
function commentWhere(c) {
  if (c.kind === "text") return [...(c.section ?? []), `“${clip(c.quote ?? "", 60)}”`].join(" › ");
  if (c.kind === "element") return `${c.selector ? (c.tag ?? t("cmt_element")) : t("cmt_page_whole")}${c.text ? ` “${clip(c.text, 40)}”` : c.selector ? ` ${clip(c.selector, 40)}` : ""}`;
  return t("cmt_region", { w: c.rect?.w ?? 0, h: c.rect?.h ?? 0, x: c.rect?.x ?? 0, y: c.rect?.y ?? 0 });
}

// The comments of a card: number, where, the note; a click goes to the comment (and reopens its popover), ✕ removes it
function commentList(d, dr) {
  const list = el("ul", { class: "cmt-list", "aria-label": t("cmt_list_aria") });
  dr.comments.forEach((c, i) => {
    const row = el("li", {
      class: "cmt-row" + (c.orphan ? " orphan" : ""), tabindex: "0", "data-id": c.id,
      onclick: (ev) => { if (!ev.target.closest(".cmt-del")) focusComment(c.id); },
      onkeydown: (ev) => {
        if (ev.target !== row) return;
        if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); focusComment(c.id); }
        else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); ev.stopPropagation(); (ev.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling)?.focus(); }
        else if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); ev.stopPropagation(); removeComment(c.id); }
        else if (ev.key === "Escape") { ev.stopPropagation(); row.blur(); }
      },
    },
      el("span", { class: "cmt-n", text: String(i + 1) }),
      el("div", { class: "cmt-body" },
        el("div", { class: "cmt-where", title: commentWhere(c), text: commentWhere(c) }),
        c.orphan ? el("div", { class: "cmt-orphan", text: t(c.kind === "text" && (c.source.kind === "plan" || c.source.kind === "explanation") ? "cmt_orphan" : "cmt_orphan_shown") }) : null,
        el("div", { class: "cmt-note", text: c.note })),
      el("button", { class: "cmt-del", type: "button", tabindex: "-1", "aria-label": t("cmt_remove"), title: t("cmt_remove"), text: "✕", onclick: () => removeComment(c.id) }));
    list.append(row);
  });
  return list;
}

// A question: a strip above the option cards, the list folded inside it
function commentStrip(d, dr) {
  return el("details", { class: "cmt-strip" }, el("summary", { text: count("cmt_go_with", dr.comments.length) }), commentList(d, dr));
}

// Plan Approve: with comments waiting, a second press within the confirm window discards them
function approvePlan(d, dr) {
  if (dr.comments.length && dr.confirmKey !== "approve") { armConfirm(d, dr, "approve"); return; }
  clearConfirm(dr);
  send(d, { approve: true, set_mode_auto: true });
}

// A rough count of the characters the server will add (it is authoritative: a 400 too_long says the real numbers)
function commentsTextLength(list) {
  let n = `The human left ${list.length} comments:`.length;
  list.forEach((c, i) => {
    const what = c.quote ?? c.text ?? c.selector ?? "";
    const inText = c.kind === "text" && (c.source.kind === "plan" || c.source.kind === "explanation");
    const orphanNote = inText ? " (no longer in the current text)" : " (no longer shown)";
    const where = `${i + 1}. ${c.source.kind} ${c.source.file ?? ""}, "${(c.section ?? []).join(" > ")}": ${JSON.stringify(what.length > 160 ? what.slice(0, 160) + "…" : what)}${c.orphan ? orphanNote : ""}`;
    n += 1 + where.length + 6 + c.note.length + 5 * (c.note.split("\n").length - 1);
  });
  return n;
}

// ---- Instruct: tell the agent to do something before the plan is approved (approval card) or while it is still writing it (plan file card) ----

// The presets as chips (also rebuilt when the settings change). A chip puts its text in the box; the same chip again sends it
function fillChips() {
  for (const box of document.querySelectorAll(".instruct-chips")) {
    const { ta, send } = box._ctx;
    box.replaceChildren(...settings.plans.instruction_presets.map((p) => el("button", {
      class: "chip", type: "button", title: p, text: p,
      onclick: () => {
        if (ta.value === p) { if (p.trim()) send(p.trim()); return; }
        ta.value = p;
        ta.dispatchEvent(new Event("input"));
        ta.focus();
        const n = ta.value.length;
        ta.setSelectionRange(n, n);
      },
    })));
    box.hidden = !box.children.length;
  }
}

// The card: chips above a textarea (Enter sends, Shift+Enter a new line), and a Send button; always shown, like the free-text card of a question.
// `dr.instruct` keeps the text across a re-render. `onSend(text)` returns a promise; until it settles the box is busy (textarea, Send and chips disabled, a second Enter or click does nothing)
// A click anywhere on the card (not on a chip / Send) focuses the box. Returns { card, ta }
function instructCard(dr, onSend, d) {
  const n = dr.comments.length;
  const sendText = async (text) => {
    if (dr.sending || (!text && !dr.comments.length)) return;
    dr.sending = true;
    setBusy(true);
    try { await onSend(text, dr.comments.length ? dr.comments : undefined); } finally { dr.sending = false; setBusy(false); }
  };
  const canSend = () => !!ta.value.trim() || !!dr.comments.length;
  const setBusy = (on) => {
    ta.disabled = on;
    go.disabled = on || !canSend();
    for (const c of box.querySelectorAll(".chip")) c.disabled = on;
  };
  const send = () => sendText(ta.value.trim());
  const go = el("button", { class: "btn primary", type: "button", id: "instruct-send", disabled: !dr.instruct.trim() && !n, text: t("send_instruction"), onclick: send });
  const budget = n ? el("div", { class: "cmt-budget" }) : null;
  const showBudget = () => {
    if (!budget) return;
    const left = INSTRUCTION_BUDGET - commentsTextLength(dr.comments) - (ta.value.trim() ? ta.value.trim().length + 2 : 0);
    budget.textContent = left >= 0 ? t("cmt_budget", { n: left }) : t("cmt_over", { n: -left });
    budget.classList.toggle("over", left < 0);
  };
  const ta = el("textarea", {
    id: "instruct", rows: n ? "2" : "3", "aria-label": t("instruct_aria"), placeholder: t(n ? "cmt_overall_placeholder" : "instruct_placeholder"),
    oninput: () => { dr.instruct = ta.value; go.disabled = !canSend(); showBudget(); },
    // a focus by hand (a click in the box, a chip) moves the cursor onto the card
    onfocus: () => { if (!autoFocusing) ui?.onInstructFocus?.(); },
    onkeydown: (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); if (canSend()) send(); }
    },
  });
  ta.value = dr.instruct;
  showBudget();
  const chips = el("div", { class: "instruct-chips" });
  chips._ctx = { ta, send: sendText };
  const box = el("div", { class: "instruct-box" }, n ? commentList(d, dr) : null, chips, ta, budget, go);
  const card = el("div", { class: "opt instruct-card" + (n ? " has-comments" : ""), "data-card": "instruct" }, el("div", { class: "grow" }, el("div", { class: "lab", text: n ? count("cmt_send", n) : t("instruct") }), box));
  card.addEventListener("click", (ev) => {
    if (ev.target === ta || ev.target.closest("button")) return;
    ui?.openInstruct?.();
  });
  queueMicrotask(fillChips);
  return { card, ta };
}

function rerenderPlanCard(d) {
  if (isPlanId(d.id)) { const pd = shownPlanPd(); if (pd) renderPlanRight(pd); } else renderRight(d);
}
// A plan file card: no decision waits, so the text goes to the session that writes the plan
async function sendPlanInstruct(pd, dr, text, comments) {
  try {
    const { delivered_via } = await post(`/api/plans/${encodeURIComponent(planNameOf(pd.id))}/instruct`, { ...(text ? { text } : {}), ...(comments ? { comments } : {}) });
    dr.instruct = "";
    dr.comments = [];
    dropComments(pd.id);
    reanchor();
    toast(t(delivered_via === "terminal" ? "plan_instruct_typed" : delivered_via === "message" ? "plan_instruct_message" : "plan_instruct_sent"), { kind: "ok" });
  } catch (e) {
    if (e.status === 409) toast(t("plan_instruct_stop_queued"), { kind: "lost", ms: 4000 }); // a stop is queued for the session
    else if (e.message === "too_long" && e.body) showBanner(t("cmt_too_long", { length: e.body.length, max: e.body.max }));
    else if (e.message !== "unauthorized") showBanner(t("send_failed", { message: e.message }));
  }
  if (shownId === pd.id) rerenderPlanCard(pd);
  refreshShownVersions(); // the instruction took a snapshot of the plan
}

function startReject() {
  ui?.startReject?.();
}

// ---- Markdown / Mermaid / diff ----
// (headings and labels below are matched in both English and Japanese)

function parseFrontMatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { fm: {}, body: md };
  const fm = {};
  const rows = m[1].split(/\r?\n/);
  for (let i = 0; i < rows.length; i++) {
    const kv = rows[i].match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    // `question: |` (a literal block scalar, `question` only): the indented lines that follow, trailing newlines stripped
    if (kv[1] === "question" && /^\|[+-]?$/.test(kv[2].trim())) {
      const block = [];
      let j = i + 1;
      while (j < rows.length && (rows[j].trim() === "" || /^[ \t]/.test(rows[j]))) block.push(rows[j++]);
      while (block.length && block[block.length - 1].trim() === "") block.pop();
      // exactly the common leading-whitespace prefix is removed; trailing spaces stay (as in YAML)
      let prefix = null;
      for (const l of block.filter((x) => x.trim() !== "").map((x) => /^[ \t]*/.exec(x)[0])) {
        if (prefix === null) { prefix = l; continue; }
        let k = 0;
        while (k < prefix.length && k < l.length && prefix[k] === l[k]) k++;
        prefix = prefix.slice(0, k);
      }
      fm.question = block.map((l) => (l.startsWith(prefix ?? "") ? l.slice((prefix ?? "").length) : "")).join("\n");
      i = j - 1;
      continue;
    }
    fm[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { fm, body: md.slice(m[0].length) };
}

let mermaidSeq = 0; // idPrefix of each pele diagram

// Color the diagram nodes whose label is an option label: shape stroke and text fill in the option's color
function colorMermaid(svg, opts) {
  if (!opts.length) return;
  for (const t of svg.querySelectorAll("text.pele-label, text.pele-cluster-label, .pele-edge-label text")) {
    // multi-line labels are one <tspan> per line
    const spans = t.querySelectorAll("tspan");
    const text = [...(spans.length ? spans : [t])].map((x) => x.textContent ?? "").join(" ").replace(/\s+/g, " ").trim();
    if (!text || t.closest(".optcolored")) continue;
    const o = opts.find((x) => sameLabel(x.label, text));
    if (!o) continue;
    t.classList.add("optcolored");
    t.style.setProperty("fill", o.color, "important");
    // The owner: the node / cluster group; a cluster title that moved outside its frame points at it by data-id. An edge label has none
    let owner = t.closest(".pele-node, .pele-cluster");
    const title = t.closest(".pele-cluster-title");
    if (!owner && title?.dataset.id) owner = [...svg.querySelectorAll(".pele-cluster")].find((c) => c.dataset.id === title.dataset.id) ?? null;
    if (!owner) continue;
    for (const sh of owner.querySelectorAll(":scope > rect, :scope > polygon, :scope > path:not(.pele-divider), :scope > circle, :scope > ellipse")) {
      if (sh.closest(".pele-icon")) continue;
      sh.style.setProperty("stroke", o.color, "important");
      sh.style.setProperty("stroke-width", "3px", "important");
    }
  }
}

function renderMermaid(codeEl, opts = []) {
  const pre = codeEl.closest("pre") ?? codeEl;
  const source = codeEl.textContent ?? "";
  try {
    if (!window.pele) throw new Error(t("mermaid_missing"));
    // the font is passed (not --pele-font): pele measures text with it and draws with the same
    const { svg, width } = window.pele.render(source, { idPrefix: `mmd-${++mermaidSeq}`, fontFamily: getComputedStyle(document.getElementById("background") ?? document.body).fontFamily, links: false, images: false });
    const box = el("div", { class: "mermaid-ok" });
    box.innerHTML = svg;
    const el0 = box.querySelector(":scope > svg");
    if (el0) colorMermaid(el0, opts);
    if (width) box.dataset.natural = String(width);
    pre.replaceWith(box);
    refreshWide();
  } catch (e) {
    const msg = String(e?.message ?? e).split("\n")[0];
    pre.before(el("div", { class: "mermaid-err", text: t("mermaid_failed", { message: msg }) }));
    pre.textContent = source;
  }
}

// When a diagram's natural width exceeds 1.5x the column width, show a "Full width f" chip above it
const WIDE_RATIO = 1.5;
function refreshWide() {
  const full = document.body.classList.contains("fullwide");
  for (const box of document.querySelectorAll("#background .mermaid-ok")) {
    const natural = Number(box.dataset.natural || 0);
    const wide = full || (natural > 0 && natural > box.clientWidth * WIDE_RATIO && box.clientWidth > 0);
    box.classList.toggle("wide", wide);
    const chip = box.querySelector(".wide-chip");
    if (wide && !chip) box.prepend(el("button", { class: "wide-chip", type: "button", tabindex: "-1", onclick: () => setFullwide(!document.body.classList.contains("fullwide")) }, t("full_width")));
    else if (!wide && chip) chip.remove();
    const svg = box.querySelector(":scope > svg");
    if (svg) {
      if (full && natural) { svg.style.width = `${natural}px`; svg.style.maxWidth = "none"; svg.style.maxHeight = "none"; }
      else { svg.style.removeProperty("width"); svg.style.removeProperty("max-width"); svg.style.removeProperty("max-height"); }
    }
    const c2 = box.querySelector(".wide-chip");
    if (c2) c2.textContent = full ? t("back") : t("full_width");
  }
}

// Full-width view (hide the decision column and widen the background). Enter is disabled to prevent accidental submits
const hasWide = () => !!document.querySelector("#background .mermaid-ok.wide");
function setFullwide(on) {
  if (on && !hasWide()) return;
  document.body.classList.toggle("fullwide", on);
  document.activeElement?.blur?.();
  refreshWide();
}

// Fold a pre longer than 9 lines into <details>
function foldLongPre(container) {
  for (const pre of container.querySelectorAll("pre")) {
    if (pre.parentElement?.tagName === "DETAILS" && pre.parentElement.classList.contains("fold")) continue;
    const lines = (pre.textContent ?? "").replace(/\n$/, "").split("\n").length;
    if (lines <= FOLD_LINES) continue;
    const det = el("details", { class: "fold" }, el("summary", { text: t("show_code", { n: lines }) }));
    pre.replaceWith(det);
    det.append(pre);
  }
}

// Turn GitHub-style alerts (a blockquote starting with [!NOTE] etc.) into colored boxes. Safe to call repeatedly
const CALLOUTS = { NOTE: ["callout_note", "note"], TIP: ["callout_tip", "tip"], IMPORTANT: ["callout_important", "important"], WARNING: ["callout_warning", "warning"], CAUTION: ["callout_caution", "caution"] };
function callouts(container) {
  for (const bq of container.querySelectorAll("blockquote:not(.callout)")) {
    const p = bq.firstElementChild;
    const first = p?.firstChild;
    if (!p || p.tagName !== "P" || first?.nodeType !== Node.TEXT_NODE) continue;
    const m = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i.exec(first.textContent ?? "");
    if (!m) continue;
    const [labelKey, cls] = CALLOUTS[m[1].toUpperCase()];
    first.textContent = first.textContent.slice(m[0].length);
    // The title is the rest of the marker line (it may hold inline elements); the body starts on the next line
    const title = el("div", { class: "callout-label" });
    for (let n = p.firstChild; n; n = p.firstChild) {
      if (n.nodeName === "BR") { n.remove(); break; }
      if (n.nodeType === Node.TEXT_NODE) {
        const nl = n.data.indexOf("\n");
        if (nl >= 0) { title.append(n.data.slice(0, nl)); n.data = n.data.slice(nl + 1); break; }
      }
      title.append(n);
    }
    if (!title.textContent.trim()) title.replaceChildren(t(labelKey));
    if (!p.textContent.trim() && !p.children.length) p.remove();
    bq.classList.add("callout", cls);
    bq.prepend(title);
  }
}

// Clone a table cell keeping only the decoration (strong / em / code). Other elements keep just their contents
function inlineClone(node) {
  const out = document.createDocumentFragment();
  for (const c of node.childNodes) {
    if (c.nodeType === Node.TEXT_NODE) out.append(c.textContent ?? "");
    else if (c.nodeType === Node.ELEMENT_NODE) {
      const tag = c.tagName.toLowerCase();
      if (tag === "strong" || tag === "em" || tag === "code") {
        const e = document.createElement(tag);
        e.append(inlineClone(c));
        if (tag === "code") hyphenText(e);
        out.append(e);
      } else if (tag === "button" && c.classList.contains("fr-toggle")) continue; // the ▸ of a reference works in the document, not in a card
      else if (tag === "sup" && c.classList.contains("fn")) out.append(c.cloneNode(true));
      else if (tag === "br") out.append(" ");
      else out.append(inlineClone(c));
    }
  }
  return out;
}

// Words containing `-` in inline code (`--port` etc.) are not broken in the middle. Wrap each in a nowrap span and put <wbr> between words
// (long paths and commands wrap at the column width via overflow-wrap:anywhere). Code inside pre (the copy target) is left alone. textContent is unchanged
function hyphenText(node) {
  const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const targets = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.includes("-") && !n.parentElement.closest(".nb")) targets.push(n);
  for (const n of targets) {
    const parts = n.textContent.split(/(?<=[^-])(?=-)/);
    if (parts.length < 2 && !parts[0].includes("-")) continue;
    const frag = document.createDocumentFragment();
    parts.forEach((t, i) => {
      if (i > 0) frag.append(document.createElement("wbr"));
      if (t.includes("-")) frag.append(el("span", { class: "nb" }, t));
      else frag.append(t);
    });
    n.replaceWith(frag);
  }
}
// Keep the control character U+2060 out of copied selections (a remnant of earlier rendering; protects the paste target)
document.addEventListener("copy", (e) => {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !e.clipboardData) return;
  const text = sel.toString();
  if (!text.includes("\u2060")) return;
  e.clipboardData.setData("text/plain", text.replaceAll("\u2060", ""));
  e.preventDefault();
});
function softHyphens(root) {
  for (const code of root.querySelectorAll("code")) if (!code.closest("pre")) hyphenText(code);
}


// ---- Rich text: wrap matches in text nodes (terms, option labels, risk words, numbers, footnotes) ----

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SKIP_RICH = "pre, svg, .term, .term-undef, .optref, .fn, .fn-n, button, .risk-bad, .risk-undo, .num, .cbadge, .src-snip, .md-peek";

// Wrap every match of the global regex `re` in text nodes under root; make(m) returns the node to put in, or null to leave the text
function wrapText(root, re, make, skip = SKIP_RICH) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement?.closest(skip)) nodes.push(n);
  for (const n of nodes) {
    const text = n.textContent ?? "";
    re.lastIndex = 0;
    let last = 0;
    let frag = null;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[0] === "") { re.lastIndex++; continue; }
      const node = make(m);
      if (!node) continue;
      frag ??= document.createDocumentFragment();
      frag.append(text.slice(last, m.index), node);
      last = m.index + m[0].length;
    }
    if (frag) { frag.append(text.slice(last)); n.replaceWith(frag); }
  }
}

const wordEdge = (s) => (/^\w/.test(s) ? "(?<![\\w])" : "") + esc(s) + (/\w$/.test(s) ? "(?![\\w])" : "");

// Terms: longest match first, the first occurrence under each root only
function termMarks(root, terms) {
  const sorted = [...terms].sort((a, b) => b.term.length - a.term.length);
  const re = new RegExp(sorted.map((x) => wordEdge(x.term)).join("|"), "gi");
  const seen = new Set();
  wrapText(root, re, (m) => {
    const key = m[0].toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    const def = sorted.find((x) => x.term.toLowerCase() === key)?.def;
    return def ? el("span", { class: "term", tabindex: "0", "data-def": def, text: m[0] }) : null;
  });
}

// Suspicious identifiers (not defined under Terms): every occurrence gets a dotted red underline; a click opens "Can't answer" with it ticked
function undefMarks(root, tokens) {
  const sorted = [...tokens].sort((a, b) => b.length - a.length);
  const re = new RegExp(sorted.map(wordEdge).join("|"), "g");
  wrapText(root, re, (m) => el("span", { class: "term-undef", title: t("term_undefined_tip"), "data-undef": m[0], text: m[0] }));
}

// Option labels: a <strong> / <code> that is exactly a label (any length); plain text for labels of 3+ characters
function optMarks(root, opts) {
  for (const e of root.querySelectorAll("strong, code")) {
    if (e.closest("pre, svg, .optref")) continue;
    const o = opts.find((x) => sameLabel(x.label, e.textContent ?? ""));
    if (o) { e.classList.add("optref"); e.style.setProperty("--oc", o.color); }
  }
  const long = opts.filter((o) => o.label.length >= 3).sort((a, b) => b.label.length - a.label.length);
  if (!long.length) return;
  const re = new RegExp(long.map((o) => wordEdge(o.label)).join("|"), "g");
  wrapText(root, re, (m) => {
    const o = long.find((x) => x.label === m[0]);
    return o ? el("span", { class: "optref", style: `--oc:${o.color}`, text: m[0] }) : null;
  });
}

// Risk words: the "cannot be undone" family red, the "how to undo" family green with an underline
function riskMarks(root) {
  wrapText(root, new RegExp(UNDO_BAD_WORDS.source, "gi"), (m) => el("span", { class: "risk-bad", text: m[0] })); // .risk-bad is skipped by the next pass
  wrapText(root, new RegExp(UNDO_WORDS.source, "gi"), (m) => el("span", { class: "risk-undo", text: m[0] }));
}

// A number with a unit gets a light emphasis
const NUM_RE = /(?<![\w.])\d[\d,]*(?:\.\d+)?\s?(?:ms|s|sec|KB|MB|GB|%|件|行|個|倍|files?|lines?|tests?|errors?)(?![A-Za-z])/g;
function numMarks(root) {
  wrapText(root, new RegExp(NUM_RE.source, "g"), (m) => el("span", { class: "num", text: m[0] }), `${SKIP_RICH}, code`);
}

// ctx = { terms: [{term, def}], opts: [{label, color}] }
function decorate(root, ctx, o = {}) {
  if (ctx?.opts?.length) optMarks(root, ctx.opts);
  if (ctx?.undef?.length) undefMarks(root, ctx.undef); // before termMarks: a Terms entry too short to define anything stays red
  if (ctx?.terms?.length) termMarks(root, ctx.terms);
  if (o.risk) riskMarks(root);
  if (o.num) numMarks(root);
}

// Footnotes: pull `[^n]: text` out of the Markdown and turn `[^n]` (outside code) into a superscript whose tooltip is the evidence
function extractFootnotes(md) {
  const defs = new Map();
  let fence = false;
  const kept = [];
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const d = !fence && /^\[\^([^\]\s]+)\]:\s*(.*)$/.exec(line);
    if (d) defs.set(d[1], wrapMdPaths(d[2]));
    else kept.push(line);
  }
  if (!defs.size && !/\[\^[^\]\s]+\]/.test(md)) return { md, defs };
  fence = false;
  const out = kept.map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence) return line;
    return line.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part : part.replace(/\[\^([^\]\s]+)\]/g, (_, id) =>
      `<sup class="fn" tabindex="0" data-fn="${escAttr(id)}" data-def="${escAttr(plainMd(defs.get(id) ?? ""))}">${escAttr(id)}</sup>`))).join("");
  });
  return { md: out.join("\n"), defs };
}

function footnoteDefs(defs, doc, root) {
  const box = el("div", { class: "fn-defs" });
  for (const [id, text] of defs) {
    const body = el("span", { class: "fn-text" });
    body.innerHTML = sanitize(window.marked.parseInline(text, { async: false }));
    documentImages(body);
    // A Markdown file named in the footnote: a button that unfolds it, and (closed) its first heading and line count
    if (doc?.id && !doc.noMdPeek) {
      for (const code of body.querySelectorAll("code")) {
        const r = code.closest("a, button") ? null : fileRefParts(code.textContent ?? "");
        if (!r || !isMdRef(r)) continue;
        code.classList.add("cbadge", "fileref", "md-ref");
        code.tabIndex = 0;
        shortRef(code, r, { ...doc, noMdPeek: true }); // the short chip only; the button is added just below
        const meta = el("span", { class: "fn-md-meta" });
        code.after(mdPeekButton(r.path, doc), meta);
        fetchMd(r.path, doc).then((got) => {
          if (got.text === undefined) return;
          const s = mdSummary(got.text);
          meta.textContent = [s.heading, count("md_lines", s.lines)].filter(Boolean).join(" · ");
          const tip = `${r.base} — ${s.heading || count("md_lines", s.lines)}`;
          for (const sup of [root, document].flatMap((x) => (x ? [...x.querySelectorAll("sup.fn")] : []))) if (sup.dataset.fn === id) sup.setAttribute("data-def", tip);
        });
      }
    }
    box.append(el("div", { class: "fn-def", "data-fn": id }, el("sup", { class: "fn-n", text: id }), body));
  }
  return box;
}

// Terms section: `- **term** — definition` (also `term: definition`)
function parseTerms(sec) {
  const out = [];
  for (const li of bulletsOf(sec)) {
    const text = (li.textContent ?? "").trim();
    const strong = li.firstElementChild?.tagName === "STRONG" ? li.firstElementChild : null;
    let term;
    let def;
    if (strong) {
      term = (strong.textContent ?? "").trim();
      def = text.slice(text.indexOf(term) + term.length);
    } else {
      const m = /^(.+?)(?:\s[—–-]\s|\s*[:：])\s*([\s\S]+)$/.exec(text);
      if (!m) continue;
      [, term, def] = m;
    }
    term = term.replace(/[:：]\s*$/, "").trim();
    def = def.replace(/^\s*[:：—–-]+\s*/, "").trim();
    if (term && def) out.push({ term, def, li });
  }
  return out;
}

// Top-level bullets of a section (elements holding the inline content)
const bulletsOf = (sec) => sec.nodes.flatMap((n) => [...(n.querySelectorAll?.(":scope > li") ?? [])]);

// A line under Options that says why no diagram is drawn. Copy of NO_DIAGRAM_NOTE in src/hook/explain.ts (test/gui/cannot-rules.test.ts keeps the two equal)
const NO_DIAGRAM_NOTE = /^\s*(?:>\s*)?(?:[-*]\s+)?(?:\*\*|_)?(?:no diagram|diagram:\s*none|図(?:は)?(?:なし|不要|省略))(?:\*\*|_)?\s*[:：—–,-]?\s*(\S.{7,})$/iu;

// A section's reader takes some of its nodes (`read`: the options table, the bullets of a list) out of the left column; everything else the section holds stays
// under its heading, in place. Parents the removal leaves empty (a list, a column, a <details> with only its summary) go too, up to the section's top level.
// `notes`: also drop the `No diagram: <why>` paragraphs and items, which are the hook's proof of a considered diagram and not content for the human.
// The heading goes with the section only when nothing is left under it
function keepRest(sec, read, { notes = false } = {}) {
  const root = sec.head.parentElement;
  const hasContent = (e) => {
    if (e.querySelector("img, svg, pre, figure, table, iframe")) return true;
    const box = e.tagName === "DETAILS" ? [...e.children].filter((c) => c.tagName !== "SUMMARY") : [e];
    return box.some((c) => (c.textContent ?? "").trim() !== "");
  };
  const cut = (n) => {
    let up = n.parentElement;
    n.remove();
    while (up && up !== root && root.contains(up) && !hasContent(up)) {
      const next = up.parentElement;
      up.remove();
      up = next;
    }
  };
  for (const n of read) cut(n);
  if (notes) {
    for (const n of sec.nodes.slice(1)) {
      for (const p of [n, ...n.querySelectorAll?.("p, li") ?? []]) {
        if (!["P", "LI"].includes(p.tagName) || p.closest("pre") || p.querySelector("ul, ol, p")) continue;
        if (NO_DIAGRAM_NOTE.test((p.textContent ?? "").trim())) cut(p);
      }
    }
  }
  const rest = sec.nodes.slice(1).filter((n) => root.contains(n) && hasContent(n));
  if (!rest.length) for (const n of sec.nodes) n.remove();
  return rest.length > 0;
}

// Move the first sentence of the first paragraph out of the box into a new element (the headline), so the box does not repeat it.
// null when there is none (the box is left whole)
// The last sentence of the recommendation's paragraphs (callouts and code excluded) when it holds a condition word and is not the headline
// itself (a one-sentence recommendation). null otherwise
function condSentence(box) {
  const text = [...box.children].filter((n) => n.tagName === "P").map((n) => n.textContent ?? "").join(" ");
  const sentences = text.split(/(?<=[。！？])|(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
  const last = sentences.length > 1 ? sentences.at(-1) : "";
  return last && RECOMMEND_COND.test(last) ? last : null;
}

function splitHeadline(box) {
  const p = box.firstElementChild;
  if (!p || p.tagName !== "P") return null;
  const text = p.textContent ?? "";
  const end = /[。！？]|[.!?](?=\s|$)/.exec(text);
  const upTo = end ? end.index + 1 : text.length;
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let acc = 0;
  const range = document.createRange();
  range.setStart(p, 0);
  let placed = false;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const len = n.textContent.length;
    if (acc + len >= upTo) { range.setEnd(n, upTo - acc); placed = true; break; }
    acc += len;
  }
  if (!placed) range.setEnd(p, p.childNodes.length);
  if (!text.slice(0, upTo).trim()) return null;
  const head = el("div", { class: "headline clampable" });
  head.append(range.extractContents());
  // what is left of the paragraph starts at the next sentence
  const first = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
  if (first) first.textContent = first.textContent.replace(/^\s+/, "");
  if (!(p.textContent ?? "").trim() && !p.querySelector("img")) p.remove();
  return head;
}

// Remove the condition sentence (shown on its own line as v2.cond) from the end of the paragraph that holds it; the paragraph goes when nothing is left
function cutCondition(box, cond) {
  const p = [...box.children].filter((n) => n.tagName === "P").findLast((n) => (n.textContent ?? "").includes(cond));
  if (!p) return;
  const start = (p.textContent ?? "").lastIndexOf(cond);
  const texts = [];
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let acc = 0;
  const range = document.createRange();
  let began = false;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    texts.push(n);
    const len = n.textContent.length;
    if (!began && acc + len > start) { range.setStart(n, start - acc); began = true; }
    acc += len;
  }
  if (!began) return;
  range.setEnd(p, p.childNodes.length);
  range.deleteContents();
  for (let i = texts.length - 1; i >= 0; i--) {
    texts[i].textContent = texts[i].textContent.replace(/\s+$/, "");
    if (texts[i].textContent) break;
  }
  if (!(p.textContent ?? "").trim() && !p.querySelector("img")) p.remove();
}

// Apply pre folding, diff and mermaid together (safe to call repeatedly)
async function enhance(container, opts = []) {
  callouts(container);
  softHyphens(container);
  for (const code of container.querySelectorAll("pre > code.language-diff")) {
    code.closest("pre").replaceWith(diffBlock(code.textContent ?? ""));
  }
  highlightCode(container);
  for (const c of container.querySelectorAll("pre > code.language-mermaid")) renderMermaid(c, opts);
  foldLongPre(container);
}

// highlight.js (cdnjs, optional): only fences that name a language. Without the script nothing changes
function highlightCode(container) {
  const hl = window.hljs;
  if (!hl) return;
  for (const code of container.querySelectorAll("pre > code[class*='language-']")) {
    const lang = /language-([\w+-]+)/.exec(code.className)?.[1];
    if (!lang || lang === "mermaid" || lang === "diff" || !hl.getLanguage(lang)) continue;
    code.classList.add("hljs");
    hl.highlightElement(code);
  }
}

async function renderMarkdown(container, md, doc) {
  setMarkdown(container, md, doc);
  await enhance(container);
}

// ---- Build the decision screen from the v2 explanation file ----

const SUFFIX_RE = /\s*[(（]\s*(recommended|推奨)\s*[)）]\s*$/i;
const stripSuffix = (s) => s.replace(SUFFIX_RE, "");
const normLabel = (s) => stripSuffix(s.normalize("NFKC")).replace(/\s/g, "").toLowerCase();
// Convert the label to text first so a label containing HTML can be compared with a table cell (textContent). DOMParser runs and loads nothing
const labelText = (s) => new DOMParser().parseFromString(s, "text/html").body.textContent ?? s;
const sameLabel = (a, b) => normLabel(a) === normLabel(b) || normLabel(labelText(a)) === normLabel(b);
const normHeading = (s) => s.normalize("NFKC").replace(/\s/g, "").replace(/[と・]/g, "").toLowerCase();
// Known sections are captioned in the display language (i18n keys sec_*) whichever language the file's heading is in; unknown ones stay as written
const isKnown = (sec, names) => names.map(normHeading).includes(sec.norm);
const KNOWN_HEADS = [
  [SECTION.recommendation, "sec_recommendation"], [SECTION.options, "sec_options"], [SECTION.checked, "sec_checked"], [SECTION.blockerTodo, "sec_todo"],
  [SECTION.impact, "sec_impact"], [SECTION.terms, "sec_terms"], [SECTION.assumptions, "sec_assumptions"], [SECTION.against, "sec_against"],
  [SECTION.affects, "sec_affects"], [SECTION.unknowns, "sec_unknowns"], [SECTION.why, "sec_why"], [SECTION.blockerWhy, "sec_blocker_why"],
];
// A quiz's own headings come first: its Premise alias (前提) is also the alias of Assumptions
const QUIZ_HEADS = [[SECTION.quizWhy, "sec_quiz_why"], [SECTION.quizPremise, "sec_quiz_premise"], [SECTION.quizHow, "sec_quiz_how"]];
// A section whose heading the GUI does not know is never dropped: it is shown as written at the end of the left column
function keepUnknownSections(container) {
  const known = Object.values(SECTION).flat();
  for (const sec of sectionsOf(container)) {
    if (/^H1$/.test(sec.head.tagName) || isKnown(sec, known) || findSection([sec], known)) continue;
    for (const n of sec.nodes) if (n.parentElement === container) container.append(n);
  }
}

// Headings of the known sections that stay in the left column, in the display language
function localizeHeads(container, quiz = false) {
  const heads = quiz ? [...QUIZ_HEADS, ...KNOWN_HEADS] : KNOWN_HEADS;
  for (const sec of sectionsOf(container)) {
    const known = heads.find(([names]) => isKnown(sec, names));
    if (known) sec.head.textContent = t(known[1]);
  }
}

// Split into sections at h1-h3. A section runs up to just before the next heading of the same or shallower level
function sectionsOf(container) {
  const kids = [...container.children];
  const level = (n) => { const m = /^H([1-3])$/.exec(n.tagName); return m ? Number(m[1]) : 0; };
  const secs = [];
  kids.forEach((k, i) => {
    const lv = level(k);
    if (!lv) return;
    let j = i + 1;
    while (j < kids.length && !(level(kids[j]) && level(kids[j]) <= lv)) j++;
    secs.push({ head: k, nodes: kids.slice(i, j), norm: normHeading(k.textContent ?? "") });
  });
  return secs;
}

// names: English first, Japanese alias second. Exact match against all names first, then partial match against all names
function findSection(secs, names, exact = false) {
  const ns = names.map(normHeading);
  return secs.find((s) => ns.includes(s.norm)) ?? (exact ? undefined : secs.find((s) => ns.some((n) => s.norm.includes(n))));
}

// ---- Long plans: outline, folding sections, table of contents, read marks ----

// The same outline rules as src/tui/plan.ts (test/gui/plan.test.ts and test/tui/plan.test.ts pin the same numbers on one fixture)
const PLAN_SHORT_H2 = 2;
const PLAN_SHORT_LINES = 40;
const PATH_LINE_SUFFIX = /:\d+(?:[-:]\d+)?$/;
// A backticked token that names a file: it has a `/`, or ends in a short extension (`.ts`); `:12` line suffixes are ignored. Only the file counts of a plan use it
// (test/gui/plan.test.ts pins them); what becomes a chip is fileRefParts
function pathOf(code) {
  const s = code.trim().replace(PATH_LINE_SUFFIX, "");
  if (!PATH_SHAPE.test(s)) return null;
  return s.includes("/") || /\.[a-z][a-z0-9]{0,5}$/i.test(s) ? s : null;
}
const isImpactTitle = (title) => SECTION.impact.map(normHeading).some((n) => normHeading(plainMd(title)).includes(n));

// Split the plan text at ## / ### (outside code fences). entries = every H2 / H3 in order (the table of contents rows)
function planOutlineOf(md) {
  const lines = md.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  let fence = "";
  const marks = []; // { level, at, title }
  const prose = lines.map(() => true);
  lines.forEach((ln, i) => {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(ln);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = "";
      prose[i] = false;
      return;
    }
    if (fence) { prose[i] = false; return; }
    const m = /^(#{1,3})[ \t]+(.+?)[ \t#]*$/.exec(ln);
    if (m) marks.push({ level: m[1].length, at: i, title: m[2] });
  });
  const entries = [];
  marks.forEach((m, k) => {
    if (m.level === 1) return;
    let end = lines.length;
    for (const n of marks.slice(k + 1)) if (n.level <= m.level) { end = n.at; break; }
    const files = new Set();
    for (let i = m.at; i < end; i++) {
      if (!prose[i]) continue;
      for (const c of lines[i].matchAll(/`([^`\n]+)`/g)) { const p = pathOf(c[1]); if (p) files.add(p); }
    }
    const own = marks.find((n) => n.at > m.at)?.at ?? lines.length; // the section's own text, without its subsections
    entries.push({ i: entries.length, level: m.level, title: m.title, plain: plainMd(m.title), at: m.at, lines: end - m.at, text: lines.slice(m.at, own).join("\n"), files, scope: isImpactTitle(m.title) });
  });
  const all = new Set();
  lines.forEach((ln, i) => { if (prose[i]) for (const c of ln.matchAll(/`([^`\n]+)`/g)) { const p = pathOf(c[1]); if (p) all.add(p); } });
  const h2 = entries.filter((e) => e.level === 2).length;
  return { lines: lines.length, entries, h2, files: all.size, long: h2 > PLAN_SHORT_H2 && lines.length > PLAN_SHORT_LINES };
}

// The state of a plan is keyed by its file name when there is one (`plan:<name>`), so the read-only plan screen and the approval
// decision for the same file share it; a decision without planFilePath keeps its own id
const planKey = (d) => (planFileOf(d) ? PLAN_ID + planFileOf(d) : d.id);
const outlines = new Map(); // plan key -> { plan, outline }
const planStates = new Map(); // plan key -> { open, read, upd, cur, zone }
// The outline of a plan, or null when the plan is short (shown as one open document, no contents)
function planOutline(d) {
  if (d?.kind !== "approve_plan") return null;
  const plan = String(d.request?.plan ?? "");
  const key = planKey(d);
  let c = outlines.get(key);
  if (!c || c.plan !== plan) {
    const outline = planOutlineOf(plan);
    // The text under a kept state changed (a live update, or the decision's copy differs from the file): carry the state over
    if (c && planStates.has(key)) planStates.set(key, remapPlanState(c.outline, outline, planStates.get(key)));
    outlines.set(key, (c = { plan, outline }));
  }
  return c.outline.long ? c.outline : null;
}

// Carry a plan's state over to new text, keyed by (level, heading). Matched sections keep their open state; when their text differs they turn unread and
// are marked `updated` until opened. Sections without a match are new: folded, unread and marked. Removed ones are gone
function remapPlanState(from, to, st) {
  const used = new Set();
  const next = { open: new Set(), read: new Set(), upd: new Set(), cur: 0, zone: st.zone };
  for (const e of to.entries) {
    const o = from.entries.find((x) => !used.has(x.i) && x.level === e.level && x.plain === e.plain);
    if (!o) { next.upd.add(e.i); continue; }
    used.add(o.i);
    if (st.open.has(o.i)) next.open.add(e.i);
    if (o.text === e.text) {
      if (st.read.has(o.i)) next.read.add(e.i);
      if (st.upd.has(o.i)) next.upd.add(e.i);
    } else next.upd.add(e.i);
    if (o.i === st.cur) next.cur = e.i;
  }
  return next;
}

// Per-decision state: which sections are open, which have been opened at least once (read), the selected section, the zone (plan | opts).
// The first H2 and the scope section (wherever it is in the plan) are open and count as read
function planState(d, o) {
  const key = planKey(d);
  let st = planStates.get(key);
  if (!st) {
    const first = o.entries.find((e) => e.level === 2);
    const opened = [...(first ? [first.i] : []), ...o.entries.filter((e) => e.scope).map((e) => e.i)];
    planStates.set(key, (st = { open: new Set(opened), read: new Set(opened), upd: new Set(), cur: first?.i ?? 0, zone: "plan" }));
  }
  return st;
}

const parentOf = (o, e) => (e.level === 3 ? o.entries.findLast((x) => x.level === 2 && x.at < e.at) : undefined);
const unreadSections = (d, o) => { const st = planState(d, o); return o.entries.filter((e) => e.level === 2 && !st.read.has(e.i)); };
function unreadText(d) {
  const o = planOutline(d);
  const un = o ? unreadSections(d, o) : [];
  if (!un.length) return "";
  const names = un.slice(0, 5).map((e) => e.plain).join(", ") + (un.length > 5 ? ` +${un.length - 5}` : "");
  return t("plan_unread", { n: un.length, names });
}

// "16 lines", "1 file": the singular form is its own message (ja has the same text for both)
const count = (key, n) => t(n === 1 ? `${key}_one` : key, { n });
// A section's "n lines · m files" (no files part when its prose names none)
const metaText = (e) => [count("plan_lines", e.lines), e.files.size ? count("plan_files", e.files.size) : ""].filter(Boolean).join(" · ");

// Mirror the state onto the left column (open, marks, the selected section) and the zone rings
function syncPlan(d) {
  const o = planOutline(d);
  if (!o || d.id !== shownId) return;
  const st = planState(d, o);
  for (const e of o.entries) {
    const det = document.querySelector(`#background details[data-i="${e.i}"]`);
    if (det && det.open !== st.open.has(e.i)) det.open = st.open.has(e.i);
    for (const mark of document.querySelectorAll(`#background details[data-i="${e.i}"] > summary > .ps-mark`)) mark.textContent = st.read.has(e.i) ? "☑" : "☐";
    for (const w of document.querySelectorAll(`#background details[data-i="${e.i}"] > summary > .ps-upd`)) w.hidden = !st.upd.has(e.i);
    det?.firstElementChild?.classList.toggle("sel", st.cur === e.i);
  }
  $("background").classList.toggle("zone-on", st.zone === "plan");
  $("decision").classList.toggle("zone-on", st.zone === "opts");
  reanchorSoon(); // folding moves the text
  syncCrumb();
  if (!d.readonly) {
    syncConfirm(draftOf(d));
    const line = document.querySelector("#decision .plan-unread");
    if (line) { const text = unreadText(d); line.textContent = text; line.hidden = !text; }
  }
}

const planZone = (d) => { const o = planOutline(d); return o ? planState(d, o).zone : "opts"; };
// ← / → on a long plan: the plan zone (sections) or the options zone (Approve / Instruct / Reject, or the Instruct card)
function setPlanZone(d, zone) {
  const o = planOutline(d);
  if (!o || !ui?.hasOptions && zone === "opts") return;
  const st = planState(d, o);
  if (st.zone === zone) return;
  st.zone = zone;
  syncPlan(d);
  ui.applyZone?.();
}

function planSetOpen(d, i, open) {
  const o = planOutline(d);
  const e = o?.entries[i];
  if (!e) return;
  const st = planState(d, o);
  if (open) {
    st.open.add(i);
    st.read.add(i);
    st.upd.delete(i);
    const parent = parentOf(o, e);
    if (parent) { st.open.add(parent.i); st.read.add(parent.i); st.upd.delete(parent.i); }
  } else st.open.delete(i);
  syncPlan(d);
}

// Open the section and bring it to the top of the left column
function planReveal(d, i) {
  const o = planOutline(d);
  if (!o?.entries[i]) return;
  planState(d, o).cur = i;
  planSetOpen(d, i, true);
  document.querySelector(`#background details[data-i="${i}"]`)?.scrollIntoView({ block: "start" });
}

function planMoveCursor(d, step) {
  const o = planOutline(d);
  if (!o) return;
  const st = planState(d, o);
  st.cur = Math.max(0, Math.min(o.entries.length - 1, st.cur + step));
  syncPlan(d);
  document.querySelector(`#background details[data-i="${st.cur}"] > summary`)?.scrollIntoView({ block: "nearest" });
}

// `o`: open everything, or close everything when everything is already open
function planToggleAll(d) {
  const o = planOutline(d);
  if (!o) return;
  const st = planState(d, o);
  if (o.entries.every((e) => st.open.has(e.i))) st.open.clear();
  else for (const e of o.entries) { st.open.add(e.i); st.read.add(e.i); st.upd.delete(e.i); }
  syncPlan(d);
}

// Replace the h2 / h3 headings of the rendered plan with <details> blocks. false (nothing changed) when the DOM does not match the outline
function foldPlanSections(container, o, d) {
  const heads = [...container.children].filter((k) => /^H[23]$/.test(k.tagName));
  if (heads.length !== o.entries.length || heads.some((h, k) => h.tagName !== `H${o.entries[k].level}`)) return false;
  const st = planState(d, o);
  const make = (h, e) => {
    const summary = el("summary", { tabindex: "-1" }, el("span", { class: "ps-mark", text: st.read.has(e.i) ? "☑" : "☐" }), el("span", { class: "ps-title" }), el("span", { class: "ps-upd", hidden: !st.upd.has(e.i), text: t("plan_section_updated") }), el("span", { class: "ps-meta", text: metaText(e) }));
    summary.querySelector(".ps-title").append(...h.childNodes);
    const det = el("details", { class: e.level === 2 ? "plan-sec" : "plan-sub", "data-i": String(e.i) }, summary);
    det.open = st.open.has(e.i);
    return det;
  };
  const clicked = (ev) => {
    const sum = ev.target instanceof Element ? ev.target.closest("summary") : null;
    if (!sum) return;
    const det = sum.parentElement;
    if (!det.classList.contains("plan-sec") && !det.classList.contains("plan-sub")) return; // a <details> the author wrote folds natively
    ev.preventDefault(); // the state lives in the draft; syncPlan opens / closes the element
    if (ev.target.closest(".cbadge")) return; // a click on a path copies it (the document handler) and does not fold the section
    const i = Number(det.dataset.i);
    planState(d, o).cur = i;
    planSetOpen(d, i, !planState(d, o).open.has(i));
  };
  container.addEventListener("click", clicked);
  let k = 0;
  let d2 = null;
  let d3 = null;
  for (const n of [...container.children]) {
    if (n.tagName === "H1") { d2 = d3 = null; continue; }
    if (n.tagName === "H2") {
      d2 = make(n, o.entries[k++]);
      d3 = null;
      n.replaceWith(d2);
    } else if (n.tagName === "H3") {
      d3 = make(n, o.entries[k++]);
      if (d2) { d2.append(d3); n.remove(); } else n.replaceWith(d3);
    } else if (d3 || d2) (d3 ?? d2).append(n);
  }
  return true;
}

// Backticked paths in the plan copy on click (the same `.cbadge` as the evidence lines)
function pathBadges(container, doc) {
  for (const c of container.querySelectorAll("code")) {
    const r = c.closest("pre") || c.classList.contains("cbadge") ? null : fileRefParts(c.textContent ?? "");
    if (!r) continue;
    c.classList.add("cbadge");
    c.tabIndex = 0;
    shortRef(c, r, doc);
  }
}

// The breadcrumb row (one line, see .plan-crumb): clicking a part brings its heading to the top and opens it
function crumbBar(d) {
  const nav = el("nav", { class: "plan-crumb", "aria-label": t("plan_crumb") }, el("div", { class: "pc-bar", hidden: true }));
  nav.addEventListener("click", (ev) => {
    const seg = ev.target instanceof Element ? ev.target.closest(".pc-seg") : null;
    if (seg) planReveal(d, Number(seg.dataset.i));
  });
  return nav;
}

// Show "section › sub-section" once their headings have scrolled above the top of the left column and their text is still below it.
// Only the open ## section (and the open ### inside it) can match; the bar is hidden when none does
function syncCrumb() {
  const bg = $("background");
  const bar = bg.querySelector(":scope > .plan-crumb > .pc-bar");
  if (!bar) return;
  const edge = narrowMq.matches ? 0 : bg.getBoundingClientRect().top;
  const under = edge + 32; // --sum-h: the bar's height
  const sec = [...bg.querySelectorAll(".plan-long > details[open]")].filter((det) => {
    const s = det.querySelector(":scope > summary").getBoundingClientRect();
    return s.top < edge - 0.5 && det.getBoundingClientRect().bottom > under;
  }).pop();
  if (!sec) { bar.hidden = true; return; }
  const subs = [...sec.querySelectorAll(":scope > details.plan-sub[open]")].filter((det) => {
    const s = det.querySelector(":scope > summary").getBoundingClientRect();
    return s.top < under - 0.5 && det.getBoundingClientRect().bottom > under;
  }).slice(-1);
  const parts = [sec, ...subs];
  const key = parts.map((det) => det.dataset.i).join(",");
  bar.hidden = false;
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  bar.replaceChildren(...parts.flatMap((det, k) => {
    const title = det.querySelector(":scope > summary > .ps-title").textContent ?? "";
    const seg = el("button", { type: "button", class: k ? "pc-seg sub" : "pc-seg", "data-i": det.dataset.i, title, text: title });
    return k ? [el("span", { class: "pc-sep", text: "›" }), seg] : [seg];
  }));
}

// The plan body into the left column: long plans fold into sections, short ones stay one document
async function renderPlanMarkdown(container, d, view) {
  setMarkdown(container, d.request.plan, d);
  const o = planOutline(d);
  if (o && foldPlanSections(container, o, d)) {
    container.classList.add("plan-long");
    container.before(crumbBar(d));
  }
  // The plan's H1 is the header title (the same text): hidden, not drawn twice (it stays in the DOM for sectionPath). A different H1 stays visible
  const h1 = container.querySelector(":scope > h1");
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  if (h1 && norm(h1.textContent ?? "") === norm(plainMd(titleOf(d)))) h1.hidden = true;
  pathBadges(container, d);
  await enhance(container);
  pathBadges(container, d);
  if (view && view.v.plan === d.request.plan) markVersion(container, view, o);
  syncCrumb();
}

// The line next to "Approve this plan?": 9 sections · 219 lines · 14 files, and the plan file's name (full path on hover)
function planMetaLine(d) {
  const o = planOutline(d);
  const file = String(d.request?.planFilePath ?? "");
  if (!o && !file) return null;
  const meta = el("span", { class: "plan-meta" });
  if (o) meta.append(el("span", { class: "chip plan-stats", text: [count("plan_sections", o.h2), count("plan_lines", o.lines), count("plan_files", o.files)].join(" · ") }));
  if (file) meta.append(el("span", { class: "plan-file", title: file, text: baseName(file) || file }));
  return meta;
}

const models = new Map(); // id -> { left, v2 }
const modelFor = (d) => {
  let m = models.get(d.id);
  if (!m) models.set(d.id, (m = buildModel(d)));
  return m;
};

function buildModel(d) {
  const m = { left: null, v2: null, enhanced: Promise.resolve() }; // enhanced: settles when the async enhancement of every part of the left column is done
  if (d.kind !== "answer_question" || !hasExplanation(d)) return m;
  const pend = [];
  const { fm, body } = parseFrontMatter(d.explanation.markdown);
  const left = el("div", { class: "md" });
  const fn = extractFootnotes(body);
  setMarkdown(left, fn.md, d);
  m.left = left;
  m.fnCount = fn.defs.size;
  const qs = d.request.questions;
  if (qs.length === 1) {
    const secs = sectionsOf(left);
    const optSec = findSection(secs, SECTION.options);
    let recSec = findSection(secs, SECTION.recommendation);
    if (recSec === optSec) recSec = undefined;
    const table = optSec?.nodes.find((n) => n.tagName === "TABLE") ?? optSec?.nodes.map((n) => n.querySelector?.("table")).find(Boolean);
    const v2 = table ? parseOptionsTable(table, qs[0].options, fm) : null;
    if (v2) {
      if (v2.cards.length) keepRest(optSec, [table], { notes: true }); // if no row matched, leave the table in the left column
      // Optional sections (Terms / What only you know / Assumptions / Counterargument / Affected) give their lists to the screen; what else they hold stays
      const takeSec = (names) => {
        const sec = findSection(secs, names, true);
        if (!sec || sec === optSec || sec === recSec) return null;
        return sec;
      };
      const termsSec = takeSec(SECTION.terms);
      const unknownsSec = takeSec(SECTION.unknowns);
      const assumptionsSec = takeSec(SECTION.assumptions);
      const againstSec = takeSec(SECTION.against);
      const affectsSec = takeSec(SECTION.affects);
      v2.terms = termsSec ? parseTerms(termsSec) : [];
      v2.unknowns = unknownsSec ? bulletsOf(unknownsSec) : [];
      v2.assumptions = assumptionsSec ? bulletsOf(assumptionsSec) : [];
      const affectsLis = affectsSec ? bulletsOf(affectsSec) : [];
      v2.affects = affectsLis.map((li) => (li.textContent ?? "").trim()).filter(Boolean);
      if (againstSec) {
        const box = el("div", { class: "md" });
        for (const n of againstSec.nodes.slice(1)) box.append(n);
        if (box.children.length) v2.against = box;
      }
      for (const [sec, read] of [[termsSec, v2.terms.map((x) => x.li)], [unknownsSec, v2.unknowns], [assumptionsSec, v2.assumptions], [affectsSec, affectsLis]]) {
        if (sec) keepRest(sec, read);
      }
      if (againstSec) for (const n of againstSec.nodes) if (n.parentElement === left) n.remove(); // its body moved into the box above
      // What the scan covers: the title and the body outside code fences; exempt: the question, the recommended label and the option labels
      let fence = false;
      const scanned = [];
      for (const line of body.split("\n")) {
        if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
        if (!fence) scanned.push(line);
      }
      v2.coinedSrc = {
        text: [fm.title ?? "", ...scanned].join("\n"),
        exempt: [fm.question, fm.recommended, ...qs[0].options.map((o) => o.label), ...v2.cards.map((c) => c.label)].filter(Boolean),
      };
      v2.undef = coinedTerms(v2);
      v2.ctx = { terms: v2.terms, undef: v2.undef, opts: v2.cards.map((c) => ({ label: c.label, color: c.color })) };
      const todoSec = (fm.type === "blocker" || d.explanation.type === "blocker") ? findSection(secs, SECTION.blockerTodo) : undefined;
      if (todoSec && todoSec !== optSec) {
        const todoBox = el("div", { class: "md" });
        v2.todoCap = t("sec_todo");
        for (const n of todoSec.nodes.slice(1)) todoBox.append(n);
        todoSec.head.remove();
        for (const pre of todoBox.querySelectorAll("pre")) {
          const wrap = el("div", { class: "codewrap" });
          pre.replaceWith(wrap);
          wrap.append(pre, el("button", { class: "copy-btn", type: "button", tabindex: "-1", text: t("copy"), onclick: () => copyCode(pre) }));
        }
        if (todoBox.children.length) {
          v2.todoBox = todoBox;
          v2.todoEl = el("div", { class: "todo" }, el("div", { class: "todo-cap", text: v2.todoCap }), todoBox);
          pend.push(enhance(todoBox).catch(() => {}));
        }
      }
      if (recSec) {
        const recBox = el("div", { class: "md" });
        v2.recCap = t("sec_recommendation");
        for (const n of recSec.nodes.slice(1)) recBox.append(n);
        recSec.head.remove();
        v2.cond = condSentence(recBox);
        v2.headline = splitHeadline(recBox);
        if (v2.cond) cutCondition(recBox, v2.cond);
        if (recBox.children.length) { v2.recBox = recBox; pend.push(enhance(recBox, v2.ctx.opts).catch(() => {})); }
      }
      // "Why this decision is needed now" (or "Why I stopped") leads the left column
      const whySec = findSection(secs, [...SECTION.why, ...SECTION.blockerWhy], true);
      if (whySec && whySec !== optSec && whySec !== recSec) {
        const whyBox = el("div", { class: "why md" });
        whySec.head.textContent = t(findSection([whySec], SECTION.blockerWhy, true) ? "sec_blocker_why" : "sec_why");
        for (const n of whySec.nodes) if (n.parentElement === left) whyBox.append(n);
        if (whyBox.children.length) { v2.whyBox = whyBox; pend.push(enhance(whyBox, v2.ctx.opts).catch(() => {})); }
      }
      // Footnote definitions go under What I checked (or at the end); path:line and `cmd` there become copyable badges
      const checkedSec = findSection(secs, SECTION.checked);
      if (fn.defs.size) {
        const defs = footnoteDefs(fn.defs, d, left);
        const at = checkedSec ? checkedSec.nodes.findLast((n) => n.parentElement === left) : null;
        if (at) at.after(defs); else left.append(defs);
      }
      if (checkedSec) {
        const hosts = [...checkedSec.nodes, ...left.querySelectorAll(".fn-defs")];
        for (const n of hosts) {
          for (const c of n.querySelectorAll?.("code") ?? []) if (!c.closest("pre")) { c.classList.add("cbadge"); if (!c.classList.contains("md-ref")) c.classList.remove("fileref", "short"); c.tabIndex = 0; } // evidence paths stay unboxed and whole (the button next to one stays); .md references stay short chips
        }
      }
      // Decorate: option colors in the text, terms, risk words (cells are handled when the cards are built), numbers with units
      for (const e of [v2.recBox, v2.headline, v2.against, v2.todoBox, ...v2.unknowns, ...v2.assumptions].filter(Boolean)) decorate(e, v2.ctx);
      decorate(left, v2.ctx, { num: true });
      if (v2.whyBox) decorate(v2.whyBox, v2.ctx, { num: true });
      m.v2 = v2;
    }
  }
  if (m.v2) keepUnknownSections(left);
  localizeHeads(left, fm.type === "quiz" || d.explanation.type === "quiz");
  pend.push(enhance(left, m.v2?.ctx.opts ?? []).catch(() => {}));
  m.enhanced = Promise.all(pend);
  return m;
}

// Identifiers in the explanation that nothing under Terms defines (same rule as findCoinedTerms in src/hook/explain.ts)
function coinedTerms(v2) {
  const src = v2.coinedSrc;
  if (!src) return [];
  const exempt = new Set();
  for (const x of src.exempt) for (const k of extractCoined(x)) exempt.add(k);
  for (const d of v2.terms) if (termDefines(d.def)) for (const k of extractCoined(d.term)) exempt.add(k);
  return extractCoined(src.text).filter((k) => !exempt.has(k));
}

// Map a table (first column = label) onto options. null when no row matches
function parseOptionsTable(table, options, fm) {
  const trs = [...table.querySelectorAll("tr")];
  if (trs.length < 2) return null;
  const cells = (tr) => [...tr.children].map((c) => (c.textContent ?? "").trim());
  const header = cells(trs[0]);
  const hi = header.findIndex((h) => COLUMN_HAPPENS.test(h));
  const ri = header.findIndex((h) => COLUMN_RISK.test(h));
  const cards = [];
  for (const tr of trs.slice(1)) {
    const row = cells(tr);
    const tds = [...tr.children];
    const o = options.find((o) => sameLabel(o.label, row[0] ?? ""));
    if (!o || cards.some((c) => c.option === o)) continue;
    let lines;
    const extra = [];
    if (hi >= 0 && ri >= 0) {
      lines = [{ text: row[hi] ?? "", cell: tds[hi] }, { text: row[ri] ?? "", muted: true, cell: tds[ri] }];
      // Columns beyond label / happens / risk: a headed row on the card
      header.forEach((h, j) => { if (j > 0 && j !== hi && j !== ri && row[j]) extra.push({ name: h, text: row[j], cell: tds[j] }); });
      for (const x of extra) lines.push({ text: x.text, cell: x.cell, extra: x.name });
    } else lines = row.slice(1).map((s, j) => ({ text: s ? `${header[j + 1] ?? ""}: ${s}` : "" })); // old format
    lines = lines.filter((l) => l.text && !/^[-—ー]+$/.test(l.text));
    const cols = header.map((h, j) => ({ name: h, text: row[j] ?? "", cell: tds[j] })).slice(1).filter((c) => c.text);
    cards.push({ option: o, label: stripSuffix(row[0]), lines, cols, hasExtra: extra.length > 0, risk: ri >= 0 ? (row[ri] ?? "") : "", suffix: SUFFIX_RE.test(row[0]), recommended: false });
  }
  // Keep v2 even when no row matches (every option becomes a raw card)
  const want = fm.recommended ? fm.recommended : null;
  const byFm = want ? cards.filter((c) => sameLabel(c.option.label, want)) : [];
  for (const c of byFm.length ? byFm : cards.filter((c) => c.suffix)) c.recommended = true;
  cards.forEach((c, i) => { c.color = optColor(i, c.recommended); });
  const extras = options.filter((o) => !cards.some((c) => c.option === o));
  return { cards, extras, hasExtra: cards.some((c) => c.hasExtra) };
}

// ---- Plan versions (GET /api/sessions/:id/plan-versions) ----
// With 2 or more versions the plan zone gets tabs (v1 ｜ v2 ★), a summary line and markers on the sections / lines that changed since the version
// before the selected one. The server computes versions and diffs; this only renders them. State per `current` ref: { sig, data, sel (null = the last), opened }
const planVers = new Map();
const verInflight = new Set();
function verRef(d) {
  if (d?.kind !== "approve_plan") return null;
  const sid = d.readonly ? d.session_id : d.session?.session_id;
  if (!sid) return null;
  return { sid, current: d.readonly ? `plan:${planNameOf(d.id)}` : `decision:${d.id}` };
}
const shownPlanItem = () => (isPlanId(shownId) ? shownPlanPd() : decisions.get(shownId));
function verView(d) {
  const r = verRef(d);
  const rec = r && planVers.get(r.current);
  if (!rec || rec.data.versions.length < 2) return null;
  const last = rec.data.versions.length - 1;
  const idx = rec.sel == null || rec.sel > last ? last : rec.sel;
  return { rec, idx, last, v: rec.data.versions[idx], diff: rec.data.diffs[idx] };
}
async function loadVersions(d) {
  const r = verRef(d);
  if (!r || verInflight.has(r.current)) return;
  verInflight.add(r.current);
  let data;
  try { data = await api(`/api/sessions/${encodeURIComponent(r.sid)}/plan-versions?current=${encodeURIComponent(r.current)}`); } catch { return; } finally { verInflight.delete(r.current); }
  if (!Array.isArray(data?.versions) || !Array.isArray(data?.diffs)) return;
  const old = planVers.get(r.current);
  const sig = JSON.stringify(data.versions.map((v) => [v.n, v.at, v.plan.length, v.instruction?.text ?? null]));
  if (old?.sig === sig) return;
  planVers.set(r.current, { sig, data, sel: old && old.sel != null && old.sel < data.versions.length ? old.sel : null, opened: false });
  const sd = shownPlanItem();
  if (sd && verRef(sd)?.current === r.current && (data.versions.length >= 2 || (old?.data.versions.length ?? 0) >= 2)) refreshLeft(true);
}
const refreshShownVersions = () => { const sd = shownPlanItem(); if (sd) loadVersions(sd); };
// Redraw the left column in place (a new version arrived, or another tab was picked)
function refreshLeft(keepScroll) {
  const d = shownPlanItem();
  if (d?.kind !== "approve_plan") return;
  const root = $("background");
  const keep = root.scrollTop;
  const p = renderLeft(d);
  if (keepScroll) root.scrollTop = keep;
  syncPlan(d);
  for (const h of document.querySelectorAll("#foot .vh")) h.hidden = !verOf(d);
  p?.then?.(refreshWide);
  settleComments(p, d);
}
// "Show all before" (`d`): folded old lines of every revision are shown; the choice is remembered in localStorage
let verShowOld = (() => { try { return localStorage.getItem("ukagai.verShowOld") === "1"; } catch { return false; } })();
function applyVerShowOld() {
  $("background").classList.toggle("ver-showold", verShowOld);
  for (const b of document.querySelectorAll(".ver-oldall")) b.setAttribute("aria-pressed", String(verShowOld));
}
applyVerShowOld();
// true when the plan has an earlier version to show (the key is consumed)
function verOldToggle(d) {
  const view = verView(d);
  if (!view || view.idx === 0) return false;
  verShowOld = !verShowOld;
  try { localStorage.setItem("ukagai.verShowOld", verShowOld ? "1" : "0"); } catch { /* storage may be unavailable */ }
  applyVerShowOld();
  return true;
}
// `<` / `>`: the previous / next version. true when the plan has versions (the key is consumed)
function verStep(d, step) {
  const view = verView(d);
  if (!view) return false;
  const next = Math.max(0, Math.min(view.last, view.idx + step));
  if (next !== view.idx) { view.rec.sel = next === view.last ? null : next; refreshLeft(false); }
  return true;
}
function verCounts(diff) {
  const { added, changed, removed } = diff.summary;
  return [added ? count("ver_added", added) : "", changed ? count("ver_changed", changed) : "", removed ? count("ver_removed", removed) : ""].filter(Boolean).join(" · ");
}
function verBar(d, view) {
  const { rec, idx, last } = view;
  const vs = rec.data.versions;
  const tabs = el("div", { class: "ver-tabs", role: "tablist" });
  vs.forEach((v, i) => {
    const label = `v${v.n}`;
    tabs.append(el("button", { type: "button", class: `ver-tab${i === idx ? " sel" : ""}`, role: "tab", tabindex: "-1", "aria-selected": String(i === idx), "data-n": String(v.n), onclick: () => { rec.sel = i === last ? null : i; refreshLeft(false); } }, label));
  });
  const sum = el("div", { class: "ver-sum" });
  if (idx === 0) sum.append(el("b", { text: `v${vs[0].n}:` }), ` ${t("ver_first")}`);
  else {
    sum.append(el("b", { text: `v${vs[idx - 1].n} → v${vs[idx].n}:` }), ` ${verCounts(view.diff) || t("ver_nochange")}`);
    const ins = vs[idx - 1].instruction;
    if (ins) {
      sum.append(" · ", el("b", { text: t(ins.kind === "reject" ? "ver_rejection" : "ver_instruction") }));
      if (ins.text.trim()) sum.append(" ", el("span", { class: "ver-ins", title: ins.text, text: ins.text }));
    }
    const on = verShowOld;
    sum.append(el("button", { type: "button", class: "ver-oldall", "aria-pressed": String(on), onclick: () => verOldToggle(shownPlanItem()) }, t("ver_show_old"), " ", el("kbd", { text: "d" })));
  }
  const bar = el("div", { class: "ver-bar" }, tabs, sum);
  if (idx !== last) bar.append(el("div", { class: "ver-note", text: t("ver_showing", { n: vs[idx].n, last: vs[last].n }) }));
  return bar;
}
// New / changed sections start open (once per set of versions)
function openChanged(d, view) {
  if (view.rec.opened || !view.diff || view.idx === 0) return;
  const o = planOutline(d);
  if (!o) return;
  view.rec.opened = true;
  const st = planState(d, o);
  const used = new Set();
  for (const sec of view.diff.sections) {
    if (!sec.heading || sec.status === "removed") continue;
    const e = o.entries.find((x) => x.level === 2 && !used.has(x.i) && x.plain === plainMd(sec.heading));
    if (!e) continue;
    used.add(e.i);
    if (sec.status === "added" || sec.status === "changed") st.open.add(e.i);
  }
}
const VER_LIST_MARK = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;
// Highlight the changed lines of one section: the new line gets a tint, the line it replaced is shown struck through above it
function markLines(root, lines) {
  const own = (e) => { const c = e.cloneNode(true); c.querySelectorAll("ul, ol, .ver-old, .ver-oldbtn, .ver-gone").forEach((x) => x.remove()); return plainMd(c.textContent ?? ""); };
  const els = [...root.querySelectorAll("li, p, h3, h4, h5, h6, td, th")].map((e) => ({ e, text: own(e) }));
  let p = 0;
  let dels = [];
  for (const ln of lines) {
    const n = plainMd(ln.text.replace(VER_LIST_MARK, ""));
    if (!n) continue;
    if (ln.kind === "del") { dels.push(n); continue; }
    let k = -1;
    for (let j = p; j < els.length; j++) if (els[j].text === n) { k = j; break; }
    if (k < 0) { if (ln.kind === "add") dels = []; continue; }
    const target = els[k].e;
    if (ln.kind === "add") target.classList.add("ver-chg");
    const rows = dels.map((old) => el("div", { class: "ver-old" }, el("s", { text: old })));
    for (const row of rows) {
      if (target.tagName === "LI") target.prepend(row); else target.before(row);
    }
    // The old rows stay folded (CSS); a button opens them in place
    if (rows.length) {
      const toggle = (btn) => (ev) => {
        ev.stopPropagation();
        const open = !rows[0].classList.contains("open");
        for (const row of rows) row.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
        btn.classList.toggle("on", open);
      };
      if (ln.kind === "add") {
        const btn = el("button", { type: "button", class: "ver-oldbtn", "aria-expanded": "false", text: count("ver_before", rows.length) });
        btn.addEventListener("click", toggle(btn));
        target.append(btn);
      } else {
        const btn = el("button", { type: "button", "aria-expanded": "false", text: count("ver_gone", rows.length) });
        btn.addEventListener("click", toggle(btn));
        const wrap = el("div", { class: "ver-gone" }, btn);
        rows[0].before(wrap);
      }
    }
    dels = [];
    p = k + 1;
  }
}
// Mark the added / changed sections of the rendered plan (folded <details>, or a flat document that is wrapped per H2 here)
function markVersion(container, view, o) {
  if (!view.diff || view.idx === 0) return; // the first version has nothing before it to differ from
  let secs = [];
  const dets = [...container.querySelectorAll(":scope > details.plan-sec")];
  if (dets.length && o) secs = dets.map((det) => ({ el: det, title: o.entries[Number(det.dataset.i)].plain, head: det.firstElementChild }));
  else {
    for (const h of [...container.children].filter((k) => k.tagName === "H2")) {
      const wrap = el("div", { class: "ver-sec" });
      const nodes = [h];
      for (let n = h.nextElementSibling; n && n.tagName !== "H2"; n = n.nextElementSibling) nodes.push(n);
      h.before(wrap);
      wrap.append(...nodes);
      secs.push({ el: wrap, title: plainMd(h.textContent ?? ""), head: h });
    }
  }
  const used = new Set();
  for (const sec of view.diff.sections) {
    if (!sec.heading || sec.status === "removed" || sec.status === "same") continue;
    const hit = secs.find((x) => !used.has(x) && x.title === plainMd(sec.heading));
    if (!hit) continue;
    used.add(hit);
    hit.el.classList.add(sec.status === "added" ? "ver-added" : "ver-changed");
    const badge = el("span", { class: "ver-badge", text: t(sec.status === "added" ? "ver_new" : "ver_chg") });
    const meta = hit.head.querySelector?.(":scope > .ps-meta");
    if (meta) meta.before(badge); else hit.head.append(" ", badge);
    if (sec.status === "changed" && sec.lines) markLines(hit.el, sec.lines);
  }
}
// An earlier version: a flat read-only document (the section state belongs to the version being decided)
async function renderOldPlan(container, d, view) {
  setMarkdown(container, view.v.plan, d);
  pathBadges(container, d);
  await enhance(container);
  markVersion(container, view, null);
}

// ---- Left column: background ----

// Below 900px the columns become one page with the decision first: the blocker's steps move from the left column to the top of the choice.
// The same node moves, so typed free text and the left column's scroll position stay
const narrowMq = matchMedia("(max-width: 899px)");
// The breadcrumb follows scrolling and resizing, at most once per frame
let crumbFrame = 0;
const crumbSoon = () => { if (!crumbFrame) crumbFrame = requestAnimationFrame(() => { crumbFrame = 0; syncCrumb(); }); };
document.addEventListener("scroll", crumbSoon, { capture: true, passive: true });
window.addEventListener("resize", crumbSoon);
narrowMq.addEventListener("change", () => {
  const d = decisions.get(shownId);
  const v2 = d && hasExplanation(d) ? modelFor(d).v2 : null;
  if (!v2?.todoEl || !v2.todoPointer?.isConnected) return;
  if (narrowMq.matches) $("decision").querySelector(".q-top")?.prepend(v2.todoEl);
  else {
    // Back under the goal row / headline that renderBodyTop put at the top, as on a fresh render
    const bg = $("background");
    const above = [...bg.querySelectorAll(":scope > .hd-goal, :scope > .cp-optional, :scope > .headline, :scope > .hd-cond")].pop();
    if (above) above.after(v2.todoEl);
    else bg.prepend(v2.todoEl);
  }
  v2.todoPointer.hidden = narrowMq.matches;
});

function renderLeft(d) {
  const root = $("background");
  root.replaceChildren();
  root.scrollTop = 0;
  if (!d) return;
  const ex = d.explanation;

  if (isCheckpoint(d)) {
    root.append(el("div", { class: "cp-recap-cap", text: t("checkpoint_kind") }), el("div", { class: "cp-recap", text: d.request.recap }));
    return;
  }
  if (d.kind === "approve_plan") {
    const plan = el("div", { class: "md" });
    const ref = verRef(d);
    if (ref && !planVers.has(ref.current)) loadVersions(d);
    const view = verView(d);
    const earlier = !!view && view.idx !== view.last;
    if (view) root.append(verBar(d, view));
    root.append(plan);
    if (view && !earlier) openChanged(d, view);
    const jobs = [earlier ? renderOldPlan(plan, d, view) : renderPlanMarkdown(plan, d, view)];
    // The hook puts the plan body into explanation.markdown, so continue only when it differs from the plan
    if (hasExplanation(d) && ex.markdown.trim() !== (d.request.plan ?? "").trim()) {
      const md = el("div", { class: "md" });
      root.append(el("hr"), md);
      jobs.push(renderMarkdown(md, parseFrontMatter(ex.markdown).body, d));
    }
    return Promise.all(jobs).catch(() => {});
  }
  if (hasExplanation(d)) {
    const m = modelFor(d);
    const lead = m.v2 ? [m.v2.whyBox ?? null, recBox(m.v2), unknownsRow(m.v2), againstBox(m.v2), assumptionsBox(m.v2)].filter(Boolean) : [];
    if (m.v2?.todoEl && !narrowMq.matches) root.append(m.v2.todoEl);
    if (lead.length) root.append(el("div", { class: "lead" }, ...lead));
    root.append(m.left);
    const aff = m.v2 ? affectsRow(m.v2) : null;
    if (aff) root.append(aff);
    return;
  }
  const code = ex?.none_reason ?? "";
  const reason = NONE_REASON_KEYS[code] ? t(NONE_REASON_KEYS[code]) : code;
  root.append(el("div", { class: "bg-note", text: reason ? t("no_explanation_reason", { reason }) : t("no_explanation") }));
}

// ---- Switching the view ----

function renderAll() {
  document.body.classList.remove("fullwide");
  closeOverlay();
  closeCommentPopover();
  const pd = shownPlanPd();
  const d = pd ?? decisions.get(shownId);
  if (!pd && d) logShown(d);
  $("main").hidden = !d;
  $("empty").hidden = !!d;
  renderHeader();
  renderList();
  if (pd) {
    const left = renderLeft(pd);
    renderPlanHead(pd);
    renderPlanRight(pd);
    refreshWide();
    left?.then?.(refreshWide);
    settleComments(left, pd);
    aside.sync();
    return;
  }
  const left = renderLeft(d);
  renderHead(d);
  renderRight(d);
  refreshWide();
  left?.then?.(refreshWide);
  settleComments(left, d);
  aside.sync();
}

// Show an item. A plan whose body is not loaded yet is fetched first (the screen stays as it is meanwhile)
function show(id) {
  if (isPlanId(id) && !planData.has(planNameOf(id))) {
    ensurePlanData(planNameOf(id)).then((ok) => { if (ok) { shownId = id; renderAll(); } });
    return;
  }
  shownId = id;
  renderAll();
}

// The next item: the first pending decision, else the newest new plan, else the idle screen
function advance() {
  const next = itemIds()[0] ?? null;
  if (isPlanId(next) && !planData.has(planNameOf(next))) {
    shownId = null;
    renderAll();
    show(next);
    return;
  }
  shownId = next;
  renderAll();
}

// A short beep (WebAudio) and a browser notification for a new decision, when settings ask for them and the tab is not in front
// One shared AudioContext: a context made without a user gesture starts suspended, so it is created / resumed on the first key or click
let audio = null;
function audioCtx() {
  try {
    audio ??= new (window.AudioContext ?? window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume?.()?.catch?.(() => {});
  } catch {}
  return audio;
}
for (const type of ["keydown", "click"]) document.addEventListener(type, () => { if (settings.notify.sound) audioCtx(); }, { capture: true });
function beep() {
  const ctx = audioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  } catch {}
}
function notifyArrival(d) {
  if (settings.notify.sound && !document.hasFocus()) beep();
  if (settings.notify.browser && document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      const n = new Notification(`ukagai · ${kindLabel(d)}`, { body: clip(titleOf(d), 120), tag: d.id });
      n.onclick = () => { window.focus(); n.close(); };
    } catch {}
  }
}

// Decisions whose "auto mode was not switched on" was toasted (once each; the initial list of a page load never toasts it)
const autoNotAppliedToasted = new Set();
function upsert(d) {
  const prev = decisions.get(d.id);
  // The flag comes after the plan's card closed (the ExitPlanMode that went through), so the card never shows it: a toast does, whatever is shown,
  // after the other toasts of this update
  const autoNote = loaded && d.delivery_flag === "auto_not_applied" && prev?.delivery_flag !== "auto_not_applied" && !autoNotAppliedToasted.has(d.id);
  if (autoNote) autoNotAppliedToasted.add(d.id);
  try {
    upsertDecision(d, prev);
  } finally {
    if (autoNote) toast(t("note_auto_not_applied"), { kind: "lost", ms: 6000 });
  }
}
function upsertDecision(d, prev) {
  decisions.set(d.id, d);
  if (d.status !== "pending") dropComments(d.id);
  if (d.kind === "approve_plan") queueMicrotask(refreshShownVersions);
  if (!prev && d.status === "pending" && loaded) notifyArrival(d);
  if (isCheckpoint(d) && d.response?.kind !== "continue" && d.response?.delivered_at && d.response.delivered_via !== "noop" && prev && !prev.response?.delivered_at) toast(t("checkpoint_delivered"), { kind: "ok" });
  if (d.id !== shownId) notifyBackground(prev, d);
  if (d.id === shownId) {
    if (d.status !== "pending") {
      if (!(isCheckpoint(d) && d.status === "cancelled")) toast(answeredText(d, "updated"));
      advance();
    } else if (!prev || prev.status !== d.status) {
      renderAll();
    }
    return;
  }
  // A decision needs an answer and a plan does not: it takes the screen from a plan (the plan keeps its state and is next)
  if (d.status === "pending" && (shownId == null || (isPlanId(shownId) && !prev))) {
    show(d.id);
    return;
  }
  // A question or a plan approval outranks a checkpoint on screen (unless an instruction is half typed)
  const cur = decisions.get(shownId);
  if (d.status === "pending" && !prev && !isCheckpoint(d) && cur && isCheckpoint(cur) && !draftOf(cur).free.get(0)?.text.trim()) {
    show(d.id);
    return;
  }
  if (shownId == null) renderAll(); else refreshItems();
}

async function loadAll() {
  const plansReq = api("/api/plans"); // independent of the decisions: fetched alongside
  plansReq.catch(() => {});
  const sessionsReq = api("/api/sessions").then((list) => { for (const x of Array.isArray(list) ? list : []) sessions.set(x.session_id, x); }).catch(() => {});
  const ds = await api("/api/decisions?status=pending");
  const seen = new Set();
  for (const d of ds) {
    seen.add(d.id);
    if (!decisions.has(d.id)) logSeen(d, loaded ? "resync" : "load");
    if ((decisions.has(d.id) && decisions.get(d.id).status !== d.status) || (!decisions.has(d.id) && isPlanId(shownId))) upsert(d);
    else decisions.set(d.id, d);
  }
  // Refetch decisions that are still pending locally but changed or vanished (missed SSE events, server restart)
  await Promise.all([...decisions.values()].filter((d) => d.status === "pending" && !seen.has(d.id)).map(async (d) => {
    try { upsert(await api(`/api/decisions/${d.id}`)); }
    catch (e) {
      if (e.message === "unauthorized") throw e;
      decisions.delete(d.id); // cannot fetch (404 etc.) = gone
      models.delete(d.id);
      drafts.delete(d.id);
      dropComments(d.id);
    }
  }));
  pruneComments((id) => isPlanId(id) || decisions.get(id)?.status === "pending");
  await sessionsReq;
  loaded = true;
  syncIdleNote(decisions.get(shownId)?.session.session_id);
  try { await loadPlans(await plansReq); } catch (e) { if (e.message === "unauthorized") throw e; }
  if (isPlanId(shownId)) {
    if (plans.has(planNameOf(shownId)) && planData.has(planNameOf(shownId))) refreshItems(); else advance();
    return;
  }
  const cur = decisions.get(shownId);
  if (!cur || cur.status !== "pending") advance();
  else refreshItems();
}

// SSE. When it drops, renew the cookie and reconnect after 2 s (then doubling, capped at 5 s); sync pending decisions on open
let es = null;
let retryMs = 2000;
let retryTimer = null;
let downSince = null; // when the stream dropped (null: it is up)
function connect() {
  clearTimeout(retryTimer);
  es?.close();
  es = new EventSource("/api/stream");
  es.addEventListener("decision.created", (e) => { const d = JSON.parse(e.data); logSeen(d, "sse"); upsert(d); });
  es.addEventListener("decision.updated", (e) => upsert(JSON.parse(e.data)));
  es.addEventListener("session.updated", (e) => { const x = JSON.parse(e.data); sessions.set(x.session_id, x); syncIdleNote(x.session_id); syncPlanInstruct(x.session_id); });
  es.addEventListener("aside.updated", (e) => aside.onUpdated(JSON.parse(e.data)));
  es.addEventListener("settings.updated", (e) => applySettings(JSON.parse(e.data)));
  es.addEventListener("plan.updated", (e) => onPlanUpdated(JSON.parse(e.data)));
  es.addEventListener("plan.removed", (e) => onPlanRemoved(JSON.parse(e.data).name));
  es.addEventListener("open", () => {
    guiLog("sse_open", { build: BUILD, ...(downSince === null ? {} : { down_ms: Date.now() - downSince }) }); downSince = null;
    retryMs = 2000;
    if (connDown) setConnDown(false);
    else $("banner").hidden = true;
    checkBuild();
    aside.resync();
    settingsReq().finally(() => loadAll().catch(() => {}));
  });
  es.addEventListener("error", () => {
    if (downSince === null) { downSince = Date.now(); guiLog("sse_error"); }
    es.close();
    setConnDown(true);
    const wait = retryMs;
    retryMs = Math.min(5000, retryMs * 2);
    retryTimer = setTimeout(async () => { await refreshAuth(); connect(); }, wait);
  });
}

// Leaving the page (a link to /settings, back / forward): close the stream so the browser's few connections per host are free for
// the next page (a page kept in the back/forward cache would hold its stream open); coming back from the cache reconnects and resyncs
window.addEventListener("pagehide", () => { clearTimeout(retryTimer); es?.close(); });
window.addEventListener("pageshow", (e) => { if (e.persisted) connect(); });

// ---- Keyboard ----

let lastG = 0; // time of the first g of gg

function cycle(step) {
  const list = itemIds();
  const i = list.indexOf(shownId);
  if (i < 0) { if (list.length) show(list[step > 0 ? 0 : list.length - 1]); return; }
  if (list.length < 2) return;
  show(list[(i + step + list.length) % list.length]);
}

// With an IME enabled, keydown has key "Process" and keyCode 229, so the character is lost.
// Outside text fields, decide the bound key from the physical key (code)
const CODE_KEYS = {
  KeyJ: "j", KeyK: "k", KeyH: "h", KeyL: "l", KeyB: "b", KeyI: "i", KeyG: "g", KeyC: "c", KeyY: "y", KeyA: "a", KeyN: "n", KeyF: "f", KeyE: "e", KeyV: "v", KeyO: "o", BracketLeft: "[", BracketRight: "]", Slash: "/", Period: ".", Comma: ",",
  Space: " ", Enter: "Enter", Escape: "Escape", Tab: "Tab",
};
function logicalKey(ev) {
  if (ev.key !== "Process" && ev.keyCode !== 229 && !ev.isComposing) return ev.key;
  const k = CODE_KEYS[ev.code];
  if (k === undefined) return ev.key;
  if (k === "/" && ev.shiftKey) return "?";
  if (k === "," && ev.shiftKey) return "<";
  if (k === "." && ev.shiftKey) return ">";
  return k === "g" && ev.shiftKey ? "G" : k;
}

function drawerKey(ev) {
  const key = logicalKey(ev);
  const list = drawerIds();
  if (key === "Escape" || key === "b" || key === "ArrowLeft") { ev.preventDefault(); setDrawer(false); }
  else if (key === "ArrowDown" || key === "ArrowUp" || key === "j" || key === "k") {
    ev.preventDefault();
    drawerIdx += key === "ArrowDown" || key === "j" ? 1 : -1;
    focusDrawerRow();
  } else if (key === "Enter") {
    ev.preventDefault();
    const id = list[clamp(drawerIdx, list.length)];
    if (id) show(id);
    setDrawer(false);
  } else if (key === "Tab") ev.preventDefault();
}

function cancelReject() {
  const d = decisions.get(shownId);
  draftOf(d).rejecting = false;
  renderRight(d);
}

// A suspicious identifier in the text opens "Can't answer" with it ticked
document.addEventListener("click", (e) => {
  const x = e.target instanceof Element ? e.target.closest(".term-undef") : null;
  if (x && ui?.kind === "question" && !ui.closed) openCannot(decisions.get(shownId), x.dataset.undef);
});

document.addEventListener("keydown", (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target;
  // A mouse-only helper button (tabindex=-1: copy, show all, full width, version tabs) keeps the focus after a click; let Enter / Space act on the cursor, not on it
  if (t instanceof HTMLButtonElement && t.tabIndex === -1) t.blur();
  const typing = (t instanceof HTMLInputElement && t.type === "text") || t instanceof HTMLTextAreaElement;
  // Keys during IME composition in a text field go to the input. Outside fields, judge by the physical key even with an IME on (logicalKey)
  if (typing && (ev.isComposing || ev.keyCode === 229)) return;
  if (overlay) { overlayKey(ev); return; }
  if (document.body.classList.contains("fullwide")) {
    const k = logicalKey(ev);
    if (k === "Escape" || k === "f" || k === "Tab") { ev.preventDefault(); setFullwide(false); }
    else if (k === "Enter") ev.preventDefault(); // no submit while full width
    return;
  }
  if (drawerOpen()) { drawerKey(ev); return; }
  const key = logicalKey(ev);
  if (!typing && key === ",") { ev.preventDefault(); openSettings(); return; }
  if (!typing && key === "f" && hasWide()) { ev.preventDefault(); setFullwide(true); return; }
  if (key === "Tab") { ev.preventDefault(); cycle(ev.shiftKey ? -1 : 1); return; }
  // On a long plan ← → (h l) switch between the plan zone and the options zone instead (Tab and [ ] still cycle)
  if (!typing && ui?.toc && (key === "h" || key === "l" || key === "ArrowLeft" || key === "ArrowRight")) { zoneKey(isPlanId(shownId) ? shownPlanPd() : decisions.get(shownId), key, ev); return; }
  if (!typing && (key === "h" || key === "l" || key === "ArrowLeft" || key === "ArrowRight")) {
    ev.preventDefault();
    cycle(key === "l" || key === "ArrowRight" ? 1 : -1);
    return;
  }
  if (!typing && key === "b" && drawerIds().length) { ev.preventDefault(); setDrawer(true); return; }
  if (!typing && key === "a" && aside.canAsk()) { ev.preventDefault(); aside.toggle(); return; }
  if (!typing && key === "Escape" && aside.isOpen()) { ev.preventDefault(); aside.close(); return; }
  if (!typing && key === "m" && commentTarget()) { ev.preventDefault(); commentKey(); return; }
  // [ ] cycle through the items
  if (!typing && (key === "[" || key === "]")) { ev.preventDefault(); cycle(key === "]" ? 1 : -1); return; }
  // < / > : the previous / next version of a plan that was rewritten after an instruction
  if (!typing && (key === "<" || key === ">") && verStep(shownPlanItem(), key === ">" ? 1 : -1)) { ev.preventDefault(); return; }
  if (!typing && key === "d" && verOldToggle(shownPlanItem())) { ev.preventDefault(); return; }
  if (isPlanId(shownId)) { planViewKey(ev); return; }
  if (shownId == null) return;
  if (!typing && key === "s") {
    // Not while the "Can't answer" / "None of these" panel is open (those keep the key for themselves)
    const sd = decisions.get(shownId);
    if (sd && historyOf(sd)?.first && !(ui?.kind === "question" && (draftOf(sd).cannot || draftOf(sd).none))) { ev.preventDefault(); openHistory(sd); return; }
  }
  if (!ui || ui.closed) return;
  const isBtn = t instanceof HTMLButtonElement && t.tabIndex !== -1;

  if (ui.kind === "checkpoint") {
    if (typing) {
      if (key === "Enter") { ev.preventDefault(); ui.sendCard(1); }
      else if (key === "Escape") { ev.preventDefault(); t.blur(); }
      else if ((key === "ArrowUp" || key === "ArrowDown") && t.value === "") { ev.preventDefault(); ui.setCursor(ui.cursor + (key === "ArrowDown" ? 1 : -1)); } // with text, the arrows stay text-field keys
      return;
    }
    if (key === "Enter" && isBtn) return;
    if (t instanceof HTMLInputElement) t.blur();
    if (key === "ArrowDown" || key === "j") { ev.preventDefault(); ui.setCursor(ui.cursor + 1); }
    else if (key === "ArrowUp" || key === "k") { ev.preventDefault(); ui.setCursor(ui.cursor - 1); }
    else if (key === "i" || key === "2") { ev.preventDefault(); ui.openInstruct(); }
    else if (key === ".") { ev.preventDefault(); ui.toggleExpand(); }
    else if (key === "1" || key === "3") { ev.preventDefault(); ui.setCursor(Number(key) - 1); ui.sendCard(Number(key) - 1); }
    else if (key === "Enter") { ev.preventDefault(); ui.sendCard(ui.cursor); }
    return;
  }

  if (ui.kind === "question") {
    const n = ui.cards.length;
    const dr = draftOf(decisions.get(shownId));
    if (dr.cannot) {
      // The "Can't answer this" panel
      const d = decisions.get(shownId);
      const c = dr.cannot;
      const rows = cannotRows(c);
      const move = (step) => { c.cur = clamp(c.cur + step, rows.length); renderRight(d); document.querySelector("#decision .cannot-panel .cursor")?.scrollIntoView({ block: "nearest" }); };
      if (typing && t === ui.cannotNote) {
        if (key === "Enter") {
          ev.preventDefault();
          const word = t.value.trim();
          if (reasonOf(c) === 0 && word) { // one more term
            const x = c.terms.find((y) => y.t === word);
            if (x) x.on = true; else c.terms.push({ t: word, on: true });
            c.add = "";
            renderRight(d);
            ui.cannotNote?.focus();
          } else ui.submitCannot();
        }
        else if (key === "Escape") { ev.preventDefault(); t.blur(); }
        else if (key === "ArrowUp" || key === "ArrowDown") { ev.preventDefault(); t.blur(); move(key === "ArrowDown" ? 1 : -1); }
        return;
      }
      if (key === "Enter" && isBtn) return;
      if (key === " " && isBtn) return;
      if (key === "ArrowDown" || key === "j") { ev.preventDefault(); move(1); }
      else if (key === "ArrowUp" || key === "k") { ev.preventDefault(); move(-1); }
      else if (key === " ") {
        ev.preventDefault();
        const row = rows[c.cur];
        if (row.kind === "term") { c.terms[row.i].on = !c.terms[row.i].on; renderRight(d); }
      }
      else if (key === "Enter") { ev.preventDefault(); ui.submitCannot(); }
      else if (key === "i") { ev.preventDefault(); ui.cannotNote?.focus(); }
      else if (key === "n") { ev.preventDefault(); openNone(d); }
      else if (key === "Escape" || key === "x") { ev.preventDefault(); closeCannot(d); }
      return;
    }
    if (dr.none) {
      // The "None of these" type picker
      const move = (step) => { dr.none.cursor = clamp(dr.none.cursor + step, NONE_TYPES.length); syncNone(); };
      if (typing && t === ui.noneNote) {
        if (key === "Enter") { ev.preventDefault(); ui.submitNone(); }
        else if (key === "Escape") { ev.preventDefault(); t.blur(); }
        else if (key === "ArrowUp" || key === "ArrowDown") { ev.preventDefault(); t.blur(); move(key === "ArrowDown" ? 1 : -1); }
        return;
      }
      if (key === "Enter" && isBtn) return;
      if (key === "ArrowDown" || key === "j") { ev.preventDefault(); move(1); }
      else if (key === "ArrowUp" || key === "k") { ev.preventDefault(); move(-1); }
      else if (key === "Enter") { ev.preventDefault(); ui.submitNone(); }
      else if (key === "i") { ev.preventDefault(); ui.noneNote?.focus(); }
      else if (key === "Escape" || key === "n") { ev.preventDefault(); closeNone(decisions.get(shownId)); }
      else if (key === "x") { ev.preventDefault(); openCannot(decisions.get(shownId)); }
      else if (typing) return;
      return;
    }
    if (typing) {
      if (key === "Enter") {
        ev.preventDefault();
        if (ui.needSubmit) { if (!ui.submit.disabled) ui.submit.click(); }
        else if (t === ui.freeText) ui.sendCard(n - 1); // empty: nothing is sent
      }
      else if (key === "Escape") { ev.preventDefault(); t.blur(); }
      else if (n && (key === "ArrowUp" || key === "ArrowDown") && !(t === ui.freeText && t.value !== "")) {
        ev.preventDefault();
        ui.setCursor(ui.cursor + (key === "ArrowDown" ? 1 : -1), true);
      }
      return;
    }
    if (key === "Enter" && isBtn && (!ui.submit || t !== ui.submit)) return; // leave it to the button's default action
    if (key === " " && isBtn) return;
    if (t instanceof HTMLInputElement) t.blur(); // avoid doubling with the native selection
    const onFree = n > 0 && ui.cursor === n - 1;
    const now = Date.now();
    const gg = key === "g" && now - lastG < 1000;
    lastG = key === "g" && !gg ? now : 0;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "j" || key === "k") {
      if (!n) return;
      ev.preventDefault();
      ui.setCursor(ui.cursor + (key === "ArrowDown" || key === "j" ? 1 : -1), true);
    } else if (gg || key === "G" || key === "Home" || key === "End") {
      if (!n) return;
      ev.preventDefault();
      ui.setCursor(gg || key === "Home" ? 0 : n - 1, true);
    } else if (key === ".") {
      ev.preventDefault();
      ui.toggleExpand();
    } else if (key === "c") {
      if (!ui.copy) return;
      ev.preventDefault();
      ui.copy();
    } else if (key === "?") {
      if (!ui.v2?.terms.length) return;
      ev.preventDefault();
      openTerms(ui.v2);
    } else if (key === "e") {
      ev.preventDefault();
      jumpEvidence();
    } else if (key === "v") {
      if (!ui.v2?.hasExtra) return;
      ev.preventDefault();
      openCompare(ui.v2, ui);
    } else if (key === "y") {
      ev.preventDefault();
      copyBadge();
    } else if (key === "n") {
      if (!ui.single) return;
      ev.preventDefault();
      openNone(decisions.get(shownId));
    } else if (key === "x") {
      if (!ui.single) return;
      ev.preventDefault();
      openCannot(decisions.get(shownId));
    } else if (key === "w" && !typing) {
      const wd = decisions.get(shownId);
      if (!withdrawable(wd)) return;
      ev.preventDefault();
      withdraw(wd, draftOf(wd));
    } else if (key === "i") {
      if (!ui.freeText) return;
      ev.preventDefault();
      ui.setCursor(n - 1, false);
      ui.freeText.focus();
    } else if (key === " ") {
      if (!ui.multi) return;
      ev.preventDefault();
      ui.cards[ui.cursor].input.click();
    } else if (/^[1-4]$/.test(key)) {
      if (ui.needSubmit || Number(key) > ui.optCount) return;
      ev.preventDefault();
      ui.sendCard(Number(key) - 1); // straight to that card, the cursor stays
    } else if (key === "Enter") {
      ev.preventDefault();
      if (onFree && ui.freeText.value.trim() === "") ui.freeText.focus();
      else if (!ui.needSubmit) ui.sendCard(ui.cursor);
      else if (!ui.submit.disabled) ui.submit.click();
    }
    return;
  }

  // Plan: the zone keys (a long plan), then the option list Approve / Instruct / Reject
  const pd = decisions.get(shownId);
  if (typing) {
    const empty = t.value === "";
    const leave = (key === "ArrowUp" || key === "ArrowDown") && empty; // an empty box lets the arrows through; with text they stay text-field keys
    if (t.id === "instruct") {
      if (key === "Escape") { ev.preventDefault(); t.blur(); }
      else if (leave) { ev.preventDefault(); ui.setCursor(ui.cursor + (key === "ArrowDown" ? 1 : -1)); }
      else if (key === "ArrowLeft" && empty && ui.toc) { ev.preventDefault(); setPlanZone(pd, "plan"); }
    } else if (t.id === "reason") {
      if (key === "Escape") { ev.preventDefault(); cancelReject(); }
      else if (leave) { ev.preventDefault(); ui.setCursor(ui.cursor + (key === "ArrowDown" ? 1 : -1)); }
      else if (key === "ArrowLeft" && empty && ui.toc) { ev.preventDefault(); setPlanZone(pd, "plan"); }
    }
    return;
  }
  if (key === "Enter" && isBtn) return;
  if (ui.toc && zoneKey(pd, key, ev)) return;
  const inPlan = ui.toc && planZone(pd) === "plan";
  if (key === ".") { ev.preventDefault(); ui.toggleExpand(); }
  else if (key === "Escape" && draftOf(pd).rejecting) { ev.preventDefault(); cancelReject(); }
  else if (key === "i") { ev.preventDefault(); ui.openInstruct(); }
  else if (key === "y" || key === "1") { ev.preventDefault(); ui.approve.click(); }
  else if (key === "2") { ev.preventDefault(); ui.openInstruct(); }
  else if (key === "n" || key === "3") { ev.preventDefault(); ui.startReject(); }
  else if (!inPlan && (key === "ArrowUp" || key === "k")) { ev.preventDefault(); ui.setCursor(ui.cursor - 1); }
  else if (!inPlan && (key === "ArrowDown" || key === "j")) { ev.preventDefault(); ui.setCursor(ui.cursor + 1); }
  else if (!inPlan && key === "Enter") {
    ev.preventDefault();
    if (ui.cursor === 0) ui.approve.click();
    else if (ui.cursor === 1) ui.openInstruct(); // the card: the box takes the focus (sending is Enter in the box)
    else if (draftOf(pd).reason.trim()) document.querySelector("#decision .reject-box .btn").click();
    else ui.startReject();
  }
});

pendingBtn.addEventListener("click", () => setDrawer(!drawerOpen()));
$("backdrop").addEventListener("click", () => setDrawer(false));

setInterval(() => {
  for (const e of document.querySelectorAll(".age")) {
    e.textContent = e.dataset.tpl ? t(e.dataset.tpl, { age: ageText(e.dataset.created) }) : elapsed(e.dataset.created);
  }
}, 10000);

$("build").textContent = `build ${BUILD}`;

// Apply the display language: static text in index.html, then everything rendered from decisions.
// The language is read from <html data-lang>; changing it later (tests do) re-renders in place.
function renderDrawerKeys() {
  $("drawer-keys").replaceChildren(boldKeys(el("span", { text: `↑↓ ${t("key_move")} · Enter ${t("key_show")} · Esc ← ${t("key_close")}` })));
}
function applyLang() {
  applyStatic();
  renderDrawerKeys();
  renderEmptyText();
  if (connDown) showBanner(t("cannot_connect", { origin: location.origin }));
  models.clear(); // cached models hold localized DOM (copy button, callout labels, fold summaries)
  renderAll();
}
applyStatic();
renderDrawerKeys();
renderEmptyText();
new MutationObserver(applyLang).observe(document.documentElement, { attributes: true, attributeFilter: ["data-lang"] });

// Tabs: a tab the server opened (`?autostart=1`) closes itself when another ukagai tab answers within AUTO_CLOSE_WINDOW_MS.
const AUTO_CLOSE_WINDOW_MS = 5000;
const AUTO = new URLSearchParams(location.search).get("autostart") === "1";
if (AUTO) history.replaceState(null, "", location.pathname);
try {
  const tabs = new BroadcastChannel("ukagai-tabs");
  const loadedAt = Date.now();
  tabs.onmessage = (e) => {
    const type = e.data?.type;
    if (type === "anyone") tabs.postMessage({ type: "here" });
    else if (AUTO && (type === "here" || type === "hello") && Date.now() - loadedAt <= AUTO_CLOSE_WINDOW_MS) window.close();
  };
  tabs.postMessage({ type: "hello" });
  if (AUTO) tabs.postMessage({ type: "anyone" });
} catch {
  // no BroadcastChannel: tabs do not talk
}

settingsReq().finally(() => { loadAll().catch(() => {}); });
connect();
