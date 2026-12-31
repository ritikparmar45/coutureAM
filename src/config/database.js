import mongoose from 'mongoose';
import { config } from './env.js';

export const connectDatabase = async (uri = config.mongoUri) => {
  if (!uri) {
    throw new Error('MongoDB connection URI is not configured.');
  }

  mongoose.set('strictQuery', true);

  const connection = await mongoose.connect(uri, {
    autoIndex: !config.isProduction,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  if (!config.isTest) {
    console.log(`[database] Connected to MongoDB: ${connection.connection.host}/${connection.connection.name}`);
  }

  return connection;
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    if (!config.isTest) {
      console.log('[database] MongoDB connection closed.');
    }
  }
};

export const getDatabaseHealth = () => {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    status: states[mongoose.connection.readyState] || 'unknown',
    readyState: mongoose.connection.readyState,
  };
};
