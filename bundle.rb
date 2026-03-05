js = %w[funge-space.js fingerprints.js interpreter.js themes.js app-state.js grid.js ui.js traceviewer.js autosave.js]
  .map { |f| File.read(f) }.join("\n")

File.write('ide_bundle.html',
  File.read('ide.html').sub('<!-- BUNDLE_SCRIPTS -->') { "<script>\n#{js}\n</script>" })