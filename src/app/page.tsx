'use client'

import { useEffect, useState } from 'react'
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
      loadTickets(users)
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
      loadTickets(users)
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
