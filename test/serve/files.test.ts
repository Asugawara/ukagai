import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { FRAME_CSP, FRAME_POLICY, fileTag } from "../../src/serve/files.js";
import { FRAME_HELPER } from "../../src/serve/frame-helper.js";
import { start, type ServeHandle } from "../../src/serve/index.js";

const roots: string[] = [];
const handles: ServeHandle[] = [];
after(async () => {
  for (const h of handles) await h.close();
  for (const d of roots) rmSync(d, { recursive: true, force: true });
});

const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "ukagai-files-"));
  roots.push(d);
  return d;
};
const PNG = Buffer.from("89504e470d0a1a0a", "hex");
const put = (path: string, body: Buffer | string = PNG): string => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
  return path;
};

async function env() {
  const home = tmp();
  const dataDir = tmp();
  const top = mkdtempSync(join(tmpdir(), "claude-ukagai-files-")); // <tmp>/claude-*/<project>/<session>/scratchpad, like Claude Code
  roots.push(top);
  const scratch = join(top, "-proj", "sess-1", "scratchpad");
  const doc = join(scratch, "ukagai", "ex.md");
  mkdirSync(join(scratch, "ukagai"), { recursive: true });
  const h = await start({ port: 0, dataDir, home });
  handles.push(h);
  const url = `http://127.0.0.1:${h.port}`;
  const res = await fetch(url + "/api/decisions", {
    method: "POST",
    headers: { authorization: `Bearer ${h.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      tool_use_id: "tu-files",
      kind: "answer_question",
      session: { session_id: "sess-1", cwd: "/nonexistent-ukagai-cwd", transcript_path: join(home, ".claude", "projects", "p", "sess-1.jsonl"), scratchpad_dir: scratch },
      request: { questions: [{ question: "Q?", header: "Q", options: [{ label: "A" }, { label: "B" }], multiSelect: false }] },
      explanation: { path: doc, markdown: "---\nukagai: 1\n---\n## Why this decision is needed now\nx\n", has: { mermaid: false, table: false, diff: false }, match: "question", attached_via: "first_call" },
    }),
  });
  const { id } = (await res.json()) as { id: string };
  const session = { session_id: "sess-2", cwd: "/nonexistent-ukagai-cwd", transcript_path: join(home, ".claude", "projects", "p", "sess-2.jsonl"), scratchpad_dir: scratch };
  /** Another decision of the same server: a plan approval (planFilePath as given) or a question whose explanation sits at `explanationPath` */
  const seed = async (extra: Record<string, unknown>, n: string): Promise<string> => {
    const r = await fetch(url + "/api/decisions", { method: "POST", headers: { authorization: `Bearer ${h.token}`, "content-type": "application/json" }, body: JSON.stringify({ tool_use_id: `tu-${n}`, session: { ...session, session_id: `sess-${n}` }, ...extra }) });
    assert.equal(r.status, 201, await r.clone().text());
    return ((await r.json()) as { id: string }).id;
  };
  const approve = (planFilePath: string, n: string) => seed({ kind: "approve_plan", request: { plan: "# P\n", planFilePath } }, n);
  const explained = (path: string, n: string) => seed({
    kind: "answer_question",
    request: { questions: [{ question: `Q ${n}?`, header: "Q", options: [{ label: "A" }, { label: "B" }], multiSelect: false }] },
    explanation: { path, markdown: "---\nukagai: 1\n---\n## Why this decision is needed now\nx\n", has: { mermaid: false, table: false, diff: false }, match: "question", attached_via: "first_call" },
  }, n);
  const get = (q: string, auth = true) => fetch(`${url}/api/files?${q}`, { headers: auth ? { authorization: `Bearer ${h.token}` } : {} });
  const file = (path: string, auth = true) => get(`decision=${id}&path=${encodeURIComponent(path)}`, auth);
  const fileOf = (id: string, path: string) => get(`decision=${id}&path=${encodeURIComponent(path)}`);
  return { home, dataDir, scratch, id, url, h, get, file, approve, explained, fileOf };
}

/** What every non-200 answer of /api/files carries: it satisfies FRAME_POLICY, so the frame shows the error instead of a broken-page icon */
const ERROR_CSP = "sandbox; default-src 'none'; base-uri 'none'";

test("served: relative to the document dir, scratchpad (absolute and ../), plans dir, data dir; headers", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "shots", "a.png"));
  put(join(e.scratch, "other", "b.JPG"));
  put(join(e.dataDir, "c.webp"));
  put(join(e.home, ".claude", "plans", "img", "d.gif"));

  const a = await e.file("shots/a.png");
  assert.equal(a.status, 200);
  assert.equal(a.headers.get("content-type"), "image/png");
  assert.equal(a.headers.get("x-content-type-options"), "nosniff");
  assert.equal(a.headers.get("cache-control"), "private, no-cache");
  assert.deepEqual(Buffer.from(await a.arrayBuffer()), PNG);

  assert.equal((await e.file("../other/b.JPG")).status, 200); // scratchpad root, outside the document dir
  assert.equal((await e.file(join(e.scratch, "other", "b.JPG"))).headers.get("content-type"), "image/jpeg");
  assert.equal((await e.file(join(e.dataDir, "c.webp"))).headers.get("content-type"), "image/webp");
  const plan = await e.get(`plan=${encodeURIComponent("p.md")}&path=${encodeURIComponent("img/d.gif")}`);
  assert.equal(plan.status, 200);
  assert.equal(plan.headers.get("content-type"), "image/gif");
});

test("forbidden and missing are all 404 with the same body", async () => {
  const e = await env();
  const outside = put(join(tmp(), "secret.png"));
  put(join(e.scratch, "ukagai", "note.txt"), "text");
  put(join(e.scratch, "ukagai", "big.png"), Buffer.alloc(10 * 1024 * 1024 + 1));
  mkdirSync(join(e.scratch, "ukagai", "dir.png"));
  symlinkSync(outside, join(e.scratch, "ukagai", "link.png"));
  put(join(e.home, "home.png"));

  for (const p of [outside, "link.png", "dir.png", "note.txt", "big.png", "missing.png", "../../../../../../etc/passwd.png", join(e.home, "home.png"), "", "a\0.png"]) {
    const r = await e.file(p);
    assert.equal(r.status, 404, p);
    assert.deepEqual(await r.json(), { error: "not found" });
    assert.equal(r.headers.get("content-security-policy"), ERROR_CSP, p); // opts in, so the GUI's frame shows the error text
  }
  assert.equal((await e.get(`decision=nope&path=a.png`)).status, 404);
  assert.equal((await e.get(`path=a.png`)).status, 404);
  assert.equal((await e.get(`plan=${encodeURIComponent("../x.md")}&path=a.png`)).status, 404);
  assert.equal((await e.get(`plan=p.md&path=${encodeURIComponent(outside)}`)).status, 404);
});

test("a plan's image outside the plans dir is not served; a symlink in the plans dir cannot escape", async () => {
  const e = await env();
  const outside = put(join(tmp(), "secret.png"));
  mkdirSync(join(e.home, ".claude", "plans"), { recursive: true });
  symlinkSync(outside, join(e.home, ".claude", "plans", "esc.png"));
  assert.equal((await e.get(`plan=p.md&path=esc.png`)).status, 404);
});

test("401 without a cookie or bearer; the GUI cookie works", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "a.png"));
  const none = await e.file("a.png", false);
  assert.equal(none.status, 401);
  assert.equal(none.headers.get("content-security-policy"), ERROR_CSP);
  const bad = await fetch(`${e.url}/api/files?decision=${e.id}&path=a.png`, { headers: { authorization: "Bearer wrong" } });
  assert.equal(bad.status, 401);
  const page = await fetch(e.url + "/");
  const cookie = (page.headers.get("set-cookie") ?? "").split(";")[0]!;
  const ok = await fetch(`${e.url}/api/files?decision=${e.id}&path=a.png`, { headers: { cookie } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("content-security-policy"), null); // a served image carries none
});

test("the document's own directory is a root only for a standalone explanation file", async () => {
  const e = await env();
  const plans = join(e.home, ".claude", "plans");
  const outsideImg = put(join(tmp(), "victim", "evil.png"));
  put(join(e.home, "Pictures", "p.png"));
  put(join(plans, "img", "a.png"));
  put(join(plans, "p.md"), "# P\n"); // plan_name is set only for an existing plan file

  // a plan approval whose planFilePath is not in the plans dir has no plan_name: nothing is served, whatever the path says
  const foreign = await e.approve("/x.md", "foreign");
  assert.equal((await e.fileOf(foreign, outsideImg)).status, 404);
  const foreign2 = await e.approve(join(tmp(), "victim", "evil.md"), "foreign2");
  assert.equal((await e.fileOf(foreign2, "evil.png")).status, 404);
  assert.equal((await e.fileOf(foreign2, outsideImg)).status, 404);
  // one inside the plans dir resolves against the plans dir
  const own = await e.approve(join(plans, "p.md"), "own");
  assert.equal((await e.fileOf(own, "img/a.png")).status, 200);
  assert.equal((await e.fileOf(own, outsideImg)).status, 404);

  // a plan-block explanation (allowed anywhere under $HOME) resolves relative paths but does not make $HOME a root
  const block = await e.explained(join(e.home, "x.md#ukagai-explain"), "block");
  assert.equal((await e.fileOf(block, "Pictures/p.png")).status, 404);
  assert.equal((await e.fileOf(block, join(e.home, "Pictures", "p.png"))).status, 404);
  const blockInPlans = await e.explained(join(plans, "x.md#ukagai-explain"), "block2");
  assert.equal((await e.fileOf(blockInPlans, "img/a.png")).status, 200);
  assert.equal((await e.fileOf(blockInPlans, "../../Pictures/p.png")).status, 404);
});

test("look-alike roots are not roots: scratchpad2/, plans-evil/, ~/.claude/ outside plans, a directory in the scratchpad", async () => {
  const e = await env();
  const sibling = (name: string) => join(e.scratch, "..", name);
  put(join(sibling("scratchpad2"), "a.png"));
  put(join(e.home, ".claude", "plans-evil", "a.png"));
  put(join(e.home, ".claude", "x.png"));
  mkdirSync(join(e.scratch, "other", "dir.png"), { recursive: true });
  const top = join(e.scratch, "..", "..", "..");
  put(join(top, "notscratchpad", "a.png"));
  for (const p of [join(sibling("scratchpad2"), "a.png"), join(e.home, ".claude", "plans-evil", "a.png"), join(e.home, ".claude", "x.png"), join(e.scratch, "other", "dir.png"), join(top, "notscratchpad", "a.png")]) {
    assert.equal((await e.file(p)).status, 404, p);
  }
  const plan = await e.get(`plan=p.md&path=${encodeURIComponent(join(e.home, ".claude", "plans-evil", "a.png"))}`);
  assert.equal(plan.status, 404);
});

test("html: served with the CSP sandbox and nosniff; scripts stay; relative src / href / url() are rewritten, absolute / data: / # are not", async () => {
  const e = await env();
  const page = [
    '<img src="shots/a.png"> <img src=\'b.png\'> <a href="other.html#top">x</a> <link href="a.css">',
    '<div style="background:url(bg.png)"></div><style>.x{background:url("../up.png")}</style>',
    '<img src="data:image/png;base64,AAAA"><a href="https://example.com/x">e</a><a href="#frag">f</a><img src="/abs.png"><a href="mailto:a@b.c">m</a><img src="//cdn.example/x.png">',
    "<script>document.title = 'x'</script>",
  ].join("\n");
  put(join(e.scratch, "ukagai", "cmp.html"), page);
  put(join(e.scratch, "ukagai", "shots", "a.png"));
  const r = await e.file("cmp.html");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(r.headers.get("content-security-policy"), FRAME_CSP);
  assert.equal(FRAME_CSP, `sandbox allow-scripts; ${FRAME_POLICY}`);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  const body = await r.text();
  const dir = realpathSync(join(e.scratch, "ukagai"));
  const u = (rel: string, amp = "&amp;") => {
    const abs = join(dir, rel);
    return `/api/files?decision=${e.id}${amp}path=${encodeURIComponent(abs)}${amp}tag=${fileTag(`decision=${e.id}`, abs)}`;
  };
  assert.ok(body.includes(`<img src="${u("shots/a.png")}">`), body);
  assert.ok(body.includes(`<img src="${u("b.png")}">`));
  assert.ok(body.includes(`href="${u("other.html")}"`)); // the fragment is dropped: the file is what is asked for
  assert.ok(body.includes(`href="${u("a.css")}"`));
  assert.ok(body.includes(`url("${u("bg.png", "&")}")`));
  assert.ok(body.includes(`url("${u("../up.png", "&").replace(encodeURIComponent(join(dir, "../up.png")), encodeURIComponent(join(dir, "..", "up.png")))}")`));
  for (const keep of ['src="data:image/png;base64,AAAA"', 'href="https://example.com/x"', 'href="#frag"', 'src="/abs.png"', 'href="mailto:a@b.c"', 'src="//cdn.example/x.png"', "<script>document.title = 'x'</script>"]) { // the page's own script is kept as written: it does not match the hash, so the CSP blocks it
    assert.ok(body.includes(keep), keep);
  }
  // a rewritten URL resolves through the same route
  const q = u("shots/a.png").slice("/api/files?".length).replace(/&amp;/g, "&");
  assert.equal((await e.get(q, false)).status, 200); // no cookie, no bearer: the tag authorises this one file (a sandboxed frame sends no cookie)
  assert.equal((await e.get(q.replace(/tag=.*/, "tag=bad"), false)).status, 401);
  assert.equal((await e.get(q.replace("a.png", "b.png"), false)).status, 401); // the tag is bound to the path
  assert.equal((await e.get(q.replace(`decision=${e.id}`, "decision=other"), false)).status, 401); // and to the document
  const img = await e.get(q);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-security-policy"), null); // only pages carry the CSP
});

test("html: the frame helper sits first and is allowed by its hash alone; nothing from the page gets through", async () => {
  const e = await env();
  const hostile = '<script>document.body.dataset.pwned=1</script><img src=x onerror="document.body.dataset.pwned=1"><a href="javascript:alert(1)">j</a>';
  put(join(e.scratch, "ukagai", "doctype.html"), `<!DOCTYPE html><html><body>${hostile}</body></html>`);
  put(join(e.scratch, "ukagai", "bom.html"), `\uFEFF \n<!doctype html>\n<p>x</p>`);
  put(join(e.scratch, "ukagai", "bare.html"), `<p>no doctype</p>${hostile}`);
  const get = async (f: string) => {
    const r = await e.file(f);
    const csp = r.headers.get("content-security-policy") ?? "";
    const body = Buffer.from(await r.arrayBuffer()).toString("utf8"); // not r.text(): it drops a BOM
    return { body, csp };
  };
  const hash = createHash("sha256").update(FRAME_HELPER).digest("base64");
  const tag = `<script>${FRAME_HELPER}</script>`;
  assert.ok(FRAME_POLICY.includes(`script-src 'sha256-${hash}'`), FRAME_POLICY);
  const a = await get("doctype.html");
  assert.equal(a.csp, FRAME_CSP);
  assert.ok(a.body.startsWith(`<!DOCTYPE html>${tag}`), a.body.slice(0, 80)); // right after the doctype, exactly the hashed text
  assert.equal(a.body.split(FRAME_HELPER).length - 1, 1);
  assert.ok(!/nonce/i.test(a.csp + a.body.replace(FRAME_HELPER, "")), "no nonce anywhere");
  assert.ok(a.body.includes("<script>document.body.dataset.pwned=1</script>") && a.body.includes('onerror="document.body.dataset.pwned=1"') && a.body.includes('href="javascript:alert(1)"'));
  assert.match(a.body, /<\/script><html>/); // the helper ends before the page starts
  const scriptSrc = /script-src([^;]*)/.exec(a.csp)?.[1] ?? "";
  assert.equal(scriptSrc.trim(), `'sha256-${hash}'`, "the hash is the only source");
  const bom = await get("bom.html");
  assert.ok(bom.body.startsWith(`\uFEFF \n<!doctype html>${tag}`));
  const bare = await get("bare.html");
  assert.ok(bare.body.startsWith(tag), "no doctype: at byte 0");
  assert.ok(bare.body.endsWith(`<p>no doctype</p>${hostile}`));
  assert.match(a.csp, /^sandbox allow-scripts; default-src 'none'; /); // never allow-same-origin / allow-top-navigation / allow-forms
  assert.ok(!/allow-(same-origin|top-navigation|forms|popups|modals)/.test(a.csp));
  // the iframe csp attribute is the policy without the sandbox: the GUI gets exactly FRAME_POLICY from the server
  const gui = await (await fetch(e.url + "/")).text();
  assert.equal(/<html[^>]*\sdata-frame-csp="([^"]*)"/.exec(gui)?.[1], FRAME_POLICY);
  assert.ok(FRAME_CSP.endsWith(FRAME_POLICY) && !/sandbox/.test(FRAME_POLICY));
});

test("html: view=tab (Open in new tab) is served with the strict policy and no helper; its rewritten links stay in that view", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "tab.html"), '<!doctype html><p>x</p><img src="a.png"><a href="next.html">n</a>');
  put(join(e.scratch, "ukagai", "a.png"));
  const r = await e.get(`decision=${e.id}&path=${encodeURIComponent("tab.html")}&view=tab`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-security-policy"), "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; font-src 'self' data:; base-uri 'none'");
  assert.ok(!/allow-scripts|script-src/.test(r.headers.get("content-security-policy") ?? ""));
  const body = await r.text();
  assert.ok(!body.includes("<script"), "no helper");
  assert.equal(body.match(/&amp;view=tab/g)?.length, 2, body); // the image and the link carry the flag
  const framed = await (await e.file("tab.html")).text();
  assert.ok(!framed.includes("view=tab") && framed.includes("<script>"));
  // the flag is not part of the tag: the rewritten image URL (flag included) is served
  const img = /src="(\/api\/files\?[^"]+)"/.exec(body)![1]!.slice("/api/files?".length).replace(/&amp;/g, "&");
  assert.equal((await e.get(img, false)).status, 200);
});

test("html: shadow roots and <link> are neutralised (any case) as well as http-equiv", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "dsd.html"), '<!doctype html><div><template shadowrootmode="closed"><a href="http://x.test/">a</a></template></div><template ShadowRootMode=open ShadowRootDelegatesFocus>b</template><LINK rel=prerender href="http://x.test/p"><link\nrel="preconnect" href="http://x.test"><p>linkage and shadow text</p>');
  const body = await (await e.file("dsd.html")).text();
  const page = body.slice(body.indexOf("</script>"));
  assert.ok(!/shadowroot/i.test(page.replace(/data-ukagai-shadowroot/gi, "")), page);
  assert.equal(page.match(/data-ukagai-shadowroot/gi)?.length, 3);
  assert.ok(!/<link\b/i.test(page), page);
  assert.equal(page.match(/<ukagai-link/gi)?.length, 2);
  assert.ok(page.includes("linkage and shadow text")); // text that merely spells these words is rewritten too (safe side: the rules are global string replacements, not a parse)
});

test("html: every http-equiv is renamed (any case, several metas): no meta refresh survives", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "meta.html"), '<!doctype html><meta http-equiv="refresh" content="0;url=http://x.test/"><META HTTP-EQUIV=Refresh content="1;url=//y.test/"><meta Http-Equiv="Content-Security-Policy" content="x"><p>p</p>');
  const r = await e.file("meta.html");
  const body = await r.text();
  assert.ok(!/http-equiv/i.test(body.replace(/data-ukagai-http-equiv/gi, "")), body);
  assert.equal(body.match(/data-ukagai-http-equiv/gi)?.length, 3);
  assert.ok(!/<meta[^>]*\shttp-equiv/i.test(body));
});

test("html: 2 MB cap, .htm too, roots still enforced, a plan's page works through plan=", async () => {
  const e = await env();
  put(join(e.scratch, "ukagai", "ok.htm"), "<p>hi</p>");
  put(join(e.scratch, "ukagai", "big.html"), "x".repeat(2 * 1024 * 1024 + 1));
  put(join(e.scratch, "ukagai", "edge.html"), "x".repeat(2 * 1024 * 1024));
  const outside = put(join(tmp(), "evil.html"), "<p>no</p>");
  put(join(e.home, "home.html"), "<p>no</p>");
  put(join(e.home, ".claude", "plans", "page.html"), '<img src="img/d.gif">');
  assert.equal((await e.file("ok.htm")).status, 200);
  assert.equal((await e.file("edge.html")).status, 200);
  for (const p of ["big.html", outside, join(e.home, "home.html"), "../../../../../../etc/hosts.html"]) assert.equal((await e.file(p)).status, 404, p);
  const plan = await e.get(`plan=p.md&path=${encodeURIComponent("page.html")}`);
  assert.equal(plan.status, 200);
  assert.match(await plan.text(), /src="\/api\/files\?plan=p\.md&amp;path=/);
});

test("a plan document's relative path also resolves against the session's <scratchpad>/ukagai, after the plans dir; roots unchanged", async () => {
  const e = await env();
  const plans = join(e.home, ".claude", "plans");
  put(join(plans, "p.md"), "# P\n");
  put(join(e.scratch, "ukagai", "mock.html"), '<img src="shot.png">');
  put(join(e.scratch, "ukagai", "shot.png"));
  put(join(e.scratch, "secret.png")); // inside the scratchpad but above ukagai/: reachable by ../ from ukagai/, as the absolute path already is
  const outside = put(join(tmp(), "out.png"));

  const block = await e.explained(join(plans, "x.md#ukagai-explain"), "pb");
  const page = await e.fileOf(block, "mock.html");
  assert.equal(page.status, 200);
  assert.ok(page.headers.get("content-security-policy")?.startsWith("sandbox"));
  const html = await page.text();
  const m = html.match(/src="(\/api\/files\?[^"]+)"/);
  assert.ok(m, html);
  assert.equal((await e.get(m[1]!.slice("/api/files?".length).replace(/&amp;/g, "&"), false)).status, 200); // the rewritten shot.png, authorised by its tag

  const own = await e.approve(join(plans, "p.md"), "ap");
  assert.equal((await e.fileOf(own, "mock.html")).status, 200);
  assert.equal((await e.fileOf(own, "shot.png")).status, 200);

  put(join(plans, "mock.html"), "<p>plans first</p>");
  assert.ok((await (await e.fileOf(own, "mock.html")).text()).endsWith("</script><p>plans first</p>")); // the page, after the injected helper

  assert.equal((await e.fileOf(block, "../../../../../../out.png")).status, 404);
  assert.equal((await e.fileOf(block, outside)).status, 404);
  assert.equal((await e.fileOf(block, "../secret.png")).status, 200); // above ukagai/ but inside the scratchpad: the same reach as its absolute path
  assert.equal((await e.fileOf(block, join(e.scratch, "secret.png"))).status, 200);
  assert.equal((await e.fileOf(block, "../../../../../../etc/hosts.png")).status, 404); // leaves the scratchpad: no root

  // no scratchpad_dir on the decision: nothing to fall back to
  const bare = await fetch(`${e.url}/api/decisions`, {
    method: "POST",
    headers: { authorization: `Bearer ${e.h.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      tool_use_id: "tu-bare",
      kind: "approve_plan",
      session: { session_id: "sess-bare", cwd: "/nonexistent-ukagai-cwd", transcript_path: join(e.home, ".claude", "projects", "p", "sess-bare.jsonl") },
      request: { plan: "# P\n", planFilePath: join(plans, "p.md") },
    }),
  });
  assert.equal(bare.status, 201);
  const bareId = ((await bare.json()) as { id: string }).id;
  assert.equal((await e.fileOf(bareId, "shot.png")).status, 404);

  // the plan= drawer has no session: unchanged
  assert.equal((await e.get(`plan=p.md&path=${encodeURIComponent("shot.png")}`)).status, 404);
  // a standalone explanation file gets no fallback: its session has a scratchpad_dir, but shot.png exists only under <scratch>/ukagai, not next to this file
  put(join(e.dataDir, "explain", "sa", "own.png"));
  const standalone = await e.explained(join(e.dataDir, "explain", "sa", "ex.md"), "sa");
  assert.equal((await e.fileOf(standalone, "own.png")).status, 200); // its own dir is the root
  assert.equal((await e.fileOf(standalone, "shot.png")).status, 404);
});

test("a Markdown file is served raw as text/markdown from the same roots; outside the roots and over 1 MB are 404", async () => {
  const e = await env();
  const md = "# Report\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
  put(join(e.scratch, "bl", "reports", "bench.md"), md);
  put(join(e.scratch, "ukagai", "rel.md"), "# Rel\n");
  const outside = put(join(tmp(), "secret.md"), "# no\n");
  put(join(e.scratch, "ukagai", "big.md"), Buffer.alloc(1024 * 1024 + 1, "a"));
  put(join(e.scratch, "ukagai", "edge.md"), Buffer.alloc(1024 * 1024, "a"));

  const r = await e.file(join(e.scratch, "bl", "reports", "bench.md"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("cache-control"), "private, no-cache");
  assert.equal(r.headers.get("content-security-policy"), ERROR_CSP);
  assert.equal(await r.text(), md); // raw: no HTML rewrite, no frame helper
  assert.equal((await e.file("rel.md")).status, 200); // relative to the document dir, like an image
  assert.equal((await e.file("edge.md")).status, 200);
  assert.equal((await e.file("big.md")).status, 404);
  assert.equal((await e.file(outside)).status, 404);
  assert.equal((await e.file(join(e.home, "x.md"))).status, 404);
  assert.equal((await e.file(join(e.scratch, "bl", "reports", "bench.md"), false)).status, 401);
});

// ---- Read access (Settings `files`): folders the user added, the session's repository, `~/`, and `outside` ----

/** A server like env(), a cookie of its GUI, `files` set through PUT /api/settings, and a question decision whose session runs in `cwd` */
async function readEnv(files: { dirs: string[]; repo?: boolean }, cwd = "/nonexistent-ukagai-cwd") {
  const e = await env();
  const cookie = ((await fetch(e.url + "/")).headers.get("set-cookie") ?? "").split(";")[0]!;
  const settings = (await (await fetch(e.url + "/api/settings", { headers: { cookie } })).json()) as Record<string, unknown>;
  const p = await fetch(e.url + "/api/settings", { method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ ...settings, files }) });
  assert.equal(p.status, 200, await p.clone().text());
  const r = await fetch(e.url + "/api/decisions", {
    method: "POST",
    headers: { authorization: `Bearer ${e.h.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      tool_use_id: "tu-read",
      kind: "answer_question",
      session: { session_id: "sess-read", cwd, transcript_path: join(e.home, ".claude", "projects", "p", "sess-read.jsonl"), scratchpad_dir: e.scratch },
      request: { questions: [{ question: "R?", header: "R", options: [{ label: "A" }, { label: "B" }], multiSelect: false }] },
      explanation: { path: join(e.scratch, "ukagai", "ex.md"), markdown: "---\nukagai: 1\n---\n## Why this decision is needed now\nx\n", has: { mermaid: false, table: false, diff: false }, match: "question", attached_via: "first_call" },
    }),
  });
  assert.equal(r.status, 201, await r.clone().text());
  const id = ((await r.json()) as { id: string }).id;
  const read = (path: string, how: "bearer" | "cookie" = "bearer") => fetch(`${e.url}/api/files?decision=${id}&path=${encodeURIComponent(path)}`, { headers: how === "bearer" ? { authorization: `Bearer ${e.h.token}` } : { cookie } });
  return { ...e, id, cookie, read };
}

test("read access: an added folder serves .md / .png / .html (and the page's own relative files); ~/ is expanded; an added ~/.claude/rules is read", async () => {
  const added = tmp();
  put(join(added, "notes", "x.md"), "# X\n");
  put(join(added, "shot.png"));
  put(join(added, "page.html"), '<img src="img/p.png">');
  put(join(added, "img", "p.png"));
  const e = await readEnv({ dirs: [added] });
  assert.equal((await e.read(join(added, "notes", "x.md"))).status, 200);
  assert.equal((await e.read(join(added, "shot.png"))).status, 200);
  put(join(added, "notes", "カ\u3099イド.md"), "# NFD\n"); // NFD name (U+3099 combining dakuten), read with the same NFD path as written
  assert.equal((await e.read(join(added, "notes", "カ\u3099イド.md"))).status, 200);
  const page = await e.read(join(added, "page.html"));
  assert.equal(page.status, 200);
  const src = /<img src="([^"]+)"/.exec(await page.text())![1]!.replace(/&amp;/g, "&");
  assert.equal((await fetch(e.url + src)).status, 200); // the tag alone, the same scope (whoOf gives the same decision)

  // an added ~/.claude/rules (~/.claude is the one refused home folder a folder the user added may be in), then ~/ once home itself is added
  put(join(e.home, "x.md"), "# home\n");
  put(join(e.home, ".claude", "rules", "r.md"), "# rule\n");
  put(join(e.home, ".claude", "other.md"), "# other\n");
  put(join(e.home, ".ssh", "k.md"), "# no\n");
  const setDirs = async (dirs: string[]) => {
    const settings = (await (await fetch(e.url + "/api/settings", { headers: { cookie: e.cookie } })).json()) as Record<string, unknown>;
    const p = await fetch(e.url + "/api/settings", { method: "PUT", headers: { cookie: e.cookie, "content-type": "application/json" }, body: JSON.stringify({ ...settings, files: { dirs } }) });
    assert.equal(p.status, 200, await p.clone().text());
  };
  await setDirs([added, "~/.claude/rules"]);
  assert.equal((await e.read("~/.claude/rules/r.md")).status, 200);
  assert.equal((await e.read(join(e.home, ".claude", "rules", "r.md"))).status, 200);
  assert.equal((await e.read("~/.claude/other.md")).status, 404);
  assert.equal((await e.read("~/x.md")).status, 404);
  await setDirs([added, "~/.claude/rules", "~"]);
  assert.equal((await e.read("~/x.md")).status, 200);
  assert.equal((await e.read("~/.claude/other.md")).status, 200); // home added: ~/.claude is let through like any added folder
  assert.equal((await e.read("~/.ssh/k.md")).status, 404); // every other refused folder stays refused
});

test("read access: what an added folder never serves: .ssh / .git inside it, a symlink out of it, an .md over 1 MB, a refused name", async () => {
  const added = tmp();
  const elsewhere = put(join(tmp(), "out.md"), "# out\n");
  put(join(added, ".ssh", "x.md"), "# no\n");
  put(join(added, "sub", ".git", "x.md"), "# no\n");
  put(join(added, "big.md"), Buffer.alloc(1024 * 1024 + 1, "a"));
  put(join(added, "secrets.png"));
  symlinkSync(elsewhere, join(added, "link.md"));
  const e = await readEnv({ dirs: [added] });
  for (const p of [join(added, ".ssh", "x.md"), join(added, "sub", ".git", "x.md"), join(added, "link.md"), join(added, "big.md"), join(added, "secrets.png")]) {
    const r = await e.read(p);
    assert.equal(r.status, 404, p);
    assert.deepEqual(await r.json(), { error: "not found" }, p);
  }
});

test("relative paths try the session's cwd and then its repository root; refused names stay refused", async () => {
  const repo = tmp();
  mkdirSync(join(repo, ".git"));
  const cwd = join(repo, "pkg");
  put(join(cwd, "docs", "x.md"), "# cwd\n");
  put(join(repo, "top.md"), "# root\n");
  put(join(repo, "shot.png"));
  put(join(repo, ".hidden", "h.md"), "# no\n");
  const on = await readEnv({ dirs: [] }, cwd);
  assert.equal(await (await on.read("docs/x.md")).text(), "# cwd\n");
  assert.equal(await (await on.read("top.md")).text(), "# root\n");
  assert.equal((await on.read(join(repo, "shot.png"))).status, 200);
  assert.equal((await on.read(".hidden/h.md")).status, 404); // a dot-folder the repository rules refuse
  assert.equal((await on.read(".git/HEAD.md")).status, 404);
  // the plan drawer (plan=) has no session: no cwd, no repository
  assert.equal((await on.get(`plan=p.md&path=${encodeURIComponent("top.md")}`)).status, 404);

  // an old GUI that still sends `repo: false`: the key is ignored, and the repository is read all the same
  const old = await readEnv({ repo: false, dirs: [] }, cwd);
  assert.equal(await (await old.read("docs/x.md")).text(), "# cwd\n");
  assert.equal((await old.read("top.md")).status, 200);
});

test("read access: an added folder is still served through plan=; its relative path is not resolved against a session", async () => {
  const added = tmp();
  put(join(added, "a.md"), "# a\n");
  const e = await readEnv({ dirs: [added] });
  assert.equal((await e.get(`plan=p.md&path=${encodeURIComponent(join(added, "a.md"))}`)).status, 200);
});

test("outside: only a cookie request for an existing, servable file outside every root gets the folder", async () => {
  const out = tmp();
  const file = put(join(out, "sub", "r.md"), "# r\n");
  put(join(out, "note.txt"), "x");
  const e = await readEnv({ dirs: [] });
  put(join(e.home, ".ssh", "k.md"), "# no\n");
  put(join(e.home, ".claude", "x.md"), "# no\n");

  const r = await e.read(file, "cookie");
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: "not found", outside: realpathSync(join(out, "sub")) });
  assert.equal(r.headers.get("content-security-policy"), ERROR_CSP);
  // ~/.claude can be added, so it is offered like any other folder
  assert.deepEqual(await (await e.read(join(e.home, ".claude", "x.md"), "cookie")).json(), { error: "not found", outside: realpathSync(join(e.home, ".claude")) });
  // bearer, a missing file, a type that is never served, a folder, a refused place: the plain 404
  for (const [p, how] of [[file, "bearer"], [join(out, "gone.md"), "cookie"], [join(out, "note.txt"), "cookie"], [join(e.home, ".ssh", "k.md"), "cookie"], [join(out, "sub"), "cookie"]] as const) {
    const x = await e.read(p, how);
    assert.equal(x.status, 404, p);
    assert.deepEqual(await x.json(), { error: "not found" }, `${p} ${how}`);
  }
  // a tagged request (a page's sub-resource) never learns it, cookie or not
  const tagged = await fetch(`${e.url}/api/files?decision=${e.id}&path=${encodeURIComponent(file)}&tag=${fileTag(`decision=${e.id}`, file)}`, { headers: { cookie: e.cookie } });
  assert.equal(tagged.status, 404);
  assert.deepEqual(await tagged.json(), { error: "not found" });
  // a file directly above home: its folder could not be added, so it is not offered
  const aboveHome = join(e.home, "..", `ukagai-above-${process.pid}.md`);
  writeFileSync(aboveHome, "# above\n");
  try {
    assert.deepEqual(await (await e.read(aboveHome, "cookie")).json(), { error: "not found" });
  } finally {
    rmSync(aboveHome, { force: true });
  }
  // over the size limit: not servable, so no folder either
  const big = put(join(out, "big.md"), Buffer.alloc(1024 * 1024 + 1, "a"));
  assert.deepEqual(await (await e.read(big, "cookie")).json(), { error: "not found" });
});
