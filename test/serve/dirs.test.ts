// GET /api/dirs: the folder picker of Settings → Read access (docs/spec/api.md)
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start, type ServeHandle } from "../../src/serve/index.js";

const roots: string[] = [];
const handles: ServeHandle[] = [];
after(async () => {
  for (const h of handles) await h.close();
  for (const d of roots) rmSync(d, { recursive: true, force: true });
});
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "ukagai-dirs-"));
  roots.push(d);
  return d;
};

type Listing = { path: string; parent: string | null; entries: { name: string; refused: boolean; hidden: boolean }[]; truncated: boolean };

async function env() {
  const home = tmp();
  const dataDir = tmp();
  const h = await start({ port: 0, dataDir, home });
  handles.push(h);
  const url = `http://127.0.0.1:${h.port}`;
  const cookie = ((await fetch(url + "/")).headers.get("set-cookie") ?? "").split(";")[0]!;
  const dirs = (path?: string, headers: Record<string, string> = { cookie }) => fetch(`${url}/api/dirs${path === undefined ? "" : `?path=${encodeURIComponent(path)}`}`, { headers });
  return { home, dataDir, h, url, cookie, dirs };
}

test("GET /api/dirs: 401 without auth, 403 for a Bearer (also with the cookie)", async () => {
  const e = await env();
  const none = await e.dirs(undefined, {});
  assert.equal(none.status, 401);
  assert.deepEqual(await none.json(), { error: "unauthorized" });
  assert.equal((await e.dirs(undefined, { authorization: `Bearer ${e.h.token}` })).status, 403);
  assert.equal((await e.dirs(undefined, { authorization: `Bearer ${e.h.token}`, cookie: e.cookie })).status, 403);
  assert.equal((await e.dirs(undefined, { cookie: "ukagai_session=forged" })).status, 401);
});

test("GET /api/dirs: home by default (parent null); folders only, sorted, no files or symlinks; refused and hidden flags; headers", async () => {
  const e = await env();
  for (const d of ["b", "C", ".hidden", ".ssh", ".git", ".claude", ".aws", ".config", "a"]) mkdirSync(join(e.home, d));
  writeFileSync(join(e.home, "file.txt"), "x");
  symlinkSync(join(e.home, "a"), join(e.home, "link"));
  const r = await e.dirs();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-cache");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  const body = (await r.json()) as Listing;
  assert.equal(body.path, realpathSync(e.home));
  assert.equal(body.parent, null);
  assert.equal(body.truncated, false);
  assert.deepEqual(body.entries, [
    { name: ".aws", refused: true, hidden: true },
    { name: ".claude", refused: false, hidden: true }, // ~/.claude may be added (its rules, skills)
    { name: ".config", refused: true, hidden: true },
    { name: ".git", refused: true, hidden: true },
    { name: ".hidden", refused: false, hidden: true },
    { name: ".ssh", refused: true, hidden: true },
    { name: "C", refused: false, hidden: false }, // code-unit order: upper case first
    { name: "a", refused: false, hidden: false },
    { name: "b", refused: false, hidden: false },
  ]);
  // ~/ and an absolute path under home; parent goes one up
  mkdirSync(join(e.home, "a", "deep"));
  const sub = (await (await e.dirs("~/a")).json()) as Listing;
  assert.equal(sub.path, realpathSync(join(e.home, "a")));
  assert.equal(sub.parent, realpathSync(e.home));
  assert.deepEqual(sub.entries, [{ name: "deep", refused: false, hidden: false }]);
  assert.equal(((await (await e.dirs(join(e.home, "a"))).json()) as Listing).path, sub.path);
});

test("GET /api/dirs: 404 above or outside home, for a missing path, a file, a refused folder, a symlink out of home", async () => {
  const e = await env();
  mkdirSync(join(e.home, ".ssh"));
  mkdirSync(join(e.home, "p", ".git"), { recursive: true });
  writeFileSync(join(e.home, "file.txt"), "x");
  const outside = tmp();
  symlinkSync(outside, join(e.home, "out"));
  for (const p of ["/", join(e.home, ".."), outside, join(e.home, "nope"), "~/file.txt", "~/.ssh", "~/p/.git", "~/out", "relative", "~other"]) {
    const r = await e.dirs(p);
    assert.equal(r.status, 404, p);
    assert.deepEqual(await r.json(), { error: "not found" });
  }
});

test("GET /api/dirs: at most 500 entries, then truncated", async () => {
  const e = await env();
  for (let i = 0; i < 501; i++) mkdirSync(join(e.home, `d${String(i).padStart(3, "0")}`));
  const body = (await (await e.dirs()).json()) as Listing;
  assert.equal(body.entries.length, 500);
  assert.equal(body.truncated, true);
  assert.equal(body.entries[0]!.name, "d000");
  assert.equal(body.entries[499]!.name, "d499");
});
