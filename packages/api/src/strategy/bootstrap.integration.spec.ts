import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createModels, createMethods } from '@librechat/data-schemas';
import { AccessRoleIds, ResourceType } from 'librechat-data-provider';
import { runStrategyBootstrap } from './bootstrapMain';
import { STRATEGY_AGENT_ID } from './tools/names';

it('runs the production bootstrap twice with zero document writes on rerun and exact ACL roles', async () => {
  const mongo = await MongoMemoryServer.create();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ceo-os-bootstrap-'));
  const directory = path.join(root, 'config/ceo-os');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(
    path.join(directory, 'librechat.yaml'),
    'version: 1.3.18\nendpoints:\n  agents:\n    capabilities: [web_search, context, tools, deferred_tools, ask_user_question]\n',
  );
  fs.writeFileSync(path.join(directory, 'quan-su-prompt.md'), 'Cố vấn chiến lược');
  const email = 'advisor@example.com';
  const env = {
    MONGO_URI: mongo.getUri(),
    ANTHROPIC_API_KEY: 'test-key',
    CEO_OS_AGENT_AUTHOR_EMAIL: email,
  };
  const writes: string[] = [];
  try {
    const models = createModels(mongoose);
    await mongoose.connect(mongo.getUri());
    const author = await models.User.create({
      name: 'Advisor',
      username: 'advisor',
      email,
      password: 'test-hash',
      provider: 'local',
    });
    await mongoose.disconnect();
    const first = await runStrategyBootstrap(root, env);
    expect(first).toMatchObject({ updated: true, grantsWritten: 2 });
    const mutations = new Set([
      'insertOne',
      'insertMany',
      'updateOne',
      'updateMany',
      'findOneAndUpdate',
      'deleteOne',
      'deleteMany',
      'bulkWrite',
      'replaceOne',
    ]);
    mongoose.set('debug', (collection, method) => {
      if (mutations.has(method)) writes.push(`${collection}.${method}`);
    });
    const second = await runStrategyBootstrap(root, env);
    mongoose.set('debug', false);
    expect(second).toEqual({ ...first, updated: false, grantsWritten: 0 });
    expect(writes).toEqual([]);
    await mongoose.connect(mongo.getUri());
    const methods = createMethods(mongoose);
    const agent = await methods.getAgent({ id: STRATEGY_AGENT_ID });
    expect(agent).not.toBeNull();
    const [grants, owner, viewer] = await Promise.all([
      methods.findEntriesByResource(ResourceType.AGENT, String(agent!._id)),
      methods.findRoleByIdentifier(AccessRoleIds.AGENT_OWNER),
      methods.findRoleByIdentifier(AccessRoleIds.AGENT_VIEWER),
    ]);
    expect(grants).toHaveLength(2);
    expect(grants.find((entry) => entry.principalType === 'public')).toMatchObject({
      permBits: 1,
      roleId: viewer!._id,
    });
    expect(grants.find((entry) => entry.principalType === 'user')).toMatchObject({
      principalId: author._id,
      permBits: 15,
      roleId: owner!._id,
    });
  } finally {
    mongoose.set('debug', false);
    await mongoose.disconnect();
    await mongo.stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 60000);
