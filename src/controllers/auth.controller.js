import * as authService from '../services/auth.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.validated.body);
  return ApiResponse.send(res, 201, result, 'User registered successfully');
});

export const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.validated.body);
  return ApiResponse.send(res, 200, result, 'Login successful');
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getCurrentUser(req.user._id);
  return ApiResponse.send(res, 200, { user }, 'Authenticated user profile retrieved');
});
