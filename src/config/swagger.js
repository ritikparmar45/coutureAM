export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Code To Couture — Order Management & Shopify Webhook API',
    version: '1.0.0',
    description:
      'Production-ready backend REST API featuring JWT authentication, server-side order total calculation, strict status transition rules, MongoDB-backed idempotency, tiered rate limiting, and HMAC-verified Shopify webhook ingestion with exponential backoff retries and dead-letter queue management.',
  },
  servers: [
    {
      url: 'http://localhost:5000',
      description: 'Local Development Server',
    },
    {
      url: 'https://your-service.onrender.com',
      description: 'Production Deployment (Replace with Render URL)',
    },
  ],
  tags: [
    { name: 'System', description: 'Health check and service metadata' },
    { name: 'Authentication', description: 'JWT registration, login, and profile' },
    { name: 'Orders', description: 'Order management CRUD with business rules and idempotency' },
    { name: 'Webhooks', description: 'Shopify webhook ingestion, monitoring, and DLQ replay' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter your JWT access token obtained from /api/v1/auth/login or /register',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          statusCode: { type: 'integer', example: 400 },
          code: { type: 'string', example: 'BAD_REQUEST' },
          message: { type: 'string', example: 'Validation failed' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', example: 'items.0.quantity' },
                message: { type: 'string', example: 'Quantity must be at least 1' },
              },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '6773f0a2b1c2d3e4f5000001' },
          name: { type: 'string', example: 'Aarav Mehta' },
          email: { type: 'string', example: 'aarav@example.com' },
          role: { type: 'string', enum: ['customer', 'admin'], example: 'customer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      OrderItemInput: {
        type: 'object',
        required: ['productName', 'quantity', 'unitPrice'],
        properties: {
          productName: { type: 'string', example: 'Embroidered Silk Kurta' },
          productId: { type: 'string', example: 'SKU-KR-101' },
          quantity: { type: 'integer', minimum: 1, example: 2 },
          unitPrice: { type: 'number', minimum: 0, example: 149.99 },
        },
      },
      OrderItem: {
        allOf: [
          { $ref: '#/components/schemas/OrderItemInput' },
          {
            type: 'object',
            properties: {
              lineTotal: { type: 'number', example: 299.98, description: 'Calculated server-side' },
            },
          },
        ],
      },
      Order: {
        type: 'object',
        properties: {
          _id: { type: 'string', example: '6773f0a2b1c2d3e4f5000099' },
          orderNumber: { type: 'string', example: 'CTC-20261231-A9F2C1' },
          userId: { type: 'string', nullable: true, example: '6773f0a2b1c2d3e4f5000001' },
          source: { type: 'string', enum: ['api', 'shopify_webhook'], example: 'api' },
          customerName: { type: 'string', example: 'Riya Kapoor' },
          customerEmail: { type: 'string', example: 'riya@example.com' },
          customerContact: {
            type: 'object',
            properties: {
              phone: { type: 'string', example: '+91-9876543210' },
              address: { type: 'string', example: '42 Linking Road, Mumbai' },
            },
          },
          items: { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
          totalAmount: { type: 'number', example: 299.98, description: 'Always calculated server-side' },
          status: { type: 'string', enum: ['pending', 'paid', 'shipped', 'cancelled'], example: 'pending' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
    },
    responses: {
      ValidationError: {
        description: 'Request validation failed (400)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      UnauthorizedError: {
        description: 'Missing, invalid, or expired JWT / HMAC signature (401)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      ForbiddenError: {
        description: 'Authenticated user lacks required permission (403)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      NotFoundError: {
        description: 'Requested resource does not exist (404)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      ConflictError: {
        description: 'Business rule violation, duplicate record, or idempotency conflict (409)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      RateLimitError: {
        description: 'Rate limit exceeded (429)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              success: false,
              statusCode: 429,
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many requests. Please try again later.',
              errors: [{ retryAfterSeconds: 900 }],
            },
          },
        },
      },
    },
  },
  paths: {
    '/api/v1/health': {
      get: {
        tags: ['System'],
        summary: 'Health check endpoint',
        description: 'Returns API health status, uptime, and MongoDB connection state.',
        responses: {
          200: {
            description: 'Service is healthy',
            content: {
              'application/json': {
                example: {
                  success: true,
                  statusCode: 200,
                  message: 'Service is healthy',
                  data: {
                    status: 'healthy',
                    service: 'code-to-couture-backend',
                    environment: 'production',
                    uptimeSeconds: 120,
                    database: { status: 'connected', readyState: 1 },
                  },
                },
              },
            },
          },
          503: { description: 'Service degraded (database disconnected)' },
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Register a new user',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                name: 'Aarav Mehta',
                email: 'aarav@example.com',
                password: 'StrongPassword123!',
              },
            },
          },
        },
        responses: {
          201: { description: 'User registered and JWT token issued' },
          400: { $ref: '#/components/responses/ValidationError' },
          409: { $ref: '#/components/responses/ConflictError' },
          429: { $ref: '#/components/responses/RateLimitError' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Authenticate and receive a JWT access token',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                email: 'aarav@example.com',
                password: 'StrongPassword123!',
              },
            },
          },
        },
        responses: {
          200: { description: 'Login successful' },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          429: { $ref: '#/components/responses/RateLimitError' },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Get authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Profile retrieved' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
        },
      },
    },
    '/api/v1/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Create a new order (supports Idempotency-Key)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            in: 'header',
            name: 'Idempotency-Key',
            required: false,
            schema: { type: 'string', maxLength: 255 },
            description: 'Optional unique key preventing duplicate orders on retries.',
            example: 'order-req-20261231-001',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                customerName: 'Riya Kapoor',
                customerEmail: 'riya@example.com',
                customerContact: { phone: '+91-9876543210', address: '42 Linking Road, Mumbai' },
                items: [
                  {
                    productName: 'Embroidered Silk Kurta',
                    productId: 'SKU-KR-101',
                    quantity: 2,
                    unitPrice: 149.99,
                  },
                ],
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Order created (or replayed idempotently with header Idempotent-Replayed: true)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Order' } } },
          },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          409: { $ref: '#/components/responses/ConflictError' },
          429: { $ref: '#/components/responses/RateLimitError' },
        },
      },
      get: {
        tags: ['Orders'],
        summary: 'List orders with pagination, email search, and status filtering',
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', minimum: 1, default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
          { in: 'query', name: 'email', schema: { type: 'string' }, description: 'Search by customer email' },
          { in: 'query', name: 'status', schema: { type: 'string', enum: ['pending', 'paid', 'shipped', 'cancelled'] } },
          { in: 'query', name: 'sortBy', schema: { type: 'string', enum: ['createdAt', 'updatedAt', 'totalAmount'], default: 'createdAt' } },
          { in: 'query', name: 'sortOrder', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
        ],
        responses: {
          200: { description: 'Paginated orders list returned' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
        },
      },
    },
    '/api/v1/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Get a single order by MongoDB ObjectId',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Order retrieved' },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
          404: { $ref: '#/components/responses/NotFoundError' },
        },
      },
      put: {
        tags: ['Orders'],
        summary: 'Update an order (enforces status transition & immutability rules)',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                status: 'paid',
                items: [
                  {
                    productName: 'Embroidered Silk Kurta',
                    productId: 'SKU-KR-101',
                    quantity: 3,
                    unitPrice: 149.99,
                  },
                ],
              },
            },
          },
        },
        responses: {
          200: { description: 'Order updated' },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
          404: { $ref: '#/components/responses/NotFoundError' },
          409: { $ref: '#/components/responses/ConflictError' },
          429: { $ref: '#/components/responses/RateLimitError' },
        },
      },
    },
    '/api/v1/orders/{id}/cancel': {
      patch: {
        tags: ['Orders'],
        summary: 'Cancel an order (cannot cancel shipped or already cancelled orders)',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'id', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Order cancelled' },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
          404: { $ref: '#/components/responses/NotFoundError' },
          409: { $ref: '#/components/responses/ConflictError' },
          429: { $ref: '#/components/responses/RateLimitError' },
        },
      },
    },
    '/api/v1/webhooks/shopify': {
      post: {
        tags: ['Webhooks'],
        summary: 'Receive a Shopify webhook event (HMAC-SHA256 verified)',
        parameters: [
          { in: 'header', name: 'X-Shopify-Hmac-SHA256', required: true, schema: { type: 'string' } },
          { in: 'header', name: 'X-Shopify-Topic', required: true, schema: { type: 'string', enum: ['orders/create', 'products/update'] } },
          { in: 'header', name: 'X-Shopify-Webhook-Id', required: true, schema: { type: 'string' } },
          { in: 'header', name: 'X-Shopify-Shop-Domain', required: false, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                id: 9876543210,
                email: 'buyer@couture.example',
                financial_status: 'paid',
                customer: { first_name: 'Neha', last_name: 'Sharma', email: 'buyer@couture.example' },
                line_items: [{ product_id: 112233, title: 'Handloom Dupatta', quantity: 1, price: '89.50' }],
              },
            },
          },
        },
        responses: {
          200: { description: 'Duplicate webhook acknowledged without reprocessing' },
          202: { description: 'Webhook persisted and queued for asynchronous processing' },
          400: { $ref: '#/components/responses/ValidationError' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
        },
      },
    },
    '/api/v1/webhooks/status': {
      get: {
        tags: ['Webhooks'],
        summary: 'Get webhook monitoring statistics (Admin only)',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Aggregated webhook metrics returned' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
        },
      },
    },
    '/api/v1/webhooks/events': {
      get: {
        tags: ['Webhooks'],
        summary: 'List webhook events for inspection (Admin only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { in: 'query', name: 'status', schema: { type: 'string', enum: ['received', 'queued', 'processing', 'completed', 'failed', 'dead_letter'] } },
          { in: 'query', name: 'topic', schema: { type: 'string', enum: ['orders/create', 'products/update'] } },
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: { description: 'Paginated webhook events list returned' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
        },
      },
    },
    '/api/v1/webhooks/events/{eventId}/retry': {
      post: {
        tags: ['Webhooks'],
        summary: 'Re-queue a dead-letter webhook event (Admin only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'eventId', required: true, schema: { type: 'string' } }],
        responses: {
          202: { description: 'Dead-letter event re-queued' },
          401: { $ref: '#/components/responses/UnauthorizedError' },
          403: { $ref: '#/components/responses/ForbiddenError' },
          404: { $ref: '#/components/responses/NotFoundError' },
        },
      },
    },
  },
};
