import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const PUBLIC_FILES = new Set([
  'index.html',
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
]);

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/:file', (req, res, next) => {
  const file = req.params.file;
  if (PUBLIC_FILES.has(file)) {
    return res.sendFile(path.join(__dirname, file));
  }
  return next();
});

app.use((_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Iqra School Movement server running at http://${HOST}:${PORT}`);
});
