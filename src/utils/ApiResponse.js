export class ApiResponse {
  constructor(statusCode, data = null, message = 'Success', meta = undefined) {
    this.success = statusCode >= 200 && statusCode < 400;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    if (meta !== undefined) {
      this.meta = meta;
    }
  }

  static send(res, statusCode, data = null, message = 'Success', meta = undefined) {
    return res.status(statusCode).json(new ApiResponse(statusCode, data, message, meta));
  }
}
