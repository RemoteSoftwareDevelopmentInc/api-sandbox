import { NextRequest, NextResponse } from 'next/server'
import { requireApiKey } from '@/lib/api-auth'
import { createServiceClient } from '@/lib/supabase/service'

/**
 * GET /api/tickets/[id]
 * Get a specific ticket by ID
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Validate API key
  const authError = requireApiKey(request)
  if (authError) return authError

  try {
    const { id } = await params
    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from('tickets')
      .select('*')
      .eq('id', id)
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Ticket not found' },
          { status: 404 }
        )
      }
      console.error('Error fetching ticket:', error)
      return NextResponse.json(
        { error: 'Failed to fetch ticket', details: error.message },
        { status: 500 }
      )
    }

    // Fetch creator and assignee info
    const userIds = new Set<string>()
    if (data.user_id) userIds.add(data.user_id)
    if (data.assignee_id) userIds.add(data.assignee_id)

    const usersMap = new Map<string, { id: string; email: string }>()
    if (userIds.size > 0) {
      const { data: users, error: usersError } = await supabase.auth.admin.listUsers()
      if (!usersError && users?.users) {
        users.users.forEach((user) => {
          if (userIds.has(user.id)) {
            usersMap.set(user.id, { id: user.id, email: user.email || 'Unknown' })
          }
        })
      }
    }

    const enrichedTicket = {
      ...data,
      creator: usersMap.get(data.user_id),
      assignee: data.assignee_id ? usersMap.get(data.assignee_id) || null : null,
    }

    return NextResponse.json({ ticket: enrichedTicket })
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/tickets/[id]
 * Update a ticket
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Validate API key
  const authError = requireApiKey(request)
  if (authError) return authError

  try {
    const { id } = await params
    const body = await request.json()
    const { title, description, status, assignee_id } = body

    // Validate that at least one field is provided
    if (!title && !description && !status && assignee_id === undefined) {
      return NextResponse.json(
        { error: 'At least one field (title, description, status, or assignee_id) must be provided' },
        { status: 400 }
      )
    }

    // Validate status if provided
    if (status) {
      const validStatuses = ['open', 'in_progress', 'closed']
      if (!validStatuses.includes(status)) {
        return NextResponse.json(
          { error: `Status must be one of: ${validStatuses.join(', ')}` },
          { status: 400 }
        )
      }
    }

    // Build update object with only provided fields
    const updateData: {
      title?: string
      description?: string
      status?: 'open' | 'in_progress' | 'closed'
      assignee_id?: string | null
      updated_at?: string
    } = {}

    if (title !== undefined) updateData.title = title
    if (description !== undefined) updateData.description = description
    if (status !== undefined) updateData.status = status
    if (assignee_id !== undefined) updateData.assignee_id = assignee_id || null
    updateData.updated_at = new Date().toISOString()

    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from('tickets')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Ticket not found' },
          { status: 404 }
        )
      }
      console.error('Error updating ticket:', error)
      return NextResponse.json(
        { error: 'Failed to update ticket', details: error.message },
        { status: 500 }
      )
    }

    // Fetch creator and assignee info
    const userIds = new Set<string>()
    if (data.user_id) userIds.add(data.user_id)
    if (data.assignee_id) userIds.add(data.assignee_id)

    const usersMap = new Map<string, { id: string; email: string }>()
    if (userIds.size > 0) {
      const { data: users, error: usersError } = await supabase.auth.admin.listUsers()
      if (!usersError && users?.users) {
        users.users.forEach((user) => {
          if (userIds.has(user.id)) {
            usersMap.set(user.id, { id: user.id, email: user.email || 'Unknown' })
          }
        })
      }
    }

    const enrichedTicket = {
      ...data,
      creator: usersMap.get(data.user_id),
      assignee: data.assignee_id ? usersMap.get(data.assignee_id) || null : null,
    }

    return NextResponse.json({ ticket: enrichedTicket })
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      )
    }
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/tickets/[id]
 * Delete a ticket
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Validate API key
  const authError = requireApiKey(request)
  if (authError) return authError

  try {
    const { id } = await params
    const supabase = createServiceClient()
    const { error } = await supabase.from('tickets').delete().eq('id', id)

    if (error) {
      console.error('Error deleting ticket:', error)
      return NextResponse.json(
        { error: 'Failed to delete ticket', details: error.message },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { message: 'Ticket deleted successfully' },
      { status: 200 }
    )
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
