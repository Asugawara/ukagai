// A Markdown file named in a footnote opens in a folded box under the footnote (docs/spec/markdown.md 2.12).
// A real server (temp HOME) and a real browser (agent-browser). Skipped when agent-browser is not on PATH.
import { after, before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { optInPlanAutoShow } from "../support/plans-auto.js";
import { holdLease } from "./lease.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HAS_BROWSER = spawnSync("agent-browser", ["--version"], { stdio: "ignore" }).status === 0;
const SHOTS = process.env.UKAGAI_SHOTS_DIR ?? join(tmpdir(), "ukagai-shots");
mkdirSync(SHOTS, { recursive: true });

let home = "";
let top = "";
let scratch = "";
let port = 0;
let token = "";
let serve: ChildProcess | undefined;
let base = "";
let opened = false;
const projects: string[] = []; // throwaway project directories of the tests
const session = `ukagai-peek-${process.pid}-${Date.now().toString(36)}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });
}

function ab(...args: string[]): string {
  return execFileSync("agent-browser", args, { env: { ...process.env, AGENT_BROWSER_SESSION: session }, encoding: "utf8", timeout: 30000 }).trim();
}

/** Parse the stdout of eval (a JSON string). A JSON.stringify'd value comes out wrapped twice */
function ev<T = any>(js: string): T {
  const out = ab("eval", js).split("\n").at(-1)!;
  let v: unknown = JSON.parse(out);
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch {}
  }
  return v as T;
}

async function waitFor(what: string, js: string, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    let ok = false;
    try { ok = ev(`!!(${js})`) === true; } catch {}
    if (ok) return;
    assert.ok(Date.now() < end, `condition not met in time: ${what}`);
    await sleep(100);
  }
}

const key = (k: string) => ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true })), "ok"`);
const count = (sel: string) => ev<number>(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const text = (sel: string) => ev<string>(`"t:" + ((document.querySelector(${JSON.stringify(sel)}) ?? {}).textContent ?? "")`).slice(2);
const texts = (sel: string) => ev<string[]>(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim()))`);

async function api(path: string, body?: unknown) {
  const go = () => fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await go().catch(() => go());
  return res.json() as Promise<any>;
}

async function cancelAll() {
  const list = (await api("/api/decisions?status=pending")) as { id: string }[];
  for (const d of list) await api(`/api/decisions/${d.id}/cancel`, {});
}

/** A solid-colour PNG (no dependency): signature, IHDR, one IDAT, IEND */
function png(w: number, h: number, [r, g, b]: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

before(async () => {
  if (!HAS_BROWSER) return;
  home = mkdtempSync(join(tmpdir(), "ukagai-peek-"));
  top = mkdtempSync(join(tmpdir(), "claude-ukagai-peek-")); // <tmp>/claude-*/<project>/<session>/scratchpad, like Claude Code
  scratch = join(top, "-proj", "sess-md", "scratchpad");
  mkdirSync(join(scratch, "ukagai", "shots"), { recursive: true });
  writeFileSync(join(scratch, "ukagai", "shots", "ok.png"), png(640, 360, [37, 99, 235]));
  mkdirSync(join(home, ".claude", "plans", "img"), { recursive: true });
  writeFileSync(join(home, ".claude", "plans", "img", "plan-shot.png"), png(320, 200, [22, 163, 74]));
  const dataDir = join(home, "data");
  optInPlanAutoShow(dataDir);
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  serve = spawn(process.execPath, ["--import", "tsx", "src/cli.ts", "serve", "--port", String(port), "--data-dir", dataDir], { cwd: ROOT, stdio: "ignore", env: { ...process.env, HOME: home, UKAGAI_DISABLE: "1" } });
  const end = Date.now() + 20000;
  for (;;) {
    try { if ((await fetch(base + "/healthz")).ok) break; } catch {}
    assert.ok(Date.now() < end, "serve did not start");
    await sleep(100);
  }
  token = readFileSync(join(dataDir, "token"), "utf8").trim();
  ab("open", base + "/", "--viewport", "1440x900");
  opened = true;
});

after(async () => {
  if (opened) { try { ab("close"); } catch {} }
  serve?.kill();
  for (const d of [home, top, ...projects]) if (d) rmSync(d, { recursive: true, force: true });
});

function gui(name: string, fn: (t: TestContext) => Promise<void>) {
  test(`GUI md-peek: ${name}`, { skip: HAS_BROWSER ? false : "agent-browser is not installed" }, async (t) => {
    await cancelAll();
    ab("set", "viewport", "1440", "900");
    try { await fn(t); } finally { await cancelAll(); }
  });
}

async function seedDoc(markdown: string, question: string, file = "ex.md", labels = ["A (Recommended)", "B"], cwd = ROOT): Promise<{ id: string }> {
  const docPath = join(scratch, "ukagai", file);
  writeFileSync(docPath, markdown);
  const d = await api("/api/decisions", {
    tool_use_id: `toolu_peek_${process.pid}_${Date.now()}`,
    kind: "answer_question",
    session: { session_id: "00000000-0000-0000-0009-000000000001", cwd, transcript_path: join(home, ".claude", "projects", "p", "none.jsonl"), scratchpad_dir: scratch },
    request: { questions: [{ question, header: "Store", multiSelect: false, options: labels.map((label) => ({ label, description: label })) }] },
    explanation: { path: docPath, markdown, has: { mermaid: true, table: true, diff: true }, match: "question", attached_via: "first_call" },
  });
  assert.ok(d.id, `cannot create decision: ${JSON.stringify(d)}`);
  await holdLease(api, d.id);
  return { id: d.id };
}

const BG = "#background";
const QUESTION = "Which store should hold the cache, A or B?";
const BENCH = "# Bench report\n\nRan 3 times.\n\n```\n# not a heading\n```\n\n| run | ms |\n|---|---|\n| 1 | 40 |\n\n![pic](shots/ok.png)\n\nSee `other.md` and `src/x.ts:3`.\n" + "filler line\n".repeat(60);

function doc(refs: string): string {
  return `---\nukagai: 1\nquestion: ${QUESTION}\n---\n\n## Why this decision is needed now\n\nThe bench ran[^1] and the notes agree[^2].\n\n## Options\n\n| Option | What happens if chosen | Risks and how to undo |\n|---|---|---|\n| A (Recommended) | Use A | Undo: revert the file |\n| B | Use B | Undo: revert the file |\n\n## Recommendation\n\nA is the better store. If B is cheaper, B.\n\n## What I checked\n\n${refs}\n`;
}

gui("a footnote that is only a path: closed row shows heading and lines, › opens a scrolling body, Close removes it", async () => {
  const dir = join(scratch, "bl", "reports");
  mkdirSync(join(dir, "shots"), { recursive: true });
  writeFileSync(join(dir, "bench.md"), BENCH);
  writeFileSync(join(dir, "notes.md"), "\n\nfirst line of the notes\nsecond\n");
  writeFileSync(join(dir, "shots", "ok.png"), png(320, 180, [37, 99, 235]));
  await seedDoc(doc(`[^1]: \`${join(dir, "bench.md")}\`\n[^2]: ${join(dir, "notes.md")}`), QUESTION);
  await waitFor("footnotes", `document.querySelectorAll("${BG} .fn-def").length === 2`, 15000);

  assert.equal(count(`${BG} .fn-def .fr-toggle[data-md]`), 2); // with and without backticks
  // A .md path is a short chip (folders above the closest one hidden by CSS), with its full path kept in the title
  assert.equal(ev<boolean>(`[...document.querySelectorAll("${BG} .fn-def code.md-ref")].length === 2 && [...document.querySelectorAll("${BG} .fn-def code.md-ref")].every((c) => c.classList.contains("short"))`), true);
  assert.equal(ev<string>(`getComputedStyle(document.querySelector("${BG} .fn-def[data-fn='1'] code .fr-up")).display`), "none");
  assert.equal(ev<boolean>(`document.querySelector("${BG} .fn-def[data-fn='1'] code").title.endsWith("/bl/reports/bench.md")`), true);
  assert.equal(ev<boolean>(`[...document.querySelectorAll("${BG} .fn-def")].every((d) => d.querySelectorAll(".fr-toggle").length === 1)`), true); // one › per row
  await waitFor("summaries", `document.querySelectorAll("${BG} .fn-md-meta").length === 2 && [...document.querySelectorAll("${BG} .fn-md-meta")].every((e) => e.textContent)`);
  assert.match(text(`${BG} .fn-def[data-fn="1"] .fn-md-meta`), /^Bench report · \d+ lines$/);
  assert.equal(text(`${BG} .fn-def[data-fn="2"] .fn-md-meta`).startsWith("first line of the notes"), true);
  assert.equal(ev<string>(`document.querySelector("${BG} sup.fn[data-fn='1']").dataset.def`), "bench.md — Bench report");
  assert.equal(count(".md-peek"), 0); // closed by default

  const cards = count(`${BG} label.opt`);
  const rec = ev<string>(`"t:" + [...document.querySelectorAll("${BG} .opt.recommended")].map((e) => e.textContent).join("|")`);
  ev(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").click(), "ok"`);
  await waitFor("body with a table", `document.querySelector(".md-peek .md-peek-body table")`);
  assert.equal(count(".md-peek .md-peek-body table"), 1);
  assert.equal(ev<string>(`getComputedStyle(document.querySelector(".md-peek-body")).maxHeight`), ev<string>(`String(parseFloat(getComputedStyle(document.querySelector(".md-peek-body")).fontSize) * 18) + "px"`));
  const src = ev<string>(`"t:" + document.querySelector(".md-peek-body img").getAttribute("src")`).slice(2);
  assert.equal(src.startsWith("/api/files?decision="), true, src);
  assert.equal(decodeURIComponent(src).endsWith(`/bl/reports/shots/ok.png`), true, src); // next to the .md, not next to the explanation
  ev(`document.querySelector(".md-peek-body img").scrollIntoView(), "ok"`); // lazy: it loads when scrolled into the box
  await waitFor("relative image loaded", `document.querySelector(".md-peek-body img")?.naturalWidth > 0`);
  assert.equal(text(".md-peek .md-peek-body h1"), "Bench report");
  assert.equal(count(".md-peek .fr-toggle"), 0); // one level: no › on a .md reference inside the box
  assert.equal(ev<boolean>(`document.querySelector(".md-peek").previousElementSibling.matches(".fn-def[data-fn='1']")`), true); // right under its row
  assert.equal(ev<boolean>(`document.querySelector(".md-peek").classList.contains("overflows")`), true); // 60 filler lines: more below
  assert.equal(count(`${BG} label.opt`), cards);

  ev(`document.querySelectorAll(".md-peek .md-peek-btn")[0].click(), "ok"`); // Full screen
  await waitFor("full screen overlay", `document.querySelector(".overlay.mdfull table")`);
  key("Escape");
  await waitFor("overlay closed", `!document.querySelector(".overlay.mdfull")`);

  ev(`document.querySelectorAll(".md-peek .md-peek-btn")[1].click(), "ok"`); // Close
  await waitFor("box removed", `!document.querySelector(".md-peek")`);
  assert.equal(ev<boolean>(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").getAttribute("aria-expanded") === "false"`), true);
  assert.equal(count(`${BG} label.opt`), cards);
  assert.equal(ev<string>(`"t:" + [...document.querySelectorAll("${BG} .opt.recommended")].map((e) => e.textContent).join("|")`), rec);
});

gui("a file that cannot be read shows one not-found line and keeps the footnote; ![x](x.md) stays a missing image", async () => {
  const dir = join(scratch, "bl", "reports");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "gone-target.md"), "x");
  const missing = join(dir, "missing.md");
  const markdown = doc(`[^1]: \`${missing}\` is gone\n[^2]: \`${join(dir, "gone-target.md")}\`\n\nA picture: ![nope](${join(dir, "gone-target.md")})`);
  await seedDoc(markdown, QUESTION);
  await waitFor("footnotes", `document.querySelectorAll("${BG} .fn-def").length === 2`, 15000);
  ev(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").click(), "ok"`);
  await waitFor("not found line", `document.querySelector(".md-peek.missing")`);
  assert.equal(text(".md-peek.missing").startsWith("Not found."), true);
  assert.equal(count(".md-peek .md-peek-body"), 0);
  assert.equal(text(`${BG} .fn-def[data-fn="1"] .fn-text`).includes("is gone"), true);
  await waitFor("image reported missing", `document.querySelector("${BG} .img-missing")`);
});

/** Empty files.dirs again (a Bearer cannot change `files`, so this goes through the page's cookie) */
const resetFiles = () => ev(`fetch("/api/settings", { credentials: "same-origin" }).then((r) => r.json()).then((s) => fetch("/api/settings", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, files: { dirs: [] } }) })).then((r) => r.status)`);

gui("a file in a folder outside the readable ones: the box offers the folder (home as ~) and the settings link; the button allows it and the text appears; a Japanese folder name still gets its ›", async () => {
  const real = realpathSync(home);
  const dir = join(real, "outdocs", "日本語のメモ");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "menu.md"), "# Menu of the day\n\nsoup\n");
  await resetFiles();
  await seedDoc(doc(`[^1]: ${join(dir, "menu.md")}\n[^2]: \`${join(dir, "menu.md")}\``), QUESTION);
  await waitFor("footnotes", `document.querySelectorAll("${BG} .fn-def").length === 2`, 15000);
  // the bare path (the second footnote has it in backticks) got its chip and ›: the folder name is not ASCII
  assert.equal(count(`${BG} .fn-def[data-fn='1'] .fr-toggle[data-md]`), 1);
  assert.equal(count(`${BG} .fn-def[data-fn='2'] .fr-toggle[data-md]`), 1);
  ev(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").click(), "ok"`);
  await waitFor("outside box", `document.querySelector(".md-peek.outside .md-peek-allow")`);
  assert.equal(text(".md-peek .md-peek-note"), "It is outside the folders ukagai may read.");
  assert.equal(text(".md-peek .md-peek-allow"), "Grant read access to ~/outdocs/日本語のメモ");
  assert.equal(ev<boolean>(`document.querySelector(".md-peek .md-peek-allow svg") !== null`), true, "the button starts with the folder-check icon");
  assert.equal(ev<string>(`document.querySelector(".md-peek .md-peek-link").getAttribute("href")`), "/settings#files");
  assert.equal(text(".md-peek .md-peek-link"), "Open Read access");
  assert.equal(ev<boolean>(`document.querySelector(".md-peek .md-peek-link svg") !== null`), true, "the link starts with the settings icon");
  ev(`document.querySelector(".md-peek .md-peek-allow").click(), "ok"`);
  await waitFor("the text", `document.querySelector(".md-peek .md-peek-body h1")?.textContent === "Menu of the day"`);
  assert.equal(count(".md-peek.outside"), 0);
  assert.equal(count(".md-peek"), 1);
  const dirs = ev<string[]>(`fetch("/api/settings", { credentials: "same-origin" }).then((r) => r.json()).then((s) => JSON.stringify(s.files.dirs))`);
  assert.deepEqual(dirs, [dir]);
  // the closed rows read the file too (heading and lines)
  await waitFor("summaries", `document.querySelectorAll("${BG} .fn-md-meta").length === 2 && [...document.querySelectorAll("${BG} .fn-md-meta")].every((e) => e.textContent.startsWith("Menu of the day"))`);
  await resetFiles();
});

gui("a bare path whose name has a decomposed dakuten (NFD, as macOS writes it) gets its › and the text opens", async () => {
  const real = realpathSync(home);
  const dir = join(real, "outdocs", "nfd");
  const nfdName = "カ\u3099イド.md"; // ガイド.md with the dakuten as a combining mark (U+3099)
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, nfdName), "# Guide NFD\n\nhello\n");
  await resetFiles();
  await seedDoc(doc(`[^1]: ~/outdocs/nfd/${nfdName}`), QUESTION);
  await waitFor("footnotes", `document.querySelectorAll("${BG} .fn-def").length === 1`, 15000);
  assert.equal(count(`${BG} .fn-def[data-fn='1'] .fr-toggle[data-md]`), 1);
  ev(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").click(), "ok"`);
  await waitFor("outside box", `document.querySelector(".md-peek.outside .md-peek-allow")`);
  ev(`document.querySelector(".md-peek .md-peek-allow").click(), "ok"`);
  await waitFor("the text", `document.querySelector(".md-peek .md-peek-body h1")?.textContent === "Guide NFD"`);
  await resetFiles();
});

gui("a file in a place ukagai never reads gets the plain not-found line and no button", async () => {
  const real = realpathSync(home);
  mkdirSync(join(real, ".ssh"), { recursive: true });
  writeFileSync(join(real, ".ssh", "notes.md"), "# secret\n");
  await resetFiles();
  await seedDoc(doc(`[^1]: \`${join(real, ".ssh", "notes.md")}\``), QUESTION);
  await waitFor("footnotes", `document.querySelectorAll("${BG} .fn-def").length === 1`, 15000);
  ev(`document.querySelector("${BG} .fn-def[data-fn='1'] .fr-toggle").click(), "ok"`);
  await waitFor("not found", `document.querySelector(".md-peek.missing")`);
  assert.equal(text(".md-peek.missing").startsWith("Not found. The file is missing, inside a folder that holds secrets"), true);
  assert.equal(count(".md-peek .md-peek-allow"), 0);
  assert.equal(count(".md-peek .md-peek-link"), 0);
});
