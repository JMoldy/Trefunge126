# Concatenate all JS source files into a single <script> block in ide_bundle.html.
#
# Load order matters — all files are global scope (no module system):
#   1. funge-space.js   — FungeSpace, IP, Stack classes
#   2. fingerprints.js  — FP_REGISTRY array, buildLibs(), popStr/pushStr helpers
#   3. fp/*.js          — one file per fingerprint, each pushes onto FP_REGISTRY
#   4. interpreter.js   — InstructionExecutor, Interpreter (needs FP_REGISTRY populated)
#   5. themes.js        — colour themes
#   6. app-state.js     — global UI state, view transforms, undo
#   7. grid.js          — canvas rendering, mouse/keyboard input
#   8. ui.js            — toolbar, panels, options
#   9. traceviewer.js   — trace log panel
#  10. autosave.js      — localStorage autosave

fp_files = Dir.glob(File.join(__dir__, 'fp', '*.js')).sort

js = (
  %w[funge-space.js fingerprints.js] +
  fp_files +
  %w[interpreter.js themes.js app-state.js grid.js ui.js traceviewer.js autosave.js]
).map { |f| File.read(f) }.join("\n")

File.write('ide_bundle.html',
  File.read('ide.html').sub('<!-- BUNDLE_SCRIPTS -->') { "<script>\n#{js}\n</script>" })
