# Design notes: small decisions and gotchas

A running list of the little things that are easy to forget and expensive to rediscover.
One entry per topic, newest first. Each says what it is, why, where it lives, and how to check it.
When a patch changes behaviour in the core, add or update an entry in the same patch.

Entry shape:

    ## Topic (date)
    What / Why / Rules (what must stay true) / Check (how to see it still works)


## Dense read cache in FungeSpace (2026-12-16)

What: `FungeSpace.get()` reads from a flat `Int32Array` (`_dn`) instead of building a string key and asking the Map.
Roughly 2x on the runner (tight loop 7.4 to 14.8 M ticks/s, p/g loop 5.9 to 11.8) and 1.3 to 1.8x in the IDE.
The profile before it: about 42% of a tight loop went on string keys and the garbage they make, and every tick read the same cell twice.

Why a cache and not the storage: Funge-space is unbounded and sparse. One `p` far away makes a bounding box of billions of cells,
so the Map has to stay the only source of truth. `_dn` is a copy that `set()` keeps in step. Saves, exports, autosave, the IDE
grid and the threaded engine all keep reading `space.data` and never see it.

Rules:
- The array covers a window: the bounding box plus half its size on each side (plus a few cells), so a growing program does not rebuild
  it on every write. The window always contains every cell, so a read outside it is a space with no Map lookup.
- It is valid exactly while `_dnb` is the live `_b` object. Anything that touches `space.data` directly must set `_b=null`
  (the rule `_b` already had). That also drops the cache; the next `get()` rebuilds it.
- A write outside the window drops the cache and frees the array. An erase clears the "too sparse" verdict (`_dno`), because the box may have shrunk.
- The cache stays off (reads use the Map, exactly as before) if the window would be over `DENSE_MAX` = 16,777,216 cells (64 MB),
  if the window does not contain the whole box, if a cell lies outside the box (a stale `_b`), or if the allocation fails.
- Sizes: an 80 x 25 program needs about 46 KB, Mycology (181 x 910) about 2.8 MB, the cap is 64 MB. Each FungeSpace has its own,
  and Run clones the edit space, so a running tab can hold two.

Gotchas found on the way:
- The margin was first computed with `>>1`, which wraps for a width of 2^31 or more. A `p` at x = 2147483647 left the cache on with a
  wrong window and cells that exist read as spaces. Widths are now plain double arithmetic, and `_dbuild` checks that the window contains the box.
- A far write used to leave the old 64 MB array allocated until the next rebuild. It is released when the window is dropped.
- A far cell that was later erased kept the cache off for good, until the `_dno` reset on erase.

Check: `tools/compare_runners.js` (below), and for the cache itself a fuzz of `set`/`get`/erase/clear against the old class,
including coordinates out to plus or minus 2^31 and boxes about 2^31 wide, read back after the cache is built.


## Coordinate range guard (2026-12-16)

What: every coordinate is a 32-bit signed integer, -2147483648 to 2147483647. A read or write outside that used to wrap silently
(`x|0`) and land on some other cell, so a `p` at x = 4294967301 overwrote x = 5. Now the access records a fault on the space
(`space.fault = {op,x,y,z}`): a read returns a space, a write is ignored, and `Interpreter.step()` stops the program at the end of the tick.
It puts one line on the output, on a line of its own, and halts with exit code 3:

    Illegal write at (2147483649, 0): coordinate outside -2147483648..2147483647. Program stopped.

A 3D program shows all three coordinates. A `q` in the same tick keeps its own exit code.

Why this limit and not 2^32: coordinates are stored as 32-bit integers, so anything between 2^31 and 2^32 would still wrap.
Stack values are 32-bit too, so only sums can leave the range: a coordinate plus the storage offset (`{`), or a fingerprint's arithmetic.

Rules:
- The test is two comparisons per axis, so an undefined `z` (2D callers leave it off) and a NaN pass and truncate to 0 as they always did.
  Do not rewrite it as `!(x>=MIN && x<=MAX)`: that would turn every 2D `get(x,y)` into a fault.
- Any code that overrides `get`/`set` on a space has to let out-of-range coordinates reach the real method. `node/mthr.js` does (its `set`
  override hands them to the base `set` first).
- The threaded engine: a worker that runs a turn which faulted gives that turn back (`node/mthr_worker.js`, `S.fault`), so the main thread
  runs it, records the fault and stops, exactly as the sequential run does.
- This is the only intentional change of results in the speed patch: a program that went beyond the range used to wrap, and now stops.

Check: a `p` or `g` at 2147483647 with a storage offset of 2 (`0{` first) stops with the message; the same at offset 0 behaves as before.
In threaded mode, a sweep of the faulting IP across 34 positions of a 300-IP program matched the sequential run each time, and with the worker
veto taken out one position did not.


## `_wrapB` instead of a closure in `_advance` (2026-12-16)

`Interpreter._advance` made a new wrapping closure on every IP on every tick, which is pure garbage in the hottest loop. It is now the method
`_wrapB(ip,x0,x1,y0,y1,z0,z1)`, same logic. No change of behaviour.


## Node runner notes (2026-12-16)

- The core is loaded with `new Function(...)` and the browser things it touches are passed as parameters. A separate `vm` context did the
  same job at under half the speed (2.4 to 7.4 M ticks/s on the tight loop once it was gone).
- Mycology needs `--dims 2 --neg`. Left to guess, the runner sees a form feed in the source and picks 3D, and Mycology stops after 1,778 ticks with
  "BAD: 900pg doesn't get 9". Run properly it is 156,000 ticks and 193 GOOD, 0 BAD.
- Mycology's output has lines that change from run to run: the `?` test, and the clock (the time lines and "T after M"). To compare two runners use
  `--seed N` and ignore the lines with the time. Tick counts match for the same seed.
- Exit codes of the runner: the number given to `q`, or 0 for `@`; 2 for bad usage; 124 when `--max-ticks` ended it; 1 for a crash; 3 for an out-of-range access (above).


## Checking that an optimisation did not change results (2026-12-16)

Results, output and tick counts must be identical to the old interpreter. What was run for the speed patch:

1. A fuzz of `FungeSpace`: random `set`/`get`/erase/clear/`getBounds` on the old and new class side by side, in 2D and 3D, with clusters, far cells
   and coordinates out to 2^31. 400 sequences, about 200,000 reads, no difference.
2. `node tools/compare_runners.js OLD_funge.js NEW_funge.js`: 60 random programs, same seed, 200,000 ticks each, compares output and tick count.
   The programs are random instructions, so they `p` and `g` all over the place. It takes OLD from a copy of the tree before the change.
3. `multithread_test.json`: output `10`, 20,212 ticks, with and without `--cores 2`. (It runs no threaded ticks; see 5.)
4. Mycology with `--seed 1`, `2`, `3`: same output and tick count apart from the clock lines.
5. The threaded engine only speculates with at least 256 eligible IPs (`minElig`), so a test of it needs a program with that many IPs, or an
   `attach(I,{cores:2,minElig:4,block:2})` from a script. Run it with and without the change you are testing.

Benchmarks: the tight loop is `>1+v` over `^  <`; the p/g loop is `>1+:55p55g$v` over `^          <`. Run each a few times, alternating old and
new, since one run can be 10 to 30% off. The ratio is stable, the absolute numbers move with the machine.


## Blueprint Sensitive cells and clipboard metadata (2026-12-18)

What it does: a cell can be flagged Blueprint Sensitive (right-click menu, green outline), and notes and
breakpoints carry two checkboxes. Copy, paste, rotate, mirror and "save to blueprint" all honour them.

**Code map** (all in `ide/`; the comment block "BLUEPRINT-SENSITIVE CELLS AND CLIPBOARD METADATA" in
`app-state.js` repeats the data shapes):

| What | Where |
|---|---|
| Cell flags (`cellFlags`, one Map per tab), rule names (`BS_RULE_TEXT`) | `app-state.js`, in the block above `PROGRAM TABS`; the Tab class, `_saveTab`, `_loadTab`, `newTab` carry it |
| Glyph rules (`BS_TABLE`, `bsMap`) | `app-state.js` |
| Rotate / mirror (`bpXform`, `bpNormalize`) | `app-state.js`; called by `rotateBP`, `flipBP` and the clipboard's `rotateClip`, `flipClip` in `ui.js` (`renderBPs`) |
| Copy into the clipboard (`copySelection`) | `traceviewer.js` |
| Paste (`pasteCells`, `pasteCellsAsk`, `pasteLastBlueprint`) | `traceviewer.js`; the blueprint card's Paste button is in `renderBPs` (`ui.js`) |
| Save clipboard to blueprint (`cloneClipCells(cells,true)`) | `app-state.js`; called from the `btnBPPasteOK` handler in `ui.js` |
| Initial-value dialog (`openInitDialog`, `_initText`, `_initCode`) and `#initModal` | `ui.js` (next to the note editor) and `ide.html` |
| Note checkboxes (`noteCpChk`, `noteBpChk`) | `openNoteEditor` and `btnNoteSave` in `ui.js`, markup in `ide.html` |
| Breakpoint checkboxes (`bpCpChk`, `bpBpChk`) | `openBpConfig` and `saveBpConfig` in `ui.js`, markup in `ide.html` |
| Right-click toggle and rule picker | `showCtxMenu` in `grid.js` |
| Green outline (dashed for initial value) | the cell loop in `drawGrid`, `grid.js`, just before the note corner marker |
| Blueprint preview marks (`bpPrevCell`) | `ui.js`, used by both panel previews and the hover popup |
| Undo of pasted metadata (`_applyMeta`, `meta` on an undo entry) | `app-state.js`, `_pushToStack`, `doUndo`, `doRedo` |
| Save formats | `.tf126`: `cellflags` and `breakpoints` lists in `FungeSpace.saveText` (`core/funge-space.js`), written by `btnExportJSON`, read in `loadFileText` (`ui.js`). Autosave: `autosave.js`. Notes keep `cp` / `bps` through `noteFromJSON` |

**Data**
- `cellFlags`: `"x,y,z"` → `'both'` (glyph follows rotation and mirroring), `'mirror'` (mirroring only) or `'init'` (initial value).
- Clipboard / blueprint cell: `{dx,dy,dz,code|null, bs?, label?, note?, bp?}`. `code:null` means "write no cell value on paste". A blank cell is only copied when it carries a flag, a copy-paste-sensitive note, or a copy-paste-sensitive breakpoint.
- `note` is `{note,color,area?,cp,bps}`; `area` rectangles are relative to the block's corner, like `dx,dy,dz`, and move with it.
- `cp` = taken by copy and written by paste. `bps` = kept when the clipboard is saved to a blueprint. A note with `bps` but no `cp` is never copied, so never reaches a blueprint.
- Cell flags themselves always travel in a copy and always stay in a blueprint. An initial-value cell also carries its note text as `label` whatever the note's own flags are, because the dialog shows it.

**Gotchas**
- Notes are keyed by cell, so they follow their cell through every move for free. Only *values* need rules; that is all `bsMap` does.
- Rotation is on screen and y points down, so clockwise is `(dx,dy) → (-dy,dx)`. The old `rotateBP` formula was the other way round (its "CW" button turned blocks counter-clockwise); fixed here.
- Glyph table: arrows `> v < ^` cycle on rotation and swap on the matching mirror; `_` and `|` swap on rotation; `[ ]` swap on either mirror and ignore rotation (a mirror reverses left and right turns). `{ }` (begin/end block), `( )` (load/unload fingerprint), `/` (divide) and `\` (swap) are not in it: none is a direction. `h` and `l` are not in it either; transforms act in the XY plane only. To add a pair, edit `BS_TABLE`.
- Cut (`cutSelection`, `traceviewer.js`) is a copy plus removal of what the copy took: cell values, every cell flag in the selection, and the notes and breakpoints marked copy-paste sensitive. Plain Copy leaves everything in place. Delete (the key or menu item) still clears cell values only and leaves notes, breakpoints and flags where they are. Shift+Delete (`eraseSelection`, also in the menu) clears the values and removes every note, breakpoint and flag on those cells, flagged or not; with no selection it does this to the cursor cell and moves on, like Delete. Both build their undo meta with `_takeMeta`. One undo step restores all of it.
- Pasted notes and breakpoints overwrite what the target cell had; a pasted breakpoint replaces any breakpoint on that cell and gets a new id. One undo step covers cells, notes, flags and breakpoints.
- Toggling a flag, editing a note and editing a breakpoint are not undoable (as before); only paste is.
- Saving the clipboard to a blueprint now deep-copies the cells. Before, the blueprint shared the clipboard's cell list, so rotating one rotated the other.
- The initial-value dialog (`_initParse`, `ui.js`): one character is that character (`5` is the character 5); a number of 2+ digits or a negative one (`65`, `-3`) is that value; `#n` is the value n (use it for a single digit, or a value with no key). Anything else turns the box red and the dialog stays open. A box shows what it will write, e.g. `= 65  (A)`. An empty box keeps the blueprint's own value (nothing is written if it has none). Cancel pastes nothing.
- Breakpoints are saved in `.tf126` (`breakpoints`, written by `breakpointsToJSON`, read by `breakpointsFromJSON`; ids are not saved and are handed out again on load). A load that finds the key replaces the tab's breakpoints; an older file without it leaves them alone. Autosave now also restores `_bpNextId` so ids do not repeat after a reload.

## Working conventions (2026-12-16)

- Source files are CRLF. Patches go on with `git am --keep-cr` (plain `git am` fails on CRLF; `git apply` works too).
- `ide_bundle.html` is the build output (`tools/bundle.rb`). Patches do not include it; build it after applying.
- One patch per branch, short names (`speed2.patch`), commit subject short and direct.


## Not tested yet

- The dense cache and the range guard in Firefox/Waterfox, and with several tabs holding large grids at once.
- A real `showDirectoryPicker` handle stored and reloaded (the default save folder).
- Windows `run.bat`, and the compiled executables.
