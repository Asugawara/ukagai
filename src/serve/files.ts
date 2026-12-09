import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PLAN_BLOCK_SUFFIX, plansDir, realFileUnder } from "../contract.js";
import { FRAME_HELPER } from "./frame-helper.js";
import { USER_DIR_ALLOWED, areaOf, hasRefusedSegment, isAboveHome, isDenied, projectRoot, refusedArea, type Area } from "./source.js";

/** Largest document image that is served */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Largest HTML page that is served (it is read into memory to rewrite its relative URLs) */
export const MAX_HTML_BYTES = 2 * 1024 * 1024;
/** Largest Markdown file that is served (shown raw in a folded box under a footnote) */
export const MAX_MD_BYTES = 1024 * 1024;

export const FILE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

export const isMarkdownFile = (f: string): boolean => extname(f).toLowerCase() === ".md";

export const isHtmlFile = (f: string): boolean => FILE_TYPES[extname(f).toLowerCase()]?.startsWith("text/html") ?? false;

/**
 * The policy of the embedded view. The GUI puts exactly this string in the iframe's `csp` attribute (CSP Embedded Enforcement, Chromium): every document the frame loads,
 * also after the page navigated it, must opt in to a policy at least this strict or is refused, so nothing but ukagai's own frame helper (by hash: the page's <script>,
 * on*= attributes and javascript: URLs stay blocked) can run in it. No network (only same-origin / data: images and fonts, inline styles).
 */
export const FRAME_POLICY = `default-src 'none'; script-src 'sha256-${createHash("sha256").update(FRAME_HELPER).digest("base64")}'; img-src 'self' data:; style-src 'unsafe-inline'; font-src 'self' data:; base-uri 'none'`;
/** Sent with the page in the embedded view: a sandbox with allow-scripts (opaque origin, no popups, no forms, no top navigation) plus FRAME_POLICY (which also opts in to the frame's required CSP) */
export const FRAME_CSP = `sandbox allow-scripts; ${FRAME_POLICY}`;
/** Sent with the page opened on its own ("Open in new tab"): a top-level tab has no embedder to enforce anything, so it never runs a script */
export const TAB_CSP = "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; font-src 'self' data:; base-uri 'none'";

// A Claude Code scratchpad below an OS temp dir: <tmp>/claude-<uid>/<project>/<session>/scratchpad/
const SCRATCHPAD = /^claude-[^/]+\/(?:[^/]+\/)*scratchpad\//;

const usable = (f: string): boolean => {
  try {
    const st = statSync(f);
    return st.isFile() && st.size <= (isHtmlFile(f) ? MAX_HTML_BYTES : isMarkdownFile(f) ? MAX_MD_BYTES : MAX_FILE_BYTES);
  } catch {
    return false;
  }
};

const real = (p: string): string | null => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};

/** The directory a document's relative image paths resolve against: an explanation file (without the plan block suffix) or a plan file */
export function documentDir(docPath: string): string {
  return dirname(docPath.endsWith(PLAN_BLOCK_SUFFIX) ? docPath.slice(0, -PLAN_BLOCK_SUFFIX.length) : docPath);
}

/**
 * Where a document's images may come from. `baseDir` only resolves relative paths. `root` is an extra allowed root and is set only when the document
 * is a validated standalone explanation file (its directory is under <data-dir>/explain, a scratchpad or ~/.ukagai/explain); a plan-block explanation
 * (anywhere under $HOME) or a plan file never makes its own directory a root, so the result must lie under a fixed root.
 */
export type DocumentScope = {
  baseDir: string;
  root?: string;
  /** Tried in order when a relative path is not found against `baseDir`: for a plan document, the decision session's `<scratchpad_dir>/ukagai`. No root or scratchpad check is relaxed */
  fallbackDirs?: string[];
  /** Folders the user added on the Settings page (`files.dirs`): extra roots, each checked again here (not above home, not refused) */
  dirs?: string[];
  /**
   * The decision session's working directory, given whenever the decision's session has one: relative paths also try it (after `fallbackDirs`) and then its repository root,
   * and that root becomes an extra root under the rules of GET /api/source. Absent for `plan=` (no session)
   */
  cwd?: string;
};

/** `~` and `~/...` with the home directory put in (any other path as it is) */
export function expandHome(p: string, home: string): string {
  return p === "~" ? home : p.startsWith("~/") ? join(home, p.slice(2)) : p;
}

/** Why a folder cannot be a read root, or null: `/` or above home (home itself is fine), inside a refused area (less `~/.claude`), or a `.git` / `.ssh` / `.aws` / `.gnupg` segment */
export function userDirProblem(real: string, area: Area): "too_wide" | "refused" | null {
  if (isAboveHome(real, area)) return "too_wide";
  if (refusedArea(real, area) || hasRefusedSegment(real)) return "refused";
  return null;
}

/** The area a folder the user added is checked against: `~/.claude` is let through, every other refused folder and the data dir are not */
export const userArea = (home: string, dataDir: string | undefined): Area | null => areaOf({ home, dataDir }, USER_DIR_ALLOWED);

function inScratchpad(file: string): boolean {
  for (const t of new Set(["/private/tmp", "/tmp", tmpdir()])) {
    const root = real(t);
    if (root && file.startsWith(root + sep) && SCRATCHPAD.test(file.slice(root.length + 1))) return true;
  }
  return false;
}

/**
 * The real path of the image `written` (as in the Markdown) for a document, or null when it must not be served:
 * not a regular file, wrong extension, too big, or outside the document's own root / plans dir / a Claude Code scratchpad / the data dir.
 * Missing and forbidden are not told apart.
 */
export function resolveDocumentFile(written: string, scope: DocumentScope, home: string, dataDir: string | undefined): string | null {
  const plan = planOf(written, scope, home, dataDir);
  if (!plan) return null;
  const { candidates, roots, extra } = plan;
  for (const candidate of candidates) {
    for (const r of roots) {
      const root = real(r);
      const file = root && realFileUnder(root, candidate);
      if (file && servable(file)) return file;
    }
    const file = real(candidate);
    if (file && inScratchpad(file) && servable(file)) return file;
    for (const x of extra) {
      const f = x.read(candidate);
      if (f) return f;
    }
  }
  return null;
}

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

const servable = (file: string): boolean => !!FILE_TYPES[extname(file).toLowerCase()] && usable(file);

/** A root beyond the fixed ones (a folder the user added, the session's repository): its real directory and its own reading rule */
type ExtraRoot = { dir: string; read: (candidate: string) => string | null };

/**
 * What resolveDocumentFile tries, in order: the candidate paths (absolute as written with `~/` expanded; relative against the document's folder, `fallbackDirs`, then the
 * session's cwd and repository root), the fixed roots (the document's own root, plans dir, data dir; the scratchpad is checked per file), then the extra roots
 * (the folders the user added, then the repository root). Null when the written path cannot name a servable file at all
 */
function planOf(written: string, scope: DocumentScope, home: string, dataDir: string | undefined): { candidates: string[]; roots: string[]; extra: ExtraRoot[] } | null {
  if (!written || written.includes("\0") || !FILE_TYPES[extname(written).toLowerCase()]) return null;
  const path = expandHome(written, home);
  const extra: ExtraRoot[] = [];
  const loose = (scope.dirs?.length ?? 0) > 0 ? userArea(home, dataDir) : null;
  for (const d of scope.dirs ?? []) {
    const dir = loose && isAbsolute(d) ? real(d) : null;
    if (!dir || !loose || userDirProblem(dir, loose) || !isDir(dir)) continue;
    extra.push({
      dir,
      read: (candidate) => {
        const file = realFileUnder(dir, candidate);
        return file && !refusedArea(file, loose) && !isDenied(file, false) && servable(file) ? file : null;
      },
    });
  }
  const strict = scope.cwd ? areaOf({ home, dataDir }) : null;
  const project = strict && scope.cwd ? projectRoot(scope.cwd, strict) : null;
  if (strict && project) {
    const root = project.root;
    extra.push({
      dir: root,
      read: (candidate) => {
        const file = realFileUnder(root, candidate);
        return file && !refusedArea(file, strict) && !isDenied(relative(root, file), true) && servable(file) ? file : null;
      },
    });
  }
  const bases = [scope.baseDir, ...(scope.fallbackDirs ?? []), ...(project ? [project.cwd, project.root] : [])];
  const candidates = isAbsolute(path) ? [path] : [...new Set(bases.map((b) => resolve(b, path)))];
  const roots = [...(scope.root ? [scope.root] : []), plansDir(home), ...(dataDir ? [dataDir] : [])];
  return { candidates, roots, extra };
}

/**
 * For a path GET /api/files could not serve: the real folder of an existing, servable file it names that lies under no root the document may read from and in no refused place
 * (refused area less `~/.claude`, the name rules, the data dir), and whose folder PUT /api/settings would accept, so the GUI can offer to add that folder.
 * Null otherwise (missing, wrong type or size, refused, already under a root, or a folder that is `/` or above home)
 */
export function outsideFolder(written: string, scope: DocumentScope, home: string, dataDir: string | undefined): string | null {
  const plan = planOf(written, scope, home, dataDir);
  const loose = plan && userArea(home, dataDir);
  if (!plan || !loose) return null;
  const roots = [...plan.roots.map(real).filter((r): r is string => r !== null), ...plan.extra.map((x) => x.dir)];
  for (const candidate of plan.candidates) {
    const file = real(candidate);
    if (!file || !servable(file) || refusedArea(file, loose) || isDenied(file, false)) continue;
    if (inScratchpad(file) || roots.some((r) => file.startsWith(r.endsWith(sep) ? r : r + sep))) continue;
    if (userDirProblem(dirname(file), loose)) continue; // `/` or above home: a folder PUT /api/settings would refuse is never offered
    return dirname(file);
  }
  return null;
}

// A sandboxed frame has an opaque origin, so the SameSite=Strict session cookie is not sent for the page's own images. Each rewritten URL therefore carries
// a tag (HMAC of "<who>|<path>" with a per-process secret) that authorises exactly that one file of that one document, in place of the cookie
const TAG_SECRET = randomBytes(32);
export const fileTag = (who: string, path: string): string => createHmac("sha256", TAG_SECRET).update(`${who}|${path}`).digest("base64url").slice(0, 32);
export function validFileTag(who: string, path: string, tag: string | undefined): boolean {
  if (!tag) return false;
  const a = Buffer.from(fileTag(who, path));
  const b = Buffer.from(tag);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A relative reference is neither absolute (/x, //x), a fragment (#x), nor has a scheme (data:, http:, mailto:, ...)
const isRelative = (u: string): boolean => u !== "" && !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(u);

/**
 * The page's relative local references (`src=`, `href=`, `url(...)`) pointed at /api/files, so they keep working although the page itself is served from there.
 * `who` is the `decision=<id>` / `plan=<name>` query part (already encoded); `dir` the real directory of the page; `tab` the new-tab view (its links stay in that view). Scripts are left alone: the CSP stops them (only the injected frame helper runs).
 * Defence in depth, as the CSP and the frame's `csp` attribute are the real boundary: `http-equiv` (meta refresh / meta CSP), declarative shadow roots (the frame helper cannot see into a closed one)
 * and every `<link>` (`rel=prerender` / `preconnect` reach the network although `default-src 'none'`) are renamed to something inert. Following a link still sends that one request, as without ukagai.
 */
export function rewriteHtml(html: string, dir: string, who: string, tab = false): string {
  const target = (rel: string, amp: string): string => {
    let written = rel.replace(/&amp;/g, "&");
    const cut = written.search(/[?#]/);
    if (cut >= 0) written = written.slice(0, cut);
    try { written = decodeURIComponent(written); } catch { /* keep as written */ }
    const abs = resolve(dir, written);
    return `/api/files?${who}${amp}path=${encodeURIComponent(abs)}${amp}tag=${fileTag(who, abs)}${tab ? `${amp}view=tab` : ""}`; // view=tab keeps a followed link in the script-free new-tab view; it is not part of the tag
  };
  return html
    .replace(/http-equiv/gi, "data-ukagai-http-equiv") // no meta refresh (it would navigate the frame away), no meta CSP games
    .replace(/shadowroot/gi, "data-ukagai-shadowroot") // no declarative shadow DOM (shadowrootmode, shadowrootdelegatesfocus, ...)
    .replace(/<link\b/gi, "<ukagai-link") // no <link rel=prerender|preconnect|...: they ignore the CSP
    .replace(/(\s(?:src|href))=("([^"]*)"|'([^']*)')/gi, (m, name: string, q: string, d?: string, sg?: string) => {
      const u = (d ?? sg ?? "").trim();
      return isRelative(u) ? `${name}="${target(u, "&amp;")}"` : m;
    })
    .replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi, (m, _q: string, u: string) => (isRelative(u.trim()) ? `url("${target(u.trim(), "&")}")` : m));
}
