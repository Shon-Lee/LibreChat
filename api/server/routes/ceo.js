const path = require('path');
const multer = require('multer');
const express = require('express');
const { logger } = require('@librechat/data-schemas');
const {
  createCeoHandlers,
  createCeoAdvisor,
  ceoUploadErrorHandler,
  CEO_MAX_UPLOAD_BYTES,
} = require('@librechat/api');
const { requireJwtAuth } = require('~/server/middleware');
const db = require('~/models');

const root = path.resolve(__dirname, '../../..');
const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CEO_MAX_UPLOAD_BYTES, files: 1 },
});
const handlers = createCeoHandlers({
  db,
  advisor: createCeoAdvisor({
    env: process.env,
    promptPath: path.join(root, 'config/ceo-os/quan-su-prompt.md'),
  }),
  uploadDir: process.env.CEO_OS_UPLOAD_DIR || path.join(root, 'uploads/ceo'),
  logger: { error: (message, meta) => logger.error(message, meta) },
});

router.use(requireJwtAuth);
router.get('/status', handlers('status'));
router.get('/companies', handlers('companies'));
router.post('/companies', handlers('companyCreate'));
router.patch('/companies/:companyId', handlers('companyPatch'));
router.get('/companies/:companyId/overview', handlers('overview'));
router.get('/companies/:companyId/threads', handlers('threads'));
router.post('/companies/:companyId/threads', handlers('threadCreate'));
router.get('/companies/:companyId/threads/:threadId', handlers('thread'));
router.post('/companies/:companyId/threads/:threadId/messages', handlers('message'));
router.get('/companies/:companyId/docs', handlers('docs'));
router.get('/companies/:companyId/docs/:docId', handlers('doc'));
router.post('/companies/:companyId/docs/:docId/lock', handlers('docLock'));
router.post('/companies/:companyId/docs/:docId/weekly', handlers('weekly'));
router.patch('/companies/:companyId/docs/:docId/targets/:targetId', handlers('targetPatch'));
router.patch('/companies/:companyId/docs/:docId/items/:itemId', handlers('itemPatch'));
router.post(
  '/companies/:companyId/files',
  upload.single('file'),
  ceoUploadErrorHandler,
  handlers('fileUpload'),
);
router.get('/companies/:companyId/files', handlers('files'));
router.get('/companies/:companyId/files/:fileId', handlers('file'));

module.exports = router;
