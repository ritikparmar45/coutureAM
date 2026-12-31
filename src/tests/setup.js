import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { webhookQueue } from '../services/webhookQueue.service.js';

let mongoServer;

export const setupTestDatabase = async () => {
  process.env.NODE_ENV = 'test';
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
};

export const clearTestDatabase = async () => {
  webhookQueue.stop();
  await webhookQueue.drain();
  const collections = mongoose.connection.collections;
  const tasks = Object.values(collections).map((collection) => collection.deleteMany({}));
  await Promise.all(tasks);
};

export const teardownTestDatabase = async () => {
  webhookQueue.stop();
  await webhookQueue.drain();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
};
