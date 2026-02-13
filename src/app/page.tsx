'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import styles from './page.module.css'

interface User {
  id: string
  email: string
}

interface Ticket {
  id: string
  title: string
  description: string
  status: 'open' | 'in_progress' | 'closed'
  user_id: string
  assignee_id: string | null
  created_at: string
  creator?: User
  assignee?: User | null
}

export default function Home() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingTicket, setEditingTicket] = useState<Ticket | null>(null)
  const [formData, setFormData] = useState<{
    title: string
    description: string
    status: 'open' | 'in_progress' | 'closed'
    assignee_id: string | null
  }>({ 
    title: '', 
    description: '', 
    status: 'open',
    assignee_id: null
  })
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    const initialize = async () => {
      const userList = await loadUsers()
      await loadTickets(userList)
    }
    initialize()
  }, [])

  // Set up Realtime subscription for live updates
  useEffect(() => {
    if (!supabase) return

    // Helper function to enrich a ticket with user info
    const enrichTicketWithUsers = async (ticket: any): Promise<Ticket> => {
      // Get current users from state
      let currentUsers = users
      
      // Build users map
      const userIds = new Set<string>()
      if (ticket.user_id) userIds.add(ticket.user_id)
      if (ticket.assignee_id) userIds.add(ticket.assignee_id)
      
      // Check if we need to fetch users
      const usersMap = new Map(currentUsers.map((u: User) => [u.id, u]))
      const needsUserFetch = Array.from(userIds).some(id => !usersMap.has(id))
      
      if (needsUserFetch) {
        // Fetch users if we don't have them
        try {
          const response = await fetch('/api/users')
          if (response.ok) {
            const { users: userList } = await response.json()
            currentUsers = userList || []
            setUsers(currentUsers)
          }
        } catch (error) {
          console.error('Error fetching users for enrichment:', error)
        }
      }
      
      const finalUsersMap = new Map(currentUsers.map((u: User) => [u.id, u]))
      return {
        ...ticket,
        creator: ticket.user_id ? finalUsersMap.get(ticket.user_id) : undefined,
        assignee: ticket.assignee_id ? finalUsersMap.get(ticket.assignee_id) || null : null,
      }
    }

    const channel = supabase
      .channel('tickets-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'tickets',
        },
        async (payload) => {
          // When a new ticket is inserted, fetch it with user info
          const newTicket = payload.new as any
          const enrichedTicket = await enrichTicketWithUsers(newTicket)
          setTickets((prev) => {
            // Insert in correct position to maintain sort order (newest first)
            const newTickets = [enrichedTicket, ...prev]
            return newTickets.sort((a, b) => 
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            )
          })
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tickets',
        },
        async (payload) => {
          // When a ticket is updated, enrich it and update in state
          const updatedTicket = payload.new as any
          const enrichedTicket = await enrichTicketWithUsers(updatedTicket)
          setTickets((prev) =>
            prev.map((ticket) =>
              ticket.id === enrichedTicket.id ? enrichedTicket : ticket
            )
          )
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'tickets',
        },
        (payload) => {
          // When a ticket is deleted, remove it from state
          const deletedTicketId = payload.old.id
          setTickets((prev) => prev.filter((ticket) => ticket.id !== deletedTicketId))
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [supabase, users])

  const loadUsers = async () => {
    try {
      const response = await fetch('/api/users')
      if (!response.ok) throw new Error('Failed to fetch users')
      const { users: userList } = await response.json()
      setUsers(userList || [])
      return userList || []
    } catch (error) {
      console.error('Error loading users:', error)
      return []
    }
  }

  const loadTickets = async (userList?: User[]) => {
    try {
      // Use provided userList or fetch from state
      const userListToUse = userList || users
      const usersMap = new Map(userListToUse.map((u: User) => [u.id, u]))

      const { data, error } = await supabase
        .from('tickets')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error

      // Enrich tickets with creator and assignee info
      const enrichedTickets = (data || []).map((ticket: any) => ({
        ...ticket,
        creator: ticket.user_id ? usersMap.get(ticket.user_id) : undefined,
        assignee: ticket.assignee_id ? usersMap.get(ticket.assignee_id) || null : null,
      }))

      setTickets(enrichedTickets)
    } catch (error) {
      console.error('Error loading tickets:', error)
    } finally {
      setLoading(false)
    }
  }

  // Poll for tickets - ensures API-created tickets appear even if Realtime misses them
  const loadTicketsRef = useRef(loadTickets)
  loadTicketsRef.current = loadTickets
  useEffect(() => {
    const poll = () => loadTicketsRef.current()
    const pollInterval = 2000 // 2 seconds for responsive updates
    const interval = setInterval(poll, pollInterval)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') poll()
    }
    window.addEventListener('visibilitychange', handleVisibility)
    return () => {
      clearInterval(interval)
      window.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        alert('You must be logged in to create tickets')
        return
      }

      if (editingTicket) {
        const updateData: any = {
          title: formData.title,
          description: formData.description,
          status: formData.status,
        }
        if (formData.assignee_id !== undefined) {
          updateData.assignee_id = formData.assignee_id || null
        }
        const { error } = await supabase
          .from('tickets')
          .update(updateData)
          .eq('id', editingTicket.id)

        if (error) throw error
      } else {
        const { error } = await supabase
          .from('tickets')
          .insert([{ 
            ...formData, 
            user_id: user.id,
            assignee_id: formData.assignee_id || null
          }])

        if (error) throw error
      }

      setShowForm(false)
      setEditingTicket(null)
      setFormData({ title: '', description: '', status: 'open', assignee_id: null })
      // No need to reload - Realtime subscription will handle the update
    } catch (error) {
      console.error('Error saving ticket:', error)
      alert('Error saving ticket. Please try again.')
    }
  }

  const handleEdit = (ticket: Ticket) => {
    setEditingTicket(ticket)
    setFormData({
      title: ticket.title,
      description: ticket.description,
      status: ticket.status as 'open' | 'in_progress' | 'closed',
      assignee_id: ticket.assignee_id || null,
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this ticket?')) return

    try {
      const { error } = await supabase.from('tickets').delete().eq('id', id)
      if (error) throw error
      // No need to reload - Realtime subscription will handle the deletion
    } catch (error) {
      console.error('Error deleting ticket:', error)
      alert('Error deleting ticket. Please try again.')
    }
  }

  const cancelForm = () => {
    setShowForm(false)
    setEditingTicket(null)
    setFormData({ title: '', description: '', status: 'open', assignee_id: null })
  }

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Loading tickets...</div>
      </div>
    )
  }

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1>Ticket Manager</h1>
        <button onClick={handleLogout} className={styles.logoutButton}>
          Logout
        </button>
      </header>

      <div className={styles.content}>
        {!showForm ? (
          <>
            <button onClick={() => setShowForm(true)} className={styles.addButton}>
              + New Ticket
            </button>

            <div className={styles.ticketsGrid}>
              {tickets.length === 0 ? (
                <div className={styles.emptyState}>No tickets yet. Create your first ticket!</div>
              ) : (
                tickets.map((ticket) => (
                  <div key={ticket.id} className={styles.ticketCard}>
                    <div className={styles.ticketHeader}>
                      <h3>{ticket.title}</h3>
                      <span className={`${styles.status} ${styles[ticket.status]}`}>
                        {ticket.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className={styles.description}>{ticket.description}</p>
                    <div className={styles.ticketMeta}>
                      {ticket.creator && (
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Created by:</span>
                          <span className={styles.metaValue}>{ticket.creator.email}</span>
                        </div>
                      )}
                      {ticket.assignee ? (
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Assigned to:</span>
                          <span className={styles.metaValue}>{ticket.assignee.email}</span>
                        </div>
                      ) : (
                        <div className={styles.metaItem}>
                          <span className={styles.metaLabel}>Assigned to:</span>
                          <span className={styles.metaValueUnassigned}>Unassigned</span>
                        </div>
                      )}
                    </div>
                    <div className={styles.ticketFooter}>
                      <span className={styles.date}>
                        {new Date(ticket.created_at).toLocaleDateString()}
                      </span>
                      <div className={styles.actions}>
                        <button
                          onClick={() => handleEdit(ticket)}
                          className={styles.editButton}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(ticket.id)}
                          className={styles.deleteButton}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className={styles.formCard}>
            <h2>{editingTicket ? 'Edit Ticket' : 'New Ticket'}</h2>
            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.field}>
                <label htmlFor="title">Title</label>
                <input
                  id="title"
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                  placeholder="Ticket title"
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  required
                  placeholder="Ticket description"
                  rows={4}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="status">Status</label>
                <select
                  id="status"
                  value={formData.status}
                  onChange={(e) =>
                    setFormData({ ...formData, status: e.target.value as Ticket['status'] })
                  }
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div className={styles.field}>
                <label htmlFor="assignee">Assignee</label>
                <select
                  id="assignee"
                  value={formData.assignee_id || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, assignee_id: e.target.value || null })
                  }
                >
                  <option value="">Unassigned</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formActions}>
                <button type="submit" className={styles.saveButton}>
                  {editingTicket ? 'Update' : 'Create'} Ticket
                </button>
                <button type="button" onClick={cancelForm} className={styles.cancelButton}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
