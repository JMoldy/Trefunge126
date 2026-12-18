Running Funge programs outside the editor
=========================================

You need Node.js, version 18 or newer (the LTS download from https://nodejs.org).
Nothing else to install.

Run a program (from a Command Prompt or PowerShell in the project folder):

    node node\funge.js examples\hello.b98
    node node\funge.js "my program.tf126"

Or drag a .b98 / .tf126 file onto tools\run.bat. Its folder becomes the working
folder, so i and o find files next to the program.

Useful options (all of them: node node\funge.js --help):

    --dims 2          Funge dimensions (default: what a .tf126 was saved with, else 2, or 3 if the source has a form feed)
    --neg             negative coordinates on (default: what a .tf126 was saved with, else on if it has negative cells)
    --cores auto      use all the cores (identical results, only speed changes)
    --stats           print ticks and time when the program ends
    --max-ticks N     stop after N ticks
    --seed N          make ? repeatable
    --root DIR        the folder i and o read and write (default: the current folder)

Input comes from the keyboard or a pipe, and output is printed as it is produced:

    echo hello | node node\funge.js echo.b98

The exit code is the number the program gave to q (0 if it ended with @).
If the program reads or writes a cell outside the 32-bit coordinate range
(-2147483648..2147483647) the runner prints a line saying so, and the exit code is 3.

Mycology:   cd to the folder holding mycology.b98, then
    node <project>\node\funge.js --neg --dims 2 mycology.b98
It leaves mycotmp*.tmp files in that folder; they can be deleted.

i and o work on real files. A program can only name files inside the working
folder (no .. and no absolute paths) unless you pass --any-path.
