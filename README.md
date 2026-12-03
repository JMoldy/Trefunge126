# Trefunge126
A feature rich JS interpreter and editor for Funge98.

Largely vibe-coded, human-checked, especially for edge cases.

Mycology test suite compliance in-progress, as per https://github.com/Deewiant/Mycology/tree/master

## Editor
The editor is intended to be used for actual human use of large-scale editing of Funge-98 code. For this purpose it includes an array of important features to aid the user in reading, writing, debugging, and testing any program. Among these features are:
### _Basic Controls_
* Arrrow keys direct which cell is highlighted for editing, as well as single left click. PgUp and PgDn to move in and out of the page in Trefunge.
* Double click to center on a particular cell
* Mouse wheel to zoom the grid in and out
* Typing enters into the highlighted cell and automatically advances to the next cell
* Hover over many buttons to get tooltip info.
* Save, load, autosave. Automatically saves to a .json when you close the page and reloads when you re-open the page, never lose your work again.
  
### _Cell metadata_
The editor and .tf126 JSON save format allows for much more information to be stored for ease of use.

* **Context menu** - Right clicking on any cell brings up a small menu for easily editing metadata.
<img width="213" height="166" alt="image" src="https://github.com/user-attachments/assets/411832a5-de15-41e5-baca-9f198eafbea8" />

* **Notes** - No more write-once, read-never. The editor supports making long notes that are read on a simple mouse-over hover. Comments do not need to take up space inside the code itself.
<img width="192" height="100" alt="image" src="https://github.com/user-attachments/assets/261c4f1d-69c9-4d18-8603-27131717f846" />

* **Breakpoints** - Toggle breakpoint in the context menu. These have conditional options under Edit Breakpoint, where a variety of options may be used to pause the program during test runs in-editor, or arbitrarily inject data to the stack to simulate parts of code not yet written, or user input.
<img width="371" height="306" alt="image" src="https://github.com/user-attachments/assets/457f7ab0-01f1-4e9c-81c1-e32ef12e9ab5" />

### _Side tabs_
Four tabs on the right side may be opened and closed to bring up a variety of useful and helpful menus.

<img width="25" height="462" alt="image" src="https://github.com/user-attachments/assets/abe333f3-f91b-4486-b7b9-bb14435ad6eb" />

* **Blueprints** - Factorio-esque blueprint system allows you to save chunks of code, create libraries, rotate, mirror, and rename blocks of code.
<img width="220" height="442" alt="image" src="https://github.com/user-attachments/assets/45031ef0-636c-482e-ac39-512c7a5caf15" />

* **ASCII chart** - Easily insert arbitrary values into the grid, as well as an immediately visible reference chart.
<img width="280" height="165" alt="image" src="https://github.com/user-attachments/assets/bd117ce5-dea0-4241-9c1f-2c55ff175635" />

* **Reference chart** - The standard Funge-98 commands are visible here, organized by type.
<img width="262" height="168" alt="image" src="https://github.com/user-attachments/assets/26a77025-f404-4e04-9e8b-d0e360fefe6f" />

* **Options** - Allows the picking of a variety of editor options including theme, space, and highlighting options.
<img width="523" height="368" alt="waterfox_cQdMR2cmCr" src="https://github.com/user-attachments/assets/178341cc-bc92-4ddd-a80a-d4b6170cb815" />
<img width="489" height="475" alt="image" src="https://github.com/user-attachments/assets/7a1328ef-8001-4fd6-b858-5228a1ba19f1" />

### _Editing Assists_

* Block based **copy paste** - Click-drag over a region to draw a box, Ctrl-C Ctrl-V to move blocks easily. Ctrl-clicking on squares allows picking individual lone cells in addition to a selection.
<img width="318" height="236" alt="image" src="https://github.com/user-attachments/assets/89829fc0-1d0e-47a1-837f-120fabfa0006" />

* **Flow lines** - so you can easily see the paths an IP may travel down. Yellow are unconditionals, red and blue are conditional zero/nonzero results. Seen when the mouse is hovering over a cell that is targeted by a movement instruction, or when on the instruction. Supports intelligently detecting the # and ; instructions.
<img width="181" height="149" alt="image" src="https://github.com/user-attachments/assets/03efb6de-dacf-4d90-8404-753b05450195" />
<img width="78" height="69" alt="image" src="https://github.com/user-attachments/assets/f22aaaf0-5b03-4eed-ad72-fa843dd9c9a1" />
<img width="151" height="70" alt="image" src="https://github.com/user-attachments/assets/e3fedf1a-ac82-4207-849a-611927690366" />
<img width="186" height="87" alt="image" src="https://github.com/user-attachments/assets/879c4755-2f96-4353-b6f3-f140bc5451ed" />

* **Intelligent multidirectional typing** - Allows you to write in many directions, including through the plane. AUTO attempts to make the typing direction follow the last typed  movement command (if you enter a ^ into the grid, it will set writing direction to upwards)
<img width="317" height="39" alt="image" src="https://github.com/user-attachments/assets/eee2a668-39ac-4861-9bb7-bb87e9e7c9ce" />

* **Hotpath** - Show what's visited, where an IP has gone.
* **p/g light** - Show which cells are being targeted by the put and get commands.

* **Non-printing cells** - show up as small dots. their value is immediately visible on hover-over.
<img width="126" height="73" alt="image" src="https://github.com/user-attachments/assets/379a8d98-913d-4c57-a07c-5aa1062cf453" />


### _Debugging_
* **In-editor running** - Test your programs as you write them with input, output, and variable speed runs. 
<img width="174" height="120" alt="image" src="https://github.com/user-attachments/assets/0c380c4a-9212-4a11-9a0b-33cd4b3173c7" />
<img width="200" height="59" alt="image" src="https://github.com/user-attachments/assets/f17d8a1b-57b2-44fc-accb-d8b39e1a10dd" />
<img width="398" height="31" alt="image" src="https://github.com/user-attachments/assets/445892ec-4eca-416b-a938-e995e022eb31" />

* **Instruction pointers** - Multiple visible IP's each with colors matching to stacks, each with their own carefully curated debug logs to give you exquisite understanding of your program. Make sure to enable Trace either for all IP's at the top of the window, or on individual IP's.
<img width="150" height="315" alt="image" src="https://github.com/user-attachments/assets/4b788c3f-efca-4a8c-884c-54d43ef98655" />
<img width="427" height="155" alt="image" src="https://github.com/user-attachments/assets/0a3697dd-ac4c-4c8c-9b79-0e00124a886e" />
<img width="563" height="77" alt="image" src="https://github.com/user-attachments/assets/1aebe525-d890-4267-99c2-a779ea93dd88" />

* **Navigation** - Easily move through multiple program tabs, find chars, direct to an XYZ coordinate, manage multiple dimensions of view.
<img width="637" height="91" alt="waterfox_H4xOX3ASZL" src="https://github.com/user-attachments/assets/d7e46c84-4c46-41e1-8818-c008b88bbc0e" />



