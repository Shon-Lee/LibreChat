const path = require('path');
const multer = require('multer');
const express = require('express');
const { logger } = require('@librechat/data-schemas');
const {
  CEO_DEMO_EMAIL,
  createCeoHandlers,
  createCeoAdvisor,
  createCeoAiClientFromEnv,
  createResearchClientFromEnv,
  researchTuningFromEnv,
  createMemoryResearchStore,
  ceoUploadErrorHandler,
  CEO_MAX_UPLOAD_BYTES,
  sanitizeUserForAuthResponse,
} = require('@librechat/api');
const { requireJwtAuth } = require('~/server/middleware');
const { setAuthTokens } = require('~/server/services/AuthService');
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
  ai: createCeoAiClientFromEnv(process.env),
  research: {
    client: createResearchClientFromEnv(process.env),
    store: createMemoryResearchStore(),
    tuning: researchTuningFromEnv(process.env),
  },
  uploadDir: process.env.CEO_OS_UPLOAD_DIR || path.join(root, 'uploads/ceo'),
  logger: { error: (message, meta) => logger.error(message, meta) },
});

function isDemoSessionEnabled(env = process.env) {
  return env.NODE_ENV !== 'production' && env.CEO_OS_AUTO_LOGIN === 'true';
}

router.post('/demo-session', async (req, res) => {
  if (!isDemoSessionEnabled(process.env)) {
    return res.status(404).json({ code: 'CEO_NOT_FOUND' });
  }
  try {
    const email = (process.env.CEO_OS_DEMO_EMAIL || CEO_DEMO_EMAIL).trim().toLowerCase();
    const user = await db.findUser(
      { email },
      '-password -__v -totpSecret -backupCodes -federatedTokens',
    );
    if (!user) {
      return res.status(404).json({ code: 'CEO_NOT_FOUND' });
    }
    const token = await setAuthTokens(user._id, res, null, req);
    return res.status(200).json({ token, user: sanitizeUserForAuthResponse(user) });
  } catch (err) {
    logger.error('[ceo] demo-session failed', err);
    return res.status(500).json({ code: 'CEO_INTERNAL' });
  }
});

router.get('/public/dossier/:token', handlers('publicDossier'));

router.use(requireJwtAuth);
router.get('/status', handlers('status'));
router.get('/mcp', handlers('mcpManifest'));
router.get('/companies', handlers('companies'));
router.post('/companies', handlers('companyCreate'));
router.patch('/companies/:companyId', handlers('companyPatch'));
router.get('/companies/:companyId/overview', handlers('overview'));
router.get('/companies/:companyId/threads', handlers('threads'));
router.post('/companies/:companyId/threads', handlers('threadCreate'));
router.get('/companies/:companyId/threads/:threadId', handlers('thread'));
router.post('/companies/:companyId/threads/:threadId/messages', handlers('message'));
router.post('/companies/:companyId/threads/:threadId/messages/stream', handlers('messageStream'));
router.get('/companies/:companyId/docs', handlers('docs'));
router.get('/companies/:companyId/docs/:docId', handlers('doc'));
router.post('/companies/:companyId/docs/:docId/lock', handlers('docLock'));
router.post('/companies/:companyId/docs/:docId/share', handlers('docShare'));
router.post('/companies/:companyId/docs/:docId/weekly', handlers('weekly'));
router.patch('/companies/:companyId/docs/:docId/lean', handlers('leanPatch'));
router.patch('/companies/:companyId/docs/:docId/actuals', handlers('actualsPatch'));
router.patch('/companies/:companyId/docs/:docId/targets/:targetId', handlers('targetPatch'));
router.patch('/companies/:companyId/docs/:docId/blocks', handlers('blocksPatch'));
router.patch('/companies/:companyId/docs/:docId/flows', handlers('flowsPatch'));
router.post('/companies/:companyId/fast-onboard', handlers('fastOnboard'));
router.post('/companies/:companyId/docs/:docId/items', handlers('itemCreate'));
router.post('/companies/:companyId/docs/:docId/items/accept-all', handlers('itemsAcceptAll'));
router.patch('/companies/:companyId/docs/:docId/items/:itemId', handlers('itemPatch'));
router.post(
  '/companies/:companyId/files',
  upload.single('file'),
  ceoUploadErrorHandler,
  handlers('fileUpload'),
);
router.get('/companies/:companyId/files', handlers('files'));
router.get('/companies/:companyId/files/:fileId', handlers('file'));
router.get('/companies/:companyId/aop', handlers('aopGet'));
router.post('/companies/:companyId/aop', handlers('aopSave'));
router.post('/companies/:companyId/aop/ingest', handlers('aopIngest'));
router.post('/companies/:companyId/aop/override', handlers('aopOverride'));
router.post('/companies/:companyId/aop/understand', handlers('aopUnderstand'));
router.post('/companies/:companyId/aop/advise', handlers('aopAdvise'));
router.post('/companies/:companyId/aop/research', handlers('aopResearch'));
router.get('/companies/:companyId/aop/research/:jobId', handlers('aopResearchGet'));
router.get('/company/:companyId/graph', handlers('aopGet'));
router.post('/company/:companyId/ingest', handlers('aopIngest'));
router.post('/company/:companyId/override', handlers('aopOverride'));
router.post('/company/:companyId/understand', handlers('aopUnderstand'));
router.post('/company/:companyId/advise', handlers('aopAdvise'));

router.isDemoSessionEnabled = isDemoSessionEnabled;

module.exports = router;
