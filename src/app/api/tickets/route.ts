import { NextRequest, NextResponse } from 'next/server'
import { requireApiKey } from '@/lib/api-auth'
import { createServiceClient } from '@/lib/supabase/service'

export interface Ticket {
  id: string
  title: string
  description: string
  status: 'open' | 'in_progress' | 'closed'
  user_id: string
  assignee_id: string | null
  created_at: string
  updated_at: string
  creator?: {
    id: string
    email: string
  }
  assignee?: {
    id: string
    email: string
  } | null
}

/**
 * GET /api/tickets
 * List all tickets
 */
export async function GET(request: NextRequest) {
  // Validate API key
  const authError = requireApiKey(request)
  if (authError) return authError

  try {
    const supabase = createServiceClient()
    
    // Fetch tickets with creator and assignee info
    const { data: tickets, error: ticketsError } = await supabase
      .from('tickets')
      .select('*')
      .order('created_at', { ascending: false })

    if (ticketsError) {
      console.error('Error fetching tickets:', ticketsError)
      return NextResponse.json(
        { error: 'Failed to fetch tickets', details: ticketsError.message },
        { status: 500 }
      )
    }

    // Fetch user info for creators and assignees
    const userIds = new Set<string>()
    tickets?.forEach((ticket: any) => {
      if (ticket.user_id) userIds.add(ticket.user_id)
      if (ticket.assignee_id) userIds.add(ticket.assignee_id)
    })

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

    // Enrich tickets with creator and assignee info
    const enrichedTickets = tickets?.map((ticket: any) => ({
      ...ticket,
      creator: usersMap.get(ticket.user_id),
      assignee: ticket.assignee_id ? usersMap.get(ticket.assignee_id) || null : null,
    }))

    return NextResponse.json({ tickets: enrichedTickets || [] })
  } catch (error) {
    console.error('Unexpected error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/tickets
 * Create a new ticket
 */
export async function POST(request: NextRequest) {
  // Validate API key
  const authError = requireApiKey(request)
  if (authError) return authError

  try {
    const body = await request.json()
    const { title, description, status, user_id, assignee_id } = body

    // Validate required fields
    if (!title || !description) {
      return NextResponse.json(
        { error: 'Title and description are required' },
        { status: 400 }
      )
    }

    // Validate status if provided
    const validStatuses = ['open', 'in_progress', 'closed']
    const ticketStatus = status || 'open'
    if (!validStatuses.includes(ticketStatus)) {
      return NextResponse.json(
        { error: `Status must be one of: ${validStatuses.join(', ')}` },
        { status: 400 }
      )
    }

    // If user_id is not provided, we'll need to handle it
    // For API calls, you might want to use a service account user_id
    // or make user_id optional and use a default service user
    const serviceUserId = user_id || process.env.API_SERVICE_USER_ID

    if (!serviceUserId) {
      return NextResponse.json(
        {
          error:
            'user_id is required. Either provide it in the request body or set API_SERVICE_USER_ID environment variable.',
        },
        { status: 400 }
      )
    }

    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from('tickets')
      .insert([
        {
          title,
          description,
          status: ticketStatus,
          user_id: serviceUserId,
          assignee_id: assignee_id || null,
        },
      ])
      .select()
      .single()

    if (error) {
      console.error('Error creating ticket:', error)
      return NextResponse.json(
        { error: 'Failed to create ticket', details: error.message },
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

    return NextResponse.json({ ticket: enrichedTicket }, { status: 201 })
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
