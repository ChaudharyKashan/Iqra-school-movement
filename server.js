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

const isMobileRequest = (req) =>
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
    req.get('user-agent') || ''
  );

const sendResponsive = (res, req, baseName) => {
  const variant = isMobileRequest(req) ? 'mobile' : 'desktop';
  return res.sendFile(path.join(__dirname, `${baseName}_${variant}.html`));
};

// Public website at root domain
app.get('/', (req, res) => {
  return sendResponsive(res, req, 'iqra_school_movement_public_website');
});

// Direct slash routes for hidden role-based portals
app.get(['/student', '/student/'], (req, res) => {
  return sendResponsive(res, req, 'student_portal');
});

app.get(['/parent', '/parent/', '/parents', '/parents/'], (req, res) => {
  return sendResponsive(res, req, 'parents_portal');
});

app.get(['/teacher', '/teacher/'], (req, res) => {
  return sendResponsive(res, req, 'teacher_admin_panel');
});

app.get(
  ['/super', '/super/', '/super-admin', '/super-admin/', '/superadmin', '/superadmin/', '/admin', '/admin/'],
  (req, res) => {
    return sendResponsive(res, req, 'super_teacher_principal_farooq_azam');
  }
);

app.get('/:file', (req, res, next) => {
  const file = req.params.file;
  if (PUBLIC_FILES.has(file)) {
    return res.sendFile(path.join(__dirname, file));
  }
  return next();
});

app.use((req, res) => {
  return sendResponsive(res, req, 'iqra_school_movement_public_website');
});

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`Iqra School Movement server running at http://${HOST}:${PORT}`);
  });
}

export default app;
