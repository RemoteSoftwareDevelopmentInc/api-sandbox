import { NextRequest, NextResponse } from 'next/server'

/**
 * Validates API key from request headers
 * API key should be sent in the Authorization header as: Bearer <api-key>
 * or in the X-API-Key header
 */
export function validateApiKey(request: NextRequest): boolean {
  // Get API key from environment variable
  const validApiKey = process.env.API_KEY

  if (!validApiKey) {
    console.error('API_KEY environment variable is not set')
    return false
  }

  // Try Authorization header first (Bearer token)
  const authHeader = request.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    const apiKey = authHeader.substring(7)
    return apiKey === validApiKey
  }

  // Try X-API-Key header
  const apiKeyHeader = request.headers.get('x-api-key')
  if (apiKeyHeader) {
    return apiKeyHeader === validApiKey
  }

  return false
}

/**
 * Middleware function to protect API routes with API key authentication
 */
export function requireApiKey(request: NextRequest): NextResponse | null {
  if (!validateApiKey(request)) {
    return NextResponse.json(
      { error: 'Unauthorized. Valid API key required.' },
      { status: 401 }
    )
  }
  return null
}
