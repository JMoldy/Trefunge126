# Concatenate all JS source files into a single <script> block in ide_bundle.html.
#
# Load order matters — all files are global scope (no module system):
#   1. core/funge-space.js   — FungeSpace, IP, Stack classes
#   2. core/fingerprints.js  — FP_REGISTRY array, buildLibs(), popStr/pushStr helpers
#   3. core/fp/*.js          — one file per fingerprint, each pushes onto FP_REGISTRY
#   4. core/interpreter.js   — InstructionExecutor, Interpreter (needs FP_REGISTRY populated)
#   5. ide/themes.js         — colour themes
#   6. ide/app-state.js      — global UI state, view transforms, undo
#   7. ide/grid.js           — canvas rendering, mouse/keyboard input
#   8. ide/ui.js             — toolbar, panels, options
#   9. ide/traceviewer.js    — trace log panel
#  10. ide/filestore.js    — virtual files for i/o (Files panel)
#  11. ide/autosave.js      — localStorage autosave and startup
#
# Runs from anywhere; the template is ide/ide.html and the output is ide_bundle.html at the top
# of the project. node/ is never bundled: it is for running under Node only.

ROOT = File.expand_path('..', __dir__)

fp_files = Dir.glob(File.join(ROOT, 'core', 'fp', '*.js')).sort

js = (
  %w[core/funge-space.js core/fingerprints.js].map { |f| File.join(ROOT, f) } +
  fp_files +
  %w[core/interpreter.js ide/themes.js ide/app-state.js ide/grid.js ide/ui.js ide/traceviewer.js ide/filestore.js ide/autosave.js].map { |f| File.join(ROOT, f) }
).map { |f| File.read(f) }.join("\n")

File.write(File.join(ROOT, 'ide_bundle.html'),
  File.read(File.join(ROOT, 'ide', 'ide.html')).sub('<!-- BUNDLE_SCRIPTS -->') { "<script>\n#{js}\n</script>" })
