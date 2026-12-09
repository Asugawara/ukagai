import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { CLI_PATH } from "../../src/settings/target.js";

/**
 * `install` registers `node <repo>/dist/cli.js hook ...` and `doctor` checks that dist/cli.js exists. In a tree that was
 * never built (no `npm run build`) that row is a problem the doctor tests are not about. Point the registered hooks at
 * src/cli.ts instead, which always exists. Nothing changes when dist/cli.js is there (CI builds first), and nothing is
 * written into the repository.
 */
export async function useExistingCli(settingsFile: string): Promise<void> {
  if (await stat(CLI_PATH).then(() => true, () => false)) return;
  const settings = JSON.parse(await readFile(settingsFile, "utf8")) as { hooks?: Record<string, { hooks?: { args?: unknown[] }[] }[]> };
  const replacement = resolve("src/cli.ts");
  for (const groups of Object.values(settings.hooks ?? {})) {
    for (const g of groups) for (const h of g.hooks ?? []) if (Array.isArray(h.args) && h.args[0] === CLI_PATH) h.args[0] = replacement;
  }
  await writeFile(settingsFile, JSON.stringify(settings, null, 2));
}
