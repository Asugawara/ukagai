import { readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { READ_DIRS_MAX } from "../contract.js";
import { expandHome, userArea, userDirProblem } from "./files.js";
import { REFUSED_DIRS, refusedArea, under } from "./source.js";
/** Most entries GET /api/dirs lists */
export const DIR_ENTRIES_MAX = 500;
const realOf = (p) => {
    try {
        return realpathSync.native(p);
    }
    catch {
        return null;
    }
};
const isDir = (p) => {
    try {
        return statSync(p).isDirectory();
    }
    catch {
        return false;
    }
};
/**
 * `files.dirs` as sent, checked and normalised: `~/` expanded, absolute, real path of an existing folder, not `/` or above home, not refused; duplicates (by real path)
 * merged, at most READ_DIRS_MAX. The first folder that fails names the reason (a path that is not absolute counts as `missing`).
 * An entry already in `saved` as written is kept unchecked: a saved folder that has gone since must not stop the user from removing another one (GET /api/files checks every folder when it reads)
 */
export function normalizeReadDirs(sent, home, dataDir, saved = []) {
    const area = userArea(home, dataDir);
    const out = [];
    for (const path of sent) {
        if (saved.includes(path)) {
            if (out.includes(path))
                continue;
            if (out.length >= READ_DIRS_MAX)
                return { ok: false, path, reason: "too_many" };
            out.push(path);
            continue;
        }
        const p = expandHome(path, home);
        const real = isAbsolute(p) && !p.includes("\0") ? realOf(p) : null;
        if (!real)
            return { ok: false, path, reason: "missing" };
        if (!isDir(real))
            return { ok: false, path, reason: "not_a_folder" };
        const problem = area ? userDirProblem(real, area) : "refused";
        if (problem)
            return { ok: false, path, reason: problem };
        if (out.includes(real))
            continue;
        if (out.length >= READ_DIRS_MAX)
            return { ok: false, path, reason: "too_many" };
        out.push(real);
    }
    return { ok: true, dirs: out };
}
/**
 * The sub-folders of `path` (`~/...` or absolute; the home directory when absent) for the folder picker, or null (the route answers 404): not the home directory or under it,
 * missing, not a folder, unreadable, or refused. Only real directories are listed (no files, symlinks are not followed), sorted by name (code units), at most DIR_ENTRIES_MAX
 */
export function listDirs(path, home, dataDir) {
    const area = userArea(home, dataDir);
    if (!area)
        return null;
    const p = path === undefined || path === "" ? area.home : expandHome(path, home);
    const real = isAbsolute(p) && !p.includes("\0") ? realOf(p) : null;
    if (!real || (real !== area.home && !under(real, area.home)) || !isDir(real) || userDirProblem(real, area))
        return null;
    let names;
    try {
        names = readdirSync(real, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    }
    catch {
        return null;
    }
    names.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const entries = names.slice(0, DIR_ENTRIES_MAX).map((name) => ({
        name,
        refused: REFUSED_DIRS.has(name.normalize("NFKC").toLowerCase()) || refusedArea(join(real, name), area),
        hidden: name.startsWith("."),
    }));
    return { path: real, parent: real === area.home ? null : dirname(real), entries, truncated: names.length > DIR_ENTRIES_MAX };
}
//# sourceMappingURL=dirs.js.map