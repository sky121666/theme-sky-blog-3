import fs from 'node:fs';
import path from 'node:path';
export const SHELL_TEMPLATE_PATHS = Object.freeze(['templates/modules/shell/layout.html', 'templates/modules/shell/head-meta.html', 'templates/modules/config/resolve.html',
  'templates/modules/shell/css-vars.html', 'templates/modules/shell/desktop-stage.html', 'templates/modules/shell/window-host.html']);
export function readModularShellSource(rootDir = process.cwd()) {
  return SHELL_TEMPLATE_PATHS.map((rel) => { const full = path.join(rootDir, rel); return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : ''; }).join('\n');
}
