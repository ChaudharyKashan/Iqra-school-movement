import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'public');

// Allowlist ONLY safe public client assets.
// index.html is intentionally omitted so "/" always routes through the Express
// handler in api/index.js for responsive desktop/mobile delivery.
const PUBLIC_ASSETS = [
  'app.js',
  'firebase-applet-config.json',
  'iqra_school_movement_public_website_desktop.html',
  'iqra_school_movement_public_website_mobile.html',
  'parents_portal_desktop.html',
  'parents_portal_mobile.html',
  'student_portal_desktop.html',
  'student_portal_mobile.html',
  'super_teacher_principal_farooq_azam_desktop.html',
  'super_teacher_principal_farooq_azam_mobile.html',
  'teacher_admin_panel_desktop.html',
  'teacher_admin_panel_mobile.html',
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of PUBLIC_ASSETS) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outDir, file));
  }
}

console.log(`Prepared ${PUBLIC_ASSETS.length} public assets in ./public`);
