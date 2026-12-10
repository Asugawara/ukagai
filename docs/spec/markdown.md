# ukagai Markdown: the dialect the agent writes and both UIs render

Status: contract between the hook (what the agent is told), the GUI (`public/`) and the TUI (`src/tui/`). Every construct below has a rich rendering in the GUI and a plain-text fallback in the TUI, so one document serves both. Explanation files (`docs/spec/explain.md`) and plan files (`~/.claude/plans/*.md`, incl. the `<!-- ukagai-explain -->` block) are written in this dialect. Nothing here is required by the hook unless `explain.md` says so: the agent picks the constructs that make the decision easier to read.

## 1. Base

GitHub-flavoured Markdown as parsed by `marked` in the GUI and by `src/tui/markdown.ts` in the TUI: headings (`##`, `###`; `#` is reserved for the title), paragraphs, emphasis, inline code, fenced code with a language, links, ordered and unordered lists, nested lists, GFM tables with alignment, horizontal rules, blockquotes, footnotes (`[^1]` with `[^1]: …` definitions anywhere in the body).

GUI: a link opens in a new tab (`target=_blank`, `rel=noopener noreferrer`) so the decision stays open; an in-page `#` link and a `mailto:` link open in place.

Raw HTML is **not** part of the dialect: the GUI sanitizer drops every tag except the ones listed in §2.3, the TUI prints tags as text. Scripts, styles, iframes, forms and event attributes never render.

## 2. Constructs

Each entry: syntax → GUI rendering → TUI fallback → when to use it.

### 2.1 Callouts (five kinds, optional title)

```markdown
> [!NOTE] Optional title
> Body in Markdown.
```

Kinds: `NOTE` (accent), `TIP` (green), `IMPORTANT` (purple), `WARNING` (yellow), `CAUTION` (red). The first line may carry a title after the marker; without one the kind's word is the label (localised: GUI / TUI display language).
GUI: coloured left border, label line, body. TUI: `[!CAUTION] Title` in the kind's colour, body indented by two spaces.
Use: `CAUTION` for anything that cannot be undone or touches other people / external systems (required by `explain.md` for irreversible effects), `WARNING` for costly-to-undo, `IMPORTANT` for a premise the reader must accept, `TIP` for the easy path, `NOTE` for context.

### 2.2 Task lists

```markdown
- [x] done item
- [ ] open item
```

GUI: read-only checkboxes (☑ / ☐ glyphs, done items dimmed). TUI: `☑` / `☐`. Use for acceptance criteria, pre-flight checks and the progress of a plan; not for options (options are a table).

### 2.3 Folding (`<details>`)

```markdown
<details>
<summary>Full log (120 lines)</summary>

```text
…
```

</details>
```

The only raw HTML the dialect allows: `<details>`, `<summary>` (with the optional `open` attribute), `<br>`, `<sub>` and `<sup>`; `<kbd>` is dropped like every other tag (project rule: hints are plain text). Everything inside `<details>` is Markdown (leave a blank line after `<summary>`). An unclosed `<details>` ends at the next `## ` heading, so it never swallows the sections after it.
GUI: native disclosure, closed by default (`open` opens it); a `<details>` inside the plan outline folds with its section. TUI: a dim header `▸ summary (N lines)` followed by the body (the TUI does not fold details; long bodies fold with the section).
Use: logs, long evidence, command output, anything the reader should be able to skip. The GUI also folds code blocks longer than 9 lines on its own, so a short log needs no `<details>`.

### 2.4 Diagrams (Mermaid, any type)

```markdown
```mermaid
sequenceDiagram
  …
```
```

GUI: rendered by [pele](https://github.com/obsidianmd/pele) (flowchart, sequenceDiagram, stateDiagram-v2, classDiagram, erDiagram, gantt, pie, mindmap, timeline, gitGraph, journey, quadrantChart, xychart-beta, block-beta); the layout differs from mermaid.js, links and images inside a diagram are disabled, and HTML labels are not supported; a render error shows the error text and the source. TUI: ASCII for flowchart, stateDiagram-v2, sequenceDiagram, classDiagram, erDiagram and xychart (via `beautiful-mermaid`); other types show a boxed `diagram: <type>` line followed by the source as a code block.
Syntax: in a sequenceDiagram message `;` ends the statement and breaks the diagram; write `#59;` or use a comma. The hook parses each block with the same pele (`explain.md` §10).
Use: flowchart for structure and data flow, sequenceDiagram for who-calls-whom, stateDiagram for lifecycles, gantt / timeline for rollout order, pie for a split, quadrantChart for risk × effort. `explain.md` requires one diagram for anything not reversible or scope machine / external.

### 2.5 Code with a title

```markdown
```ts title="src/serve/store.ts"
…
```
```

Also `diff` as the language for before / after (GUI highlights `+` / `-` lines; TUI colours them green / red).
GUI: a filename tab above the block; `title` is text, never a link. TUI: the title as a dim line above the block.
Use: whenever the block is a file excerpt; `diff` for proposed changes.

### 2.6 Status badges

Inline tokens at the start of a list item or table cell (or right after its bold title, as in Steps): `[done]`, `[todo]`, `[doing]`, `[blocked]`, `[risk]`, `[skip]` (English, lowercase, exactly these six).
GUI: small coloured badge (done green, doing accent, blocked / risk red, todo grey, skip dim). TUI: the same words in the same colours. The badge is text in both, so a plain Markdown viewer still reads it.
Use: step progress, per-item status in a checklist or table.

### 2.7 Highlight

`==text==` → GUI `<mark>`; TUI inverse video. Use sparingly for the one phrase the reader must not miss; bold stays the default emphasis.

### 2.8 Columns

```markdown
::: columns
Left column Markdown.

---

Right column Markdown.
:::
```

Two or three columns split by `---` lines inside the container.
GUI: side by side at ≥ 900 px, stacked below. TUI: stacked, each column preceded by a dim rule.
Use: before / after, option A vs B when a table is too narrow for prose.

### 2.9 Steps

A `## Steps` (ja `## 手順`) section whose body is an ordered list, each item starting with a bold title, optionally followed by a badge and nested details:

```markdown
## Steps
1. **Add the schema** [done] — `src/contract.ts`
   - [x] zod type
   - [ ] docs
2. **Wire the route** [todo]
```

GUI: a vertical timeline (numbered dots, connecting line, badge beside the title, nested content indented). TUI: the ordered list as written. Use in plans; the hook does not require the section.

### 2.10 File references

Inline code that is a file reference: a path with an optional line part, `` `src/x.ts:12` ``, `` `src/x.ts:12-20` ``, `` `src/x.ts:12:3` `` (the column is ignored), `` `public/app.js#L40` ``, `` `public/app.js#L40-L60` ``. The path (`~/`, `./`, `../` or `/` first, then name characters `\w @ . + -` separated by `/`) must end in an extension (a dot, a letter, then up to 5 letters or digits: `.ts`, `.mts`, `.lua`, `.prisma`, `.log`), or have no extension but a `/` and a line part (`src/Makefile:3`), or start with `./`, `../`, `/` or `~/` (`./run`). Anything else is plain code: `npm test`, `v1.2:3`, `src/x.ts:abc`, and slash words such as `and/or`, `origin/main`, `CI/CD`, `16/9`, `application/json`, `@hono/node-server`, `feat/short-file-refs`. The GUI and the TUI use the same grammar; `test/gui/fixtures/fileref-cases.json` lists the cases both tests read. (The file counts of a plan outline, `pathOf`, count every backticked token with a `/` or a short extension; they are unchanged.)
GUI: rendered as a short chip: the file name in bold, the line in the accent colour, the closest folder in regular weight; the folders above it are hidden by CSS (they stay in the text, so the DOM, the `title` tooltip and the copy hold the full path as written). Clicking the chip copies the path (the same copy affordance as the badge). A reference with a line in a decision's document also gets a **▸** button next to the chip. It is skipped in a heading, in a `summary`, inside a link or a button, in the plan drawer and in a session without a working directory, and an option card does not carry it. It is a mouse helper like the copy buttons: not a tab stop, so `Enter` after a click on it still belongs to the decision. It opens the lines around the reference from the session's working directory (`GET /api/source`, `docs/spec/api.md`), numbered, with the referenced lines marked, under the paragraph, list item or table cell; a second click closes it. A file that cannot be shown (outside the project, hidden, secret, binary, too large, or the line is past the end) shows one "not found" line. TUI: inline code as today, but the folders keep the text's own attributes and the file name and line are cyan (no snippet). Use for "where": one path per sentence, as the writing rules already say.

### 2.11 Tables

GFM tables with alignment markers. The explanation-file **Options** table keeps its contract (first column = option label; see `explain.md` §3.3) and the GUI turns it into cards. What else sits under the Options heading (text, images, code blocks, diagrams, before or after the table) stays in the left column at its place; only the table leaves it, and a `No diagram: <reason>` line is not shown. Other tables render as tables; a cell may hold a badge (§2.6), inline code, a short callout-free sentence. No nested lists in cells.

### 2.13 HTML pages

```markdown
![Header variants A-D](compare.html)
```

An image whose target ends in `.html` / `.htm` embeds the page. The file rules are those of 2.12 (same roots, ≤ 2 MB); the server adds a CSP sandbox, rewrites the page's relative URLs and injects a small frame helper script (`docs/spec/api.md`, `GET /api/files`). The page's own scripts, `on*=` attributes and `javascript:` URLs do not run: the CSP allows only ukagai's helper, by the hash of its exact text. Another page cannot run a script in the frame either: the GUI sets the iframe's `csp` attribute to the same policy (CSP Embedded Enforcement, Chromium-based browsers), so every document the frame loads, also after the page navigated it, must carry that policy or is refused (a broken-page icon; `data:` / `about:srcdoc` / `about:blank` / `blob:` documents load with the policy applied), and can then run only the helper. Errors of the file route (404, 401) carry a policy too, so the frame shows the error text. Browsers without the attribute show the page without any script (`sandbox=""`: no zoom, wheel or automatic height, a fixed 480 px inline height, no zoom controls in full screen; full screen and **Open in new tab** still work). As defence in depth the server renames every `http-equiv` attribute (no `<meta http-equiv="refresh">`), every attribute whose name contains `shadowroot` (no declarative shadow DOM) and turns every `<link>` into an inert element (`rel=prerender` / `preconnect` ignore the CSP). These are plain text replacements, so body text that spells `http-equiv`, `shadowroot` or `<link` is rewritten too (the safe side), and the helper cancels a click whose path holds an `a` / `area` / SVG `a` link that does not resolve to `/api/files` on the same host or an SVG `use` element; none of that is the boundary, and following a link still sends that one request, as without ukagai. Forms, popups and top navigation are blocked by the sandbox. GUI: a block with a caption row (alt text, file name chip, an **Open in new tab** link (`&view=tab`), a **Full screen** / **全画面** button) and an `<iframe sandbox="allow-scripts" csp="…">` (never `allow-same-origin`: an opaque origin) whose height follows the content (120 px up to 70% of the window; 480 px until the helper has reported; a page sized by the viewport height, `100vh` or `height:100%`, follows the frame and may grow to that 70% cap). **Full screen** opens the shared overlay as the browser's real full screen (the overlay fills the window when that is refused): a top bar (title, zoom, Fit / 100% / − / +, Open in new tab, Close) and the frame below it; `Esc` closes (also after leaving full screen with the browser's own Esc); `+` / `=` / `-` / `0` / `f` zoom in / out / 100% / fit. In full screen zoom also works with Ctrl/⌘ + wheel and trackpad pinch inside the page (10%–400%); inline frames keep the browser's own Ctrl/⌘ + wheel. Shift + wheel scrolls the nearest horizontal scroller (an `overflow-x:auto` wrapper) sideways, inline and in full screen. Opened on its own (new tab, `view=tab`) the page is served with a strict policy and no helper, so it runs no script at all (a top-level tab has no embedder to enforce a policy); a link followed from it is ordinary browsing. TUI: one line `[HTML] alt — x.html (shown in the GUI)`. Agents never `open` such a file for the human (the hook denies it): they reference it here.

Comments on an embedded page: the comment button in the frame bar (also in full screen) turns picking on. Hovering outlines an element (the helper's own outline, restored when the pointer leaves); a click picks it and turns picking off; `Esc` cancels. A text selection inside the page is reported too. Where the browser has no CSP embedded enforcement (the no-script fallback above), the button reads "Comment on this page" and comments on the whole page (an element comment without a selector). The helper and the parent exchange these messages, and nothing else:

- Parent → frame: `{ukagai:"pick", on:boolean}`, and `{ukagai:"marks", items:[{n:number, sel:string}]}`: the page comments of that file that have a selector, `n` being their number in the list; the frame outlines them with a dashed line (at most 60 items, a bad selector is skipped).
- Frame → parent: `{ukagai:"picked", sel, tag, text, rect:{x,y,w,h}}`, `{ukagai:"selected", quote, prefix, suffix, sel, rect:{x,y,w,h}}` and `{ukagai:"pick-cancel"}`.

The parent accepts these only from the window of a frame that is in the document (the full-screen overlay's frame, or an inline frame), and `picked` only while picking is on. It checks every field: `sel` at most 200 characters without control characters, `tag` a lowercase tag name of at most 40, `text` clipped to 120, `quote` to 500, `prefix` and `suffix` to 64, and `rect` four finite numbers; a message that fails is dropped. `rect` is in the frame's viewport pixels and already includes the zoom (measured in Chromium), so the parent only adds the frame's own position and does not multiply by the zoom.

### 2.12 Images (screenshots)

```markdown
![Settings page, dark theme](shots/settings-dark.png)
```

For an explanation file the agent writes the image next to it (a relative path, resolved against the file's directory); for a plan file it writes the image under `<scratchpad_dir>/ukagai/` and references it by absolute path (a plan's directory is `~/.claude/plans/`, which is not where files are written). The server also accepts a relative path from a plan document (see the fallback below). The server serves an image only when its real path (symlinks resolved) is under one of: `~/.claude/plans/`, a Claude Code scratchpad (`/private/tmp/claude-*/…/scratchpad/`, `$TMPDIR/claude-*/…/scratchpad/`), `<data-dir>/`, or the directory of the document being shown **when that document is a standalone explanation file** whose path the server already validated (under `<data-dir>/explain/`, a scratchpad's `ukagai/` or `~/.ukagai/explain/`). The directory of a plan file or of a plan-block explanation (`<file>.md#ukagai-explain`, allowed anywhere under `$HOME`) only resolves relative paths; the result must still lie under one of the fixed roots above. A plan approval without an explanation is resolved against the plans directory, and only when the server recognised its plan file (`plan_name`); for a plan document (plan-block explanation or plan approval) a relative path not found there is also tried against `<scratchpad_dir>/ukagai` of the decision's session, after the plans dir, with the same root checks (the `plan=` drawer has no session and is unchanged); only `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`; at most 10 MB; `Content-Type` from the extension, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache` (a screenshot re-taken at the same path is fresh), cookie auth like the rest of the GUI API (`GET /api/files?decision=<id>&path=<as written>`; `404` for anything else, never a directory listing). External `http(s)` images, `data:` and every other scheme stay dropped.
GUI: the image at column width (max 100% / 480 px tall), click for a full-size lightbox (Esc closes), alt text as caption; a missing file shows the alt text with a dim "image not found". TUI: `[image] alt — path (W×H when known)` in dim text; the TUI does not draw pixels.

**A Markdown file named in a footnote (GUI only).** A reference whose path ends in `.md` and has no line part (`` `/…/scratchpad/reports/bench.md` ``) gets a **›** button of the same kind as the **▸** above, with the same placement rules (not in a heading, `summary`, link or button; not in the plan drawer's text without a document id). A bare `/…/x.md` or `~/…/x.md` in a footnote definition is read as if it were in backticks; folder and file names may use any letters (with their combining marks, such as a decomposed dakuten) and digits (`~/メモ/日本語.md` gets its **›** too). The path is passed to `GET /api/files` exactly as the document writes it; it is not normalized (an NFD name is requested as NFD). The file is fetched through `GET /api/files` (same roots as images, `.md` only, ≤ 1 MB), so it needs a decision or plan document but no working directory. **Where it can be read** (Settings → Read access, `docs/spec/api.md`): the fixed places (a Claude Code scratchpad, the plans folder, the data directory), the repository of the session that asked, always read (a relative path such as `docs/x.md` is looked for in its working folder and the repository root), and the folders the human added (`files.dirs`). `~/` is expanded to the home directory. Places that hold secrets (`~/.ssh` and the like, anything inside `.git`) are never read, whatever is added. In a footnote row, even when closed, the row shows the file's first ATX heading (outside code fences; else its first non-empty line, clipped to 80 characters) and its line count, dim, and the body superscript's tooltip is `<file name> — <heading>`. One fetch per path. **›** unfolds a box right under the footnote row (under the paragraph, list item or table cell elsewhere): the full path, **Full screen** and **Close**, then the file rendered as Markdown (sanitized, with the dialect, Mermaid and highlighting; option colours and terms are not applied), at most 18em tall and scrolling inside, with a fade at the bottom only while there is more. Relative image and HTML paths in the file are read against the file's own folder (the roots of this section still apply); `.md` references inside the box have no **›** (one level). **Full screen** shows the rendered text in the shared overlay (`Esc` closes). A file that cannot be read shows one "not found" line (missing, in a place that is never read, or over 1 MB) and the footnote text stays. When the file lies in a folder that is not readable yet, the server's 404 names that folder (`{ "error": "not found", "outside": "<real path>" }`) and the box says so instead: "It is outside the folders ukagai may read.", a button **Grant read access to &lt;folder&gt;** (the home directory shown as `~`) and the link **Open Read access** (`/settings#files`, a new tab); the button starts with the folder-check icon and the link with the settings (gear) icon, both Lucide, on the text's line. The button adds the folder to `files.dirs` (`PUT /api/settings`, the whole object as read just before); the readable folders changing (from the button, the settings page or another tab, `settings.updated`) empties the per-file records, draws the open document again (its images are asked for again) and reopens the boxes that were open. A refusal of the server (400 `invalid folder`) is shown in the box with its reason, and no button is shown for a place that is never read. Text selected inside the box cannot be commented on. `![x](x.md)` is not an embed: it stays a missing image. TUI: unchanged (the path as written).
Use: UI decisions (before / after screenshots taken with agent-browser into `<scratchpad_dir>/ukagai/`, which is also the folder of an explanation file; from a plan file reference them by absolute path), diagrams exported by tools, anything the reader must *see*. Keep alt text meaningful: the TUI reader only gets that.

Region comments (GUI): drag over an image, inline or in the lightbox, by more than 4 px to mark a region. A plain click is untouched and still opens the lightbox. Regions stay outlined with their comment's number, in the image and in the lightbox. The comment stores a marked copy: a crop of the image around the region (padding of the larger of 64 px and half the region on each axis, clamped to the image) with the region outlined in red, long edge at most 2048 px, uploaded to `POST /api/marks` (`docs/spec/api.md`). Its path appears in the comment text the agent reads.

## 3. Fallback summary

| Construct | GUI | TUI |
|---|---|---|
| Callout (5 kinds, title) | coloured box | coloured label + indented body |
| Task list | glyph checkboxes | `☑` / `☐` |
| `<details>` | native disclosure | `▸ summary (N lines)` + body |
| Mermaid, 6 ASCII-capable types | diagram | ASCII diagram |
| Mermaid, other types | diagram | `diagram: <type>` + source |
| Code `title=` | filename tab | dim title line |
| `diff` | +/- highlight | green / red lines |
| Badges | coloured chips | coloured words |
| `==mark==` | highlight | inverse |
| `::: columns` | side by side | stacked with rules |
| `## Steps` | timeline | ordered list |
| File refs | short copy chip, `▸` opens the code | inline code, file name and line in cyan |
| Images | inline, lightbox | `[image] alt — path` |

## 4. What the hook tells the agent

- SessionStart / SubagentStart context (`explain.md` §8): one sentence that explanations and plans are written in this dialect (callouts, task lists, details, Mermaid, badges, columns, images), pointing at the skill section "Rich Markdown" for the palette (when the human saved their own version of the skill, it points at that file instead, `explain.md` §8.2). The Codex context carries the sentence without the skill pointer (no skill there; `codex-bridge.md`; with the human's version it names that file in another sentence).
- Plan mode (`hook --plan-context`; two triggers, once per session): PreToolUse `EnterPlanMode` when the agent enters plan mode, and UserPromptSubmit with `permission_mode: "plan"` for plan mode the human entered (no tool call happens then). `additionalContext` with the plan-writing rules: the sections a plan should have (title, `## Scope and reversibility` with its two fixed lines, `## Steps`, `## Risks` as callouts, `## Verification` as a task list), and the one-line palette (callouts, task lists, details, Mermaid types, code titles, badges, columns). Output is context only (no `permissionDecision`); the text is in `explain.md` §6.1 and names the skill section and, when it exists next to the installed `dist/`, `docs/spec/markdown.md`. The text also says that images / HTML pages go by absolute scratchpad path (`<scratchpad_dir>/ukagai/` stays writable in plan mode; a relative path in a plan resolves against `~/.claude/plans/`) and that a visual choice is shown and asked before `ExitPlanMode`. Injected only in plan mode, so it costs nothing elsewhere. Codex has no such tool.
- `ExitPlanMode` (PreToolUse): unchanged requirements (`validatePlan`); the dialect adds no new deny.
- The skill `ukagai-explain` (section "Rich Markdown (ukagai dialect)") carries only the non-standard constructs, with a "use it for" column: callout titles and kinds, badges, `==mark==`, `::: columns`, code titles, image / HTML embeds. Standard GFM and Mermaid are not taught there, so a deny that says "read the skill" teaches the dialect's extras, not the syntax of tables or diagrams.

## 5. Not in the dialect (and why)

Raw HTML beyond §2.3 (XSS surface, no TUI rendering), `<kbd>` (project rule: hints are plain text), math (no need in engineering plans), custom inline directives (`:name[...]`) beyond the six badges (every new inline form must degrade to readable text).
