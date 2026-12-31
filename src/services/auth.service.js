import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

const signAccessToken = (user) =>
  jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );

export const registerUser = async ({ name, email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail });

  if (existingUser) {
    throw ApiError.conflict('An account with this email already exists.', [], 'EMAIL_ALREADY_EXISTS');
  }

  const user = await User.create({
    name,
    email: normalizedEmail,
    password,
    role: 'customer',
  });

  const token = signAccessToken(user);

  return {
    user: user.toJSON(),
    token,
  };
};

export const loginUser = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+password');

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  const token = signAccessToken(user);

  return {
    user: user.toJSON(),
    token,
  };
};

export const getCurrentUser = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found.');
  }
  return user.toJSON();
};

/**
 * Seeds a default admin user ONLY when both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD
 * are explicitly provided through environment variables. Never uses hardcoded credentials.
 */
export const seedDefaultAdmin = async () => {
  const { name, email, password } = config.seedAdmin;
  if (!email || !password) {
    return null;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return existing;
  }

  const admin = await User.create({
    name: name || 'System Admin',
    email: normalizedEmail,
    password,
    role: 'admin',
  });

  if (!config.isTest) {
    console.log(`[auth] Seeded initial admin user: ${normalizedEmail}`);
  }

  return admin;
};
