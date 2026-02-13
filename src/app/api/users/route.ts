import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

/**
 * GET /api/users
 * List all users (for assignee selection)
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = createServiceClient()
    const { data: users, error } = await supabase.auth.admin.listUsers()

    if (error) {
      console.error('Error fetching users:', error)
      return NextResponse.json(
        { error: 'Failed to fetch users', details: error.message },
        { status: 500 }
      )
    }

    // Return simplified user info
    const userList = users?.users.map((user) => ({
      id: user.id,
      email: user.email || 'Unknown',
    })) || []

    return NextResponse.json({ users: userList })
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
