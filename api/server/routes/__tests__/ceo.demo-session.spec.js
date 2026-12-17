const express = require('express');
const request = require('supertest');

const mockFindUser = jest.fn();
const mockSetAuthTokens = jest.fn();

jest.mock('@librechat/data-schemas', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

jest.mock('@librechat/api', () => ({
  CEO_DEMO_EMAIL: 'demo@ceo-os.local',
  CEO_MAX_UPLOAD_BYTES: 10 * 1024 * 1024,
  createCeoHandlers: () => () => (_req, res) => res.status(200).json({ ok: true }),
  createCeoAdvisor: () => ({}),
  createCeoAiClientFromEnv: () => ({}),
  createResearchClientFromEnv: () => ({}),
  researchTuningFromEnv: () => ({}),
  createMemoryResearchStore: () => ({}),
  ceoUploadErrorHandler: (_err, _req, _res, next) => next(),
  sanitizeUserForAuthResponse: (u) => ({ id: u._id, email: u.email }),
}));

jest.mock('~/server/middleware', () => ({
  requireJwtAuth: (_req, res) => res.status(401).json({ message: 'Unauthorized' }),
}));

jest.mock('~/server/services/AuthService', () => ({
  setAuthTokens: (...args) => mockSetAuthTokens(...args),
}));

jest.mock('~/models', () => ({
  findUser: (...args) => mockFindUser(...args),
}));

const ceoRouter = require('../ceo');

describe('POST /api/ceo/demo-session security gate', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAutoLogin = process.env.CEO_OS_AUTO_LOGIN;

  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/ceo', ceoRouter);
  });

  beforeEach(() => {
    mockFindUser.mockReset();
    mockSetAuthTokens.mockReset();
    delete process.env.CEO_OS_AUTO_LOGIN;
  });

  afterAll(() => {
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
    if (prevAutoLogin === undefined) {
      delete process.env.CEO_OS_AUTO_LOGIN;
    } else {
      process.env.CEO_OS_AUTO_LOGIN = prevAutoLogin;
    }
  });

  it('returns 404 in production even if CEO_OS_AUTO_LOGIN is true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.CEO_OS_AUTO_LOGIN = 'true';

    const res = await request(app).post('/api/ceo/demo-session').expect(404);
    expect(res.body).toEqual({ code: 'CEO_NOT_FOUND' });
    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it('returns 404 by default outside production when CEO_OS_AUTO_LOGIN is unset or false', async () => {
    process.env.NODE_ENV = 'development';
    await request(app).post('/api/ceo/demo-session').expect(404);

    process.env.CEO_OS_AUTO_LOGIN = 'false';
    await request(app).post('/api/ceo/demo-session').expect(404);

    delete process.env.NODE_ENV;
    delete process.env.CEO_OS_AUTO_LOGIN;
    await request(app).post('/api/ceo/demo-session').expect(404);
    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it('issues a demo token only when explicitly opted in outside production', async () => {
    process.env.NODE_ENV = 'development';
    process.env.CEO_OS_AUTO_LOGIN = 'true';
    mockFindUser.mockResolvedValue({ _id: 'a'.repeat(24), email: 'demo@ceo-os.local' });
    mockSetAuthTokens.mockResolvedValue('dev-jwt-token');

    const res = await request(app).post('/api/ceo/demo-session').expect(200);
    expect(res.body).toEqual({
      token: 'dev-jwt-token',
      user: { id: 'a'.repeat(24), email: 'demo@ceo-os.local' },
    });
    expect(mockFindUser).toHaveBeenCalledTimes(1);
    expect(mockSetAuthTokens).toHaveBeenCalledTimes(1);
  });
});
