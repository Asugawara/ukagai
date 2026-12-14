# ukagai user guide

The details behind the [README](../README.md): how the decision screen works, plan approval, progress checkpoints, the TUI, Settings, Rich Markdown, Codex CLI, the hook, and what to do when something does not work.

Print the version with `ukagai --version`. Check the setup any time with `ukagai doctor`.

## The decision screen

After `ukagai install`, just start `claude`: the server starts automatically and the browser opens on the first session of the day, but only when no GUI tab is connected within 8 seconds (a pinned tab reconnects by itself); a tab opened this way closes itself when another ukagai tab answers.

You can also run the server yourself with `ukagai serve` (http://127.0.0.1:4818). Stop it with `pkill -f "cli.js serve"`; turn off auto-start with `ukagai install --no-autostart`. The tab icon shows the pending count up to 5 (`5+` beyond, red while a blocker waits).

`[` `]` and `Tab` switch pending decisions (`←` `→` do so only where there is no plan zone: questions, checkpoints, short plans). `b` opens the list of pending decisions.

The language is stored in `<data-dir>/config.json` (default data dir: `~/.ukagai`) and changed on the Settings page (below). When `ukagai install` finds no `config.json` it creates one whose language comes from your locale (`ja` if the first non-empty of `LC_ALL`, `LC_MESSAGES`, `LANG` starts with `ja`, otherwise `en`); an existing config is never touched. A plugin-only user never runs `install`, so they start in `en` and switch on the Settings page. The agent writes its explanations in the same language. `ukagai install` backs up your settings before writing. To comment on the text, page elements or image regions of a question, see [Inline comments](#inline-comments).

## Plan approval

A plan card is two columns: the plan on the left, one option list on the right like a question:

- **1 Approve (continue in auto mode)** (the default; `y`).
- **2 Instruct**: a box that is always shown and takes the focus as soon as the selection lands on it (`↑` / `↓`, a click on the card, or `i`). Type what the agent should do first, e.g. have another model review the plan, or click a preset chip; a second click sends it. The plan stays unapproved and the agent updates it and asks again.
- **3 Reject**: landing on it opens the reason box; `n`; `Enter` in the box sends.

**Approve** (`y`) also switches the session to auto mode, at the plan's own ExitPlanMode and without a dialog: ukagai answers Claude Code's plan prompt for that call and switches the mode there. When the plan came as a message (see "Answers as messages" below), that is the ExitPlanMode the agent calls once more after your approval. The approval lets only that plan through, once, in the same session, and is dropped when the session ends, a new plan is submitted or the session leaves plan mode. If the plan went through some other way (Claude Code's own plan dialog, for example when the server could not be reached, or a subagent's plan), a toast says "The plan was approved but auto mode was not switched on" once, whatever card is on screen (the plan's card has closed by then); switch the mode yourself with shift+tab.

A long plan has no contents list: it starts in the **plan zone** with its first section selected (`↑` / `↓` move the selection and scroll the column, `Enter` / `Space` open or fold the section, `o` opens or folds all, `Home` / `End` or `gg` / `G` jump), and `→` goes to the **options zone** (`↑` / `↓` pick, `Enter` decides) and `←` back; `y` `n` `i` `1`-`3` work from either zone.

The same box is on the plan file card while the agent is still writing the plan; a plan file pops up only when its session is known (until then it waits in the list under `b`), and only with the **Plans** setting on (off by default: plan files stay in the list).

File references in a plan (`` `services/export/src/export/job.ts:42` ``, or a range such as `:18-30`) are short chips: the file name and line stand out, the folders above the closest one are hidden, and hovering shows the full path (a click on the chip copies it). A **▸** button next to a reference with a line opens the numbered code around it, with the referenced lines highlighted. The server reads it from the session's working directory when you click, so no tokens are used. Files outside the project, secrets, binaries and files over 2 MB show "not found". More under [Rich Markdown](#rich-markdown).

When a plan was rewritten after an instruction, the plan screen (GUI and TUI) shows version tabs (`v1（指示前） v2（今回）★`, `<` / `>` to switch), a one-line summary of what changed (sections added / changed / removed and the instruction that led to it) and marks the new / changed sections and lines; the versions and the diff come from `GET /api/sessions/:id/plan-versions`. The replaced and removed lines are folded by default: a **Before** button at the end of a changed line, or a `− N lines removed` marker, opens them in place; `d` (GUI and TUI) shows or hides all of them (the GUI remembers the choice).

To comment on a part of the plan, select it and see [Inline comments](#inline-comments).

## Inline comments

Comment on a part of what the agent showed you. The comment is sent with your answer, instruction or rejection, so the agent sees it next to the text it refers to.

- **Text.** Select text in a question's explanation or in a plan. A popover opens under the selection: type the comment, then `⌘` / `Ctrl` + `Enter` adds it and `Esc` cancels. The key `m` comments on the selection, or moves to the comment list when nothing is selected. The text stays highlighted with the comment's number.
- **An element of an embedded HTML page.** The comment button in the page's bar (also in full screen) turns on picking: hovering outlines an element, a click picks it. Selecting text inside the page works too. Picking works in Chromium-based browsers; elsewhere the button comments on the whole page.
- **A region of an image.** Drag over an image, inline or enlarged, to mark a region. A plain click still enlarges the image. The comment keeps a copy of the image with the region outlined in red, saved in the session's scratchpad under `ukagai/marks/`, so the agent can open it.

What happens to the comments when you send:

- **Plans.** The Instruct card becomes "Send N comments" with an optional overall message. Reject sends the comments as well. Approve with comments waiting needs a second press and then drops them.
- **Questions.** The comments go with whichever answer you send, including "None of these" and "Cannot answer".
- **Drafts** survive a reload and are kept for 7 days. When the plan changes, comments are found again in the new text. A comment whose place is gone is still sent: a text comment is shown as "Not found in the current text", a page or image element or region as "No longer shown".

Limits: 30 comments, 1000 characters per comment (the comment box stops there), and 4000 characters for the whole text. When the text would be longer, the server refuses it and the screen shows the length and the maximum.

The agent receives the comments as English text after your answer, instruction or rejection. A shortened example:

```text
The human left 2 comments:
1. plan /Users/x/.claude/plans/retry-exports.md, "Steps > Cap the backoff": "cap it at 30 seconds"
   → make it 60 seconds; the upstream SLA is 45 seconds
2. image /Users/x/scratchpad/ukagai/color.png, region x=200 y=35 w=96 h=18 (marked copy: /Users/x/scratchpad/ukagai/marks/3f2a0c1d9e8b7a65.png)
   → a lighter purple
```

## Side questions

Ask the agent a question on the side while a question or a plan waits, as Claude Code's `/btw` does. The question and its answer never enter the agent's conversation, and they are not part of your answer to the pending question or plan.

ukagai forks the agent's session into a throwaway run and sends the question there. For Claude Code the run is `claude -p --resume <id> --fork-session --no-session-persistence` with `Read`, `Grep` and `Glob` allowed, every other tool refused, and hooks turned off. For Codex it is `codex exec fork <id> --ephemeral` in a read-only sandbox with hooks disabled. The run knows what the session knows, including the files it has read, but nothing is saved, and the original transcript or rollout does not change.

- **GUI.** Click **Ask** in the header, or press `a`. The panel opens on the right; below 1200px it covers the options. An empty thread offers three suggested questions. Select text in an explanation or a plan and pick **Ask** in the selection popover to quote it into the question. Enter sends, Shift+Enter starts a new line, and while an answer runs the send button becomes **Stop**. Each answer has **Copy** and **Answer again**, and shows the tokens it used.
- **TUI.** Press `a` on a question or a plan (not on a progress check). Type the question and press Enter. Tab quotes the option or the plan section under the cursor, and Tab again removes the quote. PgUp / PgDn scroll, Ctrl-R retries a failed answer, Ctrl-X stops the answer, and Esc closes the thread. The answer keeps running after you close it. From 120 columns the thread replaces the decision column; narrower terminals show it full screen.

Limits:

- **Tokens.** Each question runs one turn over the whole session, so it uses your account's usage in proportion to the length of the session. In small test sessions one question cost about $0.003 to $0.006; a long session costs more. The tokens of an answer count its input and output, cache reads included.
- **One at a time.** A session runs one side question at a time. Sending another while it runs is refused until it ends or you stop it.
- **Time limit.** An answer still running after 180 seconds is stopped and shown as an error.
- **Memory.** The thread lives in the server's memory (the last 20 sessions, 50 entries each). Ending the session or restarting the server clears it.
- **Needs the CLI.** `claude` or `codex` must be on the server's `PATH`.
- **Codex.** A Codex thread without a saved rollout cannot be forked: its question ends as an error that shows the tail of the CLI's stderr.
- **Checkpoints** (progress checks) have no Ask.
- **The wait does not change.** The agent's hook keeps waiting for your answer. If it gives up and asks again, the side-question thread carries on, because it is kept per session.

## Progress checkpoints

When Claude Code writes a session recap, the server turns it into a non-blocking "Progress check" in the GUI / TUI. If you answer *Give an instruction…* or *Stop here*, a second, cheap `PreToolUse` hook (`hook --checkpoint`, matcher `Bash|Edit|Write|MultiEdit|NotebookEdit|Agent|Task|TodoWrite`, 10 s) hands it to the agent once at its next tool call (as context, or as a deny that asks it to write a short status and end the turn); with nothing pending it is a single 404 and prints nothing. When the agent is idle at the moment you reply, a reply goes to it as a message: through the ukagai mod if one runs in that session (`[ukagai] (ref …) Reply to your progress recap: …`, shown in the transcript as a plugin message, newlines kept), otherwise typed into the agent's herdr pane (see Settings, below).

A recap becomes a new card only when the agent did something since the previous card (Claude Code rewrites its recap while idle); a turn the harness starts to wake the agent (a task notification, a monitor firing, a subagent handing back its report) does not count unless the agent changed a file or asked something in it, and such a wake-up neither cancels the card you have nor lifts a stop you gave.

A recap means the agent is idle, and an idle agent calls no tool, so the reply is delivered by where the agent is:

- idle → the server types it into the agent's terminal (herdr: `herdr pane send-text` + Enter; the card says so when it found the terminal);
- mid-turn → at the next tool call, or typed once the turn ends;
- Codex → the bridge starts a new turn.

Typing goes to the terminal whatever is in the agent's composer: an unsent draft there (or an open picker such as `/model`) is submitted together with the reply, so leave the prompt empty while you wait on a progress check. The GUI / TUI say *Reply sent* when you answer and *Reply delivered* when it reaches the agent, and the history list marks each reply delivered / not delivered yet.

## The TUI

`ukagai tui` shows the same decision screen in the terminal with vim-style keys. Use `--server <url>` and `--data-dir <dir>` to connect to another server, and `--lang en|ja` to override the display language. See `ukagai tui --help` for all keys.

**Keys for questions**

- `j`/`k` move, `Space` multi-select, `Enter` submit; `h`/`l` switch pending decisions (on a long plan `h`/`l` are the zone keys and `[` `]` switch pending decisions; `←`/`→` still scroll a too-wide diagram sideways).
- `i` free text (the cursor landing on the free-text card or a checkpoint's instruction card opens the box by itself; `Esc` leaves it and keeps the text, `↑`/`↓` in an empty box move on). Free text sends with one `Enter` on a single select.
- `b` list, `n` none of these (pick a reason), `x` can't answer (undefined terms / unclear / too much at once; sent at once; suspicious codes are underlined in red and pre-ticked).
- `w` withdraw a question that waits for a message-delivery answer, without answering it (press twice within 3 seconds; other questions ignore it). The GUI has the same: a Withdraw button on the card, or `w` twice.
- `e` jump to a footnote, `s` the session's instructions (the first one is shown as `Goal:` at the top of the background; `s` lists them, `Enter` shows one in full, `Esc` goes back), `q` quit.

**Keys for plans**

- `y`/`n` approve (always in auto mode, one press) / reject a plan.
- Instruct it ("do this before I approve"): the instruction card is always shown above Approve / Reject and its box opens by itself when the cursor lands on it, `i` jumps there; `Esc` leaves keeping the text, `↑`/`↓` in an empty box move on; digits `1`-`9` put a preset into the empty box. Also on a plan file whose agent session is known; a plan file (with the **Plans** setting on) pops up and counts in Pending only once its session is known, until then it waits in the list under `b`.
- A long plan folds into one row per `##` section with read marks and no contents list. It has two zones, like the GUI: `←` / `h` = the plan zone (the background column; `j`/`k` or `↑`/`↓` move the section selection and scroll to it, `Enter` / `Space` open or fold it, `o` open / fold all, `Home` / `End` / `gg` / `G` jump) and `→` / `l` = the options zone, one list `1 Approve (continue in auto mode)` / `2 Instruct` / `3 Reject` that behaves like a question's cards (`n` then `Enter` in the empty reason box rejects without a reason; with two or more plan versions a `v1  v2` line shows the selected one in bold reverse video; `d` next to it shows or hides the old lines of the diff, which are folded by default). `Tab` switches the zone, `y` `n` `i` `1`-`3` work from either; unread sections are named in one line above the options and never block.
- With the **Plans** setting on (default off), plans flow in like questions: a new plan in `~/.claude/plans` comes up by itself with the same folding view and no buttons, counts in `Pending N`, and `Esc` is Done reading; a live update marks only the changed sections `updated`; its approval turns the same screen into the approval; a read plan is not listed anywhere afterwards (also in the GUI). With the setting off, plan files only show in the list under `b`; a question or a plan approval from the agent still comes up.

**What the screen shows**

- The header is two rows like the GUI's: the bold title, then the context line as bracket chips `[● repo] [⎇ branch] [⧉ worktree] [scope] [age]` with the repo in its own colour and bold. The Goal line is a bold `Goal` and a rule under it, the condition starts with a bold `Condition`. The TUI never uses the terminal's DIM on text, only on rules and box edges, and the GUI draws no text in a lighter colour: hierarchy is chips, labels, rules and weight.
- The decision column holds only the conclusion, its condition, the option cards, free text and the key hint (all three cards and the hint fit the first screen at 140x40 and 120x32); the background column reads in the same order as the GUI (Why, the rest of the recommendation, what you decide, the counter-argument, assumptions, what I checked, diagram, diff, terms, affected), and keeps everything the cards and lists did not use (images, code and diagrams under Options included); the card under the cursor shows the option's `preview` (plain text in the default attributes: at most 12 rows, a line cut at the column width ends in `…`, and so does the cut after row 12; the GUI shows the whole preview and scrolls it).
- The reversibility symbol (`↺` / `◐` / `■`), underlined terms, coloured options, and `Enter` twice before an answer to a question that cannot be undone.
- Every construct of ukagai Markdown as text (callouts, task lists, `<details>`, Mermaid, code titles and diffs, badges, `==mark==`, columns, images as `[image] alt — path`, HTML pages as `[HTML] alt — x.html (shown in the GUI)`; see `docs/spec/markdown.md`). TUI diagrams are rendered with beautiful-mermaid (MIT), GUI diagrams with pele (MIT).

## Settings

Open <http://127.0.0.1:4818/settings> (the header's `Settings` link, or the `,` key in the GUI). A sidebar on the left (a scrolling row on a narrow window) switches between **General**, **Notifications**, **Plans**, **Progress checkpoints**, **Read access** and, under **Agent**, **Skill**; the address keeps the pane (`/settings#skill`), so a reload stays where you were. Every control saves the moment you change it, to `<data-dir>/config.json` (default `~/.ukagai/config.json`, next to the initial `lang` that `install` writes), and takes effect without restarting the server. `Esc` goes back.

- **General**: language (`en` / `ja`; the TUI follows it unless started with `--lang`), theme (system / light / dark), and whether the bottom key-hint line is shown.
- **Claude Code**: answer questions as messages (on by default). A question is registered and the hook ends the agent's turn at once; the ukagai mod (installed with the plugin) types your answer into the session as a message that starts with `[ukagai]`. Off: the hook waits for the answer as before. A card says when its answer is queued, delivered, held up (`Delivery paused`) or cannot reach the agent because the mod is not responding.
- **Notifications**: a beep (while the tab is not focused) and / or a browser notification (while it is hidden) on a new decision (turning the browser one on asks for permission; if the browser denies it, the toggle stays off), and the `(N)` count in the tab title.
- **Plans**: pop up new plan files (off, the default: only what the agent asked for, a question or a plan approval, comes up; plan files neither pop up nor count in Pending and stay in the list under `b`; on, in the GUI and the TUI, a plan file pops up when it is **ready**: its session is known, that agent has stopped (and did not end on a question put to you in the terminal; background subagents still running, or the wake-up turn they trigger not yet started, count as not stopped), nothing else is waiting on you, and, when ukagai handed its plan rules to that session, the file has `Steps` and `Verification`; size does not matter; a file still being written is listed as Writing / 作成中); instruction presets (one per line, shown as one-click chips on plan cards).
- **Progress checkpoints (recap)**: create them at all (off: no recap from Claude Code or Codex becomes a card; cards already waiting stay), how long Codex has to be quiet after a turn (30 to 3600 s), and whether replies are typed into the agent's herdr pane (off: they wait for the agent's next tool call).
- **Read access**: which folders the GUI may read files from when a document points at them (a footnote's Markdown file, images, HTML pages). The repository of the session that asked is always read (a relative path such as `docs/x.md` is found from its working folder and the repository root; not in the plan drawer); the Claude Code scratchpad, `~/.claude/plans/` and the data folder are read too, and are not listed. **Added folders** lists what you added, with the home folder shown as `~` and a **×** to take one away; paste a path (`/…` or `~/…`) and press **Add** (a folder that does not exist, is not a folder, is too wide, is a place ukagai never reads, or would be the 51st is refused with the reason under the box and the text stays), or walk down from your home folder in **Pick a folder** (the breadcrumb goes back up, a click on a folder opens it, **Add this folder** adds the one shown, or says *Added*; places that hold secrets show *Not read* and cannot be opened, hidden folders come with **Show hidden folders**, and only the first 500 are listed). `~/.ssh` and the like and anything inside `.git` are never read, even when added.
- **Skill**: the text of the `ukagai-explain` skill, the instructions the agent follows when it writes an explanation. Edit it as a whole (tabs: Edit, Preview, Diff from default) and save with the button or Cmd/Ctrl+S. Your version is kept in `<data-dir>/skill/SKILL.md` (with `base.md`, the default as it was when you first saved, and `meta.json`); the installed skill file is not touched, so `ukagai install` and plugin updates do not overwrite it. From the next hook run on, the session-start, plan-mode and "write an explanation first" texts tell the agent to read your file instead of the skill (Claude Code gets a copy under its scratchpad, Codex the file itself); in a session without a scratchpad (headless `claude -p`) the text names `<data-dir>/skill/SKILL.md` directly and reading it needs a read permission for that directory, for example `--add-dir <data-dir>`; this works for the plain install, the plugin and Codex alike. The hook's checks are unchanged: the cell, recommendation and diagram rules still apply to what the agent writes, whatever your text says. **Reset to default** (click twice) deletes `<data-dir>/skill/`. When a new ukagai changes the default, your version does not follow: the Diff tab compares the default with yours and `ukagai doctor` says "the default changed since you started editing".

`config.json` is read when `serve` starts; a change made to it by hand needs a restart (or a save on the page). Ports, the data directory, hook budgets and the Codex home are not settings (flags / environment, see the README). The API is `GET` / `PUT /api/settings` and `GET` / `PUT` / `DELETE /api/skill`, documented in `docs/spec/api.md`.

## Rich Markdown

Explanations and plans are written in a small Markdown dialect that the GUI renders richly and the TUI degrades to readable text: titled callouts, task lists, `<details>`, any Mermaid diagram, code blocks with a title or `diff`, status badges (`[done]`, `[risk]`, …), `==mark==`, `::: columns`, a Steps timeline, screenshots from allowed folders and HTML pages (`![alt](compare.html)`, shown in a sandboxed frame in the GUI that follows the content up to 70% of the window and opens full screen with zoom (buttons, Ctrl/⌘ + wheel and pinch there; Shift + wheel scrolls sideways everywhere) or in a new tab; the page's own scripts do not run, only ukagai's helper does (allowed by its hash; in Chromium-based browsers the iframe's `csp` attribute makes every page in the frame enforce that, so no other script runs even after a navigation; other browsers show the page without any script, so no zoom, wheel or automatic height); the new-tab view never runs scripts; `<link>`, `http-equiv` and declarative shadow roots are neutralised; `docs/spec/markdown.md`). The screenshot in the [README](../README.md#what-makes-it-different) (`docs/images/compare.png`) shows two such HTML proposals side by side in `::: columns` next to the options.

A file reference such as `` `src/routers/articles.py:639` `` (or `:639-650`) is a short chip in the GUI: the file name and line stand out and the folders above the closest one are hidden (hover for the full path; a click copies it). In a decision's plan or explanation, a **▸** button next to a reference with a line opens the code around it, read from the session's working directory when you click (nothing is read before, and the agent's tokens are not used). Files outside the project, secrets (`.env`, keys, `.git`), binaries and files over 2 MB show "not found". The plan drawer, which has no session, shows the short chip only; the TUI colours the file name and line and shows no code.

A footnote that names a Markdown file (`` `/…/reports/bench.md` ``, with or without backticks) gets a **›** button: the row shows the file's first heading and line count, and **›** unfolds the rendered file in a box under the footnote (scrolls inside, **Full screen** and **Close**). It reads what the Read access settings allow (a Claude Code scratchpad, the plans folder, the data directory, the session's repository, the folders you added) up to 1 MB. A file in a folder that is not readable yet says *It is outside the folders ukagai may read.* with a button **Grant read access to &lt;folder&gt;** (folder-check icon) that allows that folder in one click, and a link **Open Read access** (settings icon) to the Read access page.

Agents never `open` a file for you: the cheap `hook --checkpoint` path denies a Bash `open` / `xdg-open` / `start` on a scratchpad / data-dir path or a document / image file and tells the agent to reference it from the explanation (Codex's hooks do not see shell commands, so only its context sentence applies).

The agent learns the dialect from one sentence in the SessionStart context, from the `ukagai-explain` skill (section "Rich Markdown") and, in Claude Code, from a cheap sync hook (`hook --plan-context`, 10 s, never calls the server) that hands it the plan-writing rules (title, Scope and reversibility, Steps, Risks, Verification) once per session in plan mode. It has two triggers: `PreToolUse` on `EnterPlanMode` (the agent enters plan mode) and `UserPromptSubmit` with `permission_mode: plan` (you entered plan mode yourself, which calls no tool); a marker file `<data-dir>/plan-context/<session_id>` keeps it to one injection. Codex has no such tool and gets only the SessionStart sentence. In headless `claude -p` the hook input has no scratchpad directory, so the skill's `reference/` files are not copied and reading them needs `--add-dir ~/.claude/skills/ukagai-explain` or a `Read(~/.claude/skills/**)` allow rule (SKILL.md alone is enough for a first explanation).

## Codex CLI

The same hook can serve Codex CLI: `ukagai hook --agent codex` (default `--agent claude`). Codex PreToolUse `request_user_input` is mapped to the usual question flow (explanation file under `<data-dir>/explain/<session_id>/`), and the human's answer from the GUI comes back as a `deny` whose reason carries the answer. A prose question at Stop is registered too; if the human answers in the GUI the turn continues with the answer. A PermissionRequest (approval of a command) is registered as an "Approval" question with Allow / Deny. Plan approval is not reachable by Codex hooks; the codex-bridge inside `serve` covers it. `docs/verification/02-codex-hooks.md` has the real runs.

### Install and uninstall

```sh
ukagai install --dry-run      # preview: which agents were found and what would change
ukagai install                # register the hooks and the skill for every agent found
ukagai install --codex        # only Codex CLI (--claude: only Claude Code), found or not
ukagai install --refresh      # re-register only the agents that are already registered
```

`ukagai install` registers every agent it finds: Claude Code when an executable `claude` is on `PATH`, or `~/.claude.json` or `~/.claude/projects/` exists (a bare `~/.claude` does not count: an old install or uninstall can leave it behind); Codex CLI when an executable `codex` is on `PATH`, or `<Codex home>/sessions/` exists (`--codex-home <dir>`, then `$CODEX_HOME`, then `~/.codex`). It prints an `agents:` line with what it found and why (for example `Claude Code (claude on PATH), Codex CLI (~/.codex/sessions)`; `registered` under `--refresh`, `requested` when you named the agent), a `lang:` line (not on `--dry-run`) that points at the Settings page, and a closing `next:` line once an agent was registered. If nothing is found it says so and exits 0. `--claude` / `--codex` (or `--settings` / `--project`) name the agents yourself and skip the detection. In the automatic mode and with `--refresh`, a failure in one agent is reported on stderr (`claude: error: …` / `codex: error: …`) and the other agent is still done; the exit code is then 1. With an explicit `--claude` / `--codex` an error stops the command as it always did (`ukagai install: …`, exit 1). A second `install` that would change nothing writes no file and makes no backup (the settings line says `(unchanged)`).

An agent that is already registered keeps its options when `install` registers it again: `--timeout`, `--observe`, `--no-autostart`, `--server` and `--data-dir` are read back from the existing hooks, and only the options you pass override them. `install.sh` runs `ukagai install` the first time and `ukagai install --refresh` on an upgrade or a reinstall; `--refresh` touches only the agents that are already registered, found or not. To put the options back to the defaults, run `ukagai uninstall` and then `ukagai install`. `install.sh` ignores the old `--lang`, `--codex` and `--claude` with a warning, and `ukagai install`, `uninstall` and `doctor` ignore `--lang` with a warning too (the value is skipped unless it starts with `-`).

`ukagai uninstall` removes both Claude Code and Codex CLI (`--claude` or `--codex` picks one; `--dry-run` previews). It stops the server once no ukagai hooks remain (after a one-agent uninstall it is left running while the other agent still has hooks). Without `--claude` / `--codex`, a failure in one agent (`codex: error: …`) does not stop the other from being removed; the exit code is 1 and the server is left running, with a `server:   left running (an agent failed above; …)` line, so run `uninstall` again once it is fixed; `<data-dir>` (`~/.ukagai`: config, history, logs) stays until you `rm -rf` it. It never creates `~/.codex` for a user without Codex.

For Codex, `install` merges ukagai's handlers (PreToolUse `request_user_input`, PermissionRequest, Stop, SessionStart, SessionEnd; an upgrade re-registers them, which picks up new ones such as SessionEnd). SessionEnd arrives when Codex shuts the session down (possibly minutes after the TUI quit); the bridge then cancels the thread's pending progress card and forgets the thread.

The handlers go into `$CODEX_HOME/hooks.json` (default `~/.codex`; `--codex-home <dir>` overrides) without touching other hooks, and the matching `[hooks.state."…"]` trust hashes go into `config.toml`, so Codex does not show "Hooks need review". Only those tables are edited: an existing `hooks.json` keeps its indentation (tabs / spaces), final-newline state and key order, and both files get a `.bak-<time>` copy. `uninstall --codex` restores the original bytes (files `install` created are deleted again; what install did is recorded in `<CODEX_HOME>/.ukagai-codex.json`, without that record nothing is deleted). `install` touches Codex only when it is found (or named with `--codex`); `uninstall --codex` and `doctor --codex` act on Codex alone.

### What Codex covers

`request_user_input` in Plan mode, questions written in prose (Default mode, caught at Stop), and approvals (shown in the GUI as an "Approval" card with Allow / Deny) through the hooks, and the plan approval ("Implement this plan?") through the codex-bridge (below).

### Plan approval (codex-bridge)

`serve` attaches to the Codex app-server daemon's socket (`<CODEX_HOME>/app-server-control/app-server-control.sock`; `serve --codex-home <dir>` overrides, `serve --no-codex-bridge` turns it off) and shows each finished Plan-mode plan as a plan card.

- Approve in the GUI / TUI starts the implementation turn in Codex.
- Reject with a reason sends the reason back in Plan mode; reject without a reason (`{ approve: false }`) is allowed too: the agent is told no reason was given and to revise or ask one question.
- Codex's own popup stays open in the terminal: choose "No, stay in Plan mode" there (a second "Yes" would run the plan twice).
- The bridge also raises a progress check (Continue / Give an instruction… / Stop here) 3 minutes (the default; see Settings) after a Codex turn finished without a new prompt, and sends your instruction back as a new turn. No check is raised once the Codex TUI in that folder has quit (the daemon keeps the thread loaded and says nothing, so the bridge looks for a running `codex` process there).
- Beyond plans and checkpoints it handles nothing; if you want questions in Default mode, add `features.default_mode_request_user_input = true` to Codex's `config.toml` yourself (under development in Codex; ukagai does not write it).

Details: `docs/spec/codex-bridge.md`.

### Codex plugin

`codex plugin marketplace add Asugawara/ukagai`, then `codex plugin add ukagai@ukagai`, then run `/hooks` in the Codex TUI and trust the hooks (Codex skips plugin hooks until they are trusted). Verified on Codex CLI 0.159.3. Trust is recorded against the hook definition and keyed by the hooks file path relative to the plugin root, so an update to a new version does not need a new trust unless the hook definitions changed; if the hooks stop reacting after an update, open `/hooks` and trust them again. The skill arrives as `ukagai:ukagai-explain`.

## How the hook works

When the agent calls `AskUserQuestion` or `ExitPlanMode`, the `PreToolUse` hook first denies the call once and asks the agent to write an explanation file (the `ukagai-explain` skill teaches the format). On the retry, the hook registers the decision with the server, waits for your answer in the GUI / TUI, and injects it back as the tool's result.

The hook waits in one-hour legs: at the end of a leg it asks the agent to call the tool again and re-attaches to the same open question, so the question never falls back to the terminal while the server is up. If the server is unreachable, the hook prints nothing and Claude Code falls back to its normal prompt (a failed wait is retried for up to 120 seconds first).

### Answers as messages (the ukagai mod)

In an interactive Claude Code terminal (2.1.304 or later) ukagai can stop making the agent wait. The hook registers the decision and tells the agent to end its turn; your answer then arrives as a message that starts with `[ukagai]`, sent by the ukagai mod once the agent is idle. The card shows "Will reach the agent as a message when it is idle" and then "Delivered as a message". Plans work the same way: the agent stays in plan mode and ends its turn, your decision arrives as a message, and after an approval the agent calls ExitPlanMode again with the same plan, which goes through once (within 12 hours of your approval, for that session and that exact plan; a newer plan from the session replaces it). It is on by default. Everywhere else (`claude -p`, the Agent SDK, Desktop, the VS Code chat, subagents, Codex, a managed policy that blocks mods) the hook waits as described above.

While a question waits for your answer, the mod shows a two-line pane in the Claude Code terminal. Pressing `Esc` at an empty prompt withdraws the question (the agent is not told; type your next prompt as usual). Claude Code draws a pane that a plugin opens by itself only when the terminal is at least 144 columns wide (docked beside the transcript); below that nothing is shown and `Esc` does nothing, so use the Withdraw button on the GUI card, or `w` in the TUI (press twice). While a GUI tab is open (and for 8 seconds after it closes or reloads) the pane is not shown either: answer or withdraw in the GUI.

The mod is a small plugin that carries no hooks. With the marketplace plugin it comes with `ukagai@ukagai`; with `install.sh` / `ukagai install` it is placed at `~/.claude/skills/ukagai-mod/` (Claude Code loads it every session as `ukagai-mod@skills-dir`; `ukagai uninstall` removes it and `ukagai doctor` reports it). Three ways to turn it off:

- the toggle on the Settings page (takes effect for the next decision, no restart);
- `UKAGAI_MOD=0` in the environment of `claude` (the mod does nothing in that process);
- `claude plugin disable ukagai-mod@skills-dir`.

`UKAGAI_DISABLE=1` stops both the hook and the mod.

Every abnormal exit (and each retry) is recorded as one JSON line in `<data-dir>/hook.log` (ids, status and error text only, never the question or answer; rotated at 1 MB; the last 3 lines are shown by `doctor`).

## Troubleshooting

- **First step: `ukagai doctor`.** It diagnoses the hook registration and the connection to the server (`--server <url>`, `--data-dir <dir>` point it elsewhere) and shows the last lines of `hook.log`. Without `--claude` / `--codex` it checks the agents that are registered or whose plugin is enabled; if there are none, the agents found; if still none, Claude Code. Each agent gets its own hint, for example `run: ukagai install --codex`. A plugin-only user cannot type `ukagai` in the shell: run `"${CLAUDE_PLUGIN_ROOT}/bin/ukagai" doctor` through the agent's Bash tool in Claude Code. It also reports a double registration (`install.sh` plus the plugin) as a problem.
- **Doctor says "not started yet".** The server only starts at your first `claude` session (or run `ukagai serve`), so before that `ukagai doctor` reports the server and token lines as "not started yet" and still prints `no problems`; once the token exists, an unreachable server is a problem.
- **`hook.log`.** `<data-dir>/hook.log` (default `~/.ukagai/hook.log`) holds one JSON line per abnormal exit or retry: ids, status and error text, never the question or the answer.
- **"Pending N" never appears.** The hook did not register a decision: check that `ukagai doctor` shows the hooks registered, that `UKAGAI_DISABLE=1` is not set in that shell, and that you restarted `claude` after installing. For a plan file, remember it pops up only when its session is known, the agent has stopped, and the Plans setting is on (it is off by default); otherwise it waits in the list under `b` (see Settings, Plans). The tab title and icon only count decisions that are pending.
- **The server did not start.** Run `ukagai serve` in a terminal and read the error (the port 4818 may be taken). Auto-start can be turned off with `ukagai install --no-autostart`. A server left over from an old version is replaced at the next session start; `pkill -f "cli.js serve"` stops it by hand.
- **A red `PreToolUse:… hook error: [ukagai, not a failure] …` line.** That is not a failure: ukagai is holding a question until its explanation is complete, or handing a long wait back to the agent. The line says what is missing in one sentence; the agent gets the details as hook context and fixes it or asks again by itself.
- **The hook falls back to the terminal.** That is by design when the server is unreachable; the hook prints nothing and exits 0. Start the server and ask again.
- **`install.sh` refuses to run.** A foreign (non-ukagai) file at `~/.local/bin/ukagai` is refused before anything is downloaded; move it away or pass `--force`. `install.sh --help` prints the usage to stdout.
