import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  createSupabaseClient,
  getGuestShortCode,
  getSupabaseConfig,
  type Guest,
  type GuestSide,
  saveSupabaseConfig,
  SUPABASE_SQL_SCHEMA,
} from '../lib/supabase'
import './AdminPage.css'

export default function AdminPage() {
  const [guests, setGuests] = useState<Guest[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Form state: Tên người mời + khách của cô dâu hay chú rể
  const [name, setName] = useState('')
  const [side, setSide] = useState<GuestSide>('groom')
  const [editingId, setEditingId] = useState<string | null>(null)

  // Filter & search
  const [filterSide, setFilterSide] = useState<'all' | GuestSide>('all')
  const [filterInvited, setFilterInvited] = useState<'all' | 'invited' | 'uninvited'>('all')
  const [search, setSearch] = useState('')
  const [togglingId, setTogglingId] = useState<string | null>(null)

  // Supabase connection config (supports .env or UI setup)
  const initialCfg = getSupabaseConfig()
  const [supabaseUrl, setSupabaseUrl] = useState(initialCfg.url)
  const [supabaseKey, setSupabaseKey] = useState(initialCfg.anonKey)
  const [showConfig, setShowConfig] = useState(!initialCfg.isConfigured)
  const [showSql, setShowSql] = useState(false)

  useEffect(() => {
    const vp = document.getElementById('viewport')
    const prevContent = vp?.getAttribute('content')
    if (vp) {
      vp.setAttribute('content', 'width=device-width, initial-scale=1')
    }
    return () => {
      if (vp && prevContent) {
        vp.setAttribute('content', prevContent)
      }
    }
  }, [])

  const fetchGuests = async () => {
    const client = createSupabaseClient()
    if (!client) {
      setShowConfig(true)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: dbErr } = await client
      .from('guests')
      .select('*')
      .order('created_at', { ascending: true })

    setLoading(false)
    if (dbErr) {
      setError(`Lỗi tải danh sách từ Supabase: ${dbErr.message}`)
      if (dbErr.message.includes('relation') || dbErr.code === '42P01') {
        setShowSql(true)
      }
      return
    }
    setGuests((data as Guest[]) || [])
  }

  useEffect(() => {
    if (initialCfg.isConfigured) {
      fetchGuests()
    }
  }, [])

  const handleSaveConfig = (e: FormEvent) => {
    e.preventDefault()
    saveSupabaseConfig(supabaseUrl, supabaseKey)
    setShowConfig(false)
    setNotice('Đã lưu cấu hình kết nối Supabase.')
    fetchGuests()
  }

  const resetForm = () => {
    setName('')
    setSide('groom')
    setEditingId(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const names = name
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)

    if (names.length === 0) {
      setError('Vui lòng nhập ít nhất 1 tên người mời.')
      return
    }

    const client = createSupabaseClient()
    if (!client) {
      setError('Vui lòng cấu hình Supabase URL và Anon Key trước khi lưu.')
      setShowConfig(true)
      return
    }

    setSaving(true)
    setError(null)
    setNotice(null)

    if (editingId) {
      const updatedName = names[0]
      const { data, error: updateErr } = await client
        .from('guests')
        .update({ name: updatedName, side })
        .eq('id', editingId)
        .select()
        .single()

      setSaving(false)
      if (updateErr) {
        setError(`Không thể cập nhật: ${updateErr.message}`)
        return
      }
      setGuests((prev) => prev.map((g) => (g.id === editingId ? (data as Guest) : g)))
      setNotice(`Đã cập nhật khách mời "${updatedName}".`)
      resetForm()
    } else {
      const rows = names.map((guestName) => ({ name: guestName, side }))
      const { data, error: insertErr } = await client
        .from('guests')
        .insert(rows)
        .select()

      setSaving(false)
      if (insertErr) {
        setError(`Không thể thêm khách mời: ${insertErr.message}`)
        if (insertErr.message.includes('relation') || insertErr.code === '42P01') {
          setShowSql(true)
        }
        return
      }
      const inserted = (data as Guest[]) || []
      setGuests((prev) => [...prev, ...inserted])
      setNotice(
        names.length === 1
          ? `Đã thêm khách mời "${names[0]}".`
          : `Đã thêm ${names.length} khách mời vào danh sách.`
      )
      resetForm()
    }
  }

  const handleEdit = (guest: Guest) => {
    setEditingId(guest.id)
    setName(guest.name)
    setSide(guest.side)
    setError(null)
    setNotice(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDelete = async (guest: Guest) => {
    if (!window.confirm(`Bạn có chắc muốn xóa "${guest.name}" khỏi danh sách?`)) {
      return
    }
    const client = createSupabaseClient()
    if (!client) return

    setError(null)
    setNotice(null)
    const { error: delErr } = await client.from('guests').delete().eq('id', guest.id)
    if (delErr) {
      setError(`Không thể xóa: ${delErr.message}`)
      return
    }
    setGuests((prev) => prev.filter((g) => g.id !== guest.id))
    if (editingId === guest.id) {
      resetForm()
    }
    setNotice(`Đã xóa "${guest.name}".`)
  }

  const handleToggleInvited = async (guest: Guest) => {
    const client = createSupabaseClient()
    if (!client) {
      setError('Vui lòng cấu hình Supabase URL và Anon Key trước.')
      setShowConfig(true)
      return
    }

    const nextInvited = !guest.is_invited
    setTogglingId(guest.id)
    setError(null)
    setNotice(null)

    // Optimistic update
    setGuests((prev) =>
      prev.map((g) => (g.id === guest.id ? { ...g, is_invited: nextInvited } : g))
    )

    const { error: updateErr } = await client
      .from('guests')
      .update({ is_invited: nextInvited })
      .eq('id', guest.id)

    setTogglingId(null)
    if (updateErr) {
      // Revert on failure
      setGuests((prev) =>
        prev.map((g) => (g.id === guest.id ? { ...g, is_invited: guest.is_invited } : g))
      )
      if (updateErr.message.includes('is_invited')) {
        setError(
          'Bảng guests trên Supabase chưa có cột is_invited. Hãy chạy câu lệnh SQL bên dưới trong Supabase SQL Editor rồi thử lại.'
        )
        setShowSql(true)
      } else {
        setError(`Không thể cập nhật trạng thái mời: ${updateErr.message}`)
      }
      return
    }

    setNotice(
      nextInvited
        ? `Đã đánh dấu "${guest.name}" là đã mời.`
        : `Đã bỏ đánh dấu mời của "${guest.name}".`
    )
  }

  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '')

  const handleCopyInviteLink = (guest: Guest) => {
    const shortCode = getGuestShortCode(guest.id)
    const url = `${window.location.origin}${basePath}/?c=${shortCode}`
    navigator.clipboard.writeText(url)
    setNotice(`Đã sao chép link thiệp mời cho "${guest.name}": ${url}`)
  }

  const filteredGuests = useMemo(() => {
    const q = search.trim().toLowerCase()
    return guests.filter((g) => {
      if (filterSide !== 'all' && g.side !== filterSide) return false
      if (filterInvited === 'invited' && !g.is_invited) return false
      if (filterInvited === 'uninvited' && g.is_invited) return false
      if (q && !g.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [guests, filterSide, filterInvited, search])

  const counts = useMemo(() => {
    const groom = guests.filter((g) => g.side === 'groom').length
    const bride = guests.filter((g) => g.side === 'bride').length
    const scoped = filterSide === 'all' ? guests : guests.filter((g) => g.side === filterSide)
    const invited = scoped.filter((g) => Boolean(g.is_invited)).length
    const uninvited = scoped.length - invited
    return { total: guests.length, groom, bride, invited, uninvited }
  }, [guests, filterSide])

  return (
    <div className="admin-page">
      <div className="admin-container">
        <div className="admin-header">
          <div className="admin-title-group">
            <h1>Quản lý Danh sách Khách mời</h1>
            <p>Quang Trung &amp; Thu Hằng • 19.12.2026</p>
          </div>
          <div className="admin-header-actions">
            {/* <button
              type="button"
              className="admin-outline-btn"
              onClick={() => setShowSql((v) => !v)}
            >
              SQL Tạo Bảng
            </button>
            <button
              type="button"
              className="admin-outline-btn"
              onClick={() => setShowConfig((v) => !v)}
            >
              Cấu hình Supabase
            </button> */}
            <Link to="/" className="admin-link-btn">
              ← Xem Thiệp Cưới
            </Link>
          </div>
        </div>

        {showConfig && (
          <div className="admin-card">
            <div className="admin-card-title">
              <span>Kết nối Supabase Database</span>
            </div>
            <p style={{ fontSize: '13px', color: '#6b7455', marginTop: 0, marginBottom: '12px' }}>
              Bạn có thể khai báo <code>VITE_SUPABASE_URL</code> và{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> trong file <code>.env</code> hoặc điền trực tiếp
              dưới đây:
            </p>
            <form className="admin-config-grid" onSubmit={handleSaveConfig}>
              <div className="admin-field">
                <label htmlFor="sb-url">Supabase Project URL</label>
                <input
                  id="sb-url"
                  className="admin-input"
                  type="url"
                  placeholder="https://xxxx.supabase.co"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
                  required
                />
              </div>
              <div className="admin-field">
                <label htmlFor="sb-key">Supabase Anon / Public Key</label>
                <input
                  id="sb-key"
                  className="admin-input"
                  type="text"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                  value={supabaseKey}
                  onChange={(e) => setSupabaseKey(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="admin-submit-btn">
                Kết nối
              </button>
            </form>
          </div>
        )}

        {showSql && (
          <div className="admin-card">
            <div className="admin-card-title">
              <span>SQL khởi tạo bảng `guests` trên Supabase</span>
              <button
                type="button"
                className="admin-action-btn"
                onClick={() => {
                  navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA)
                  setNotice('Đã sao chép câu lệnh SQL.')
                }}
              >
                Sao chép SQL
              </button>
            </div>
            <p style={{ fontSize: '13px', color: '#6b7455', margin: 0 }}>
              Chạy đoạn SQL sau trong mục <strong>SQL Editor</strong> trên Supabase Dashboard:
            </p>
            <pre className="admin-sql-pre">{SUPABASE_SQL_SCHEMA}</pre>
          </div>
        )}

        {error && <div className="admin-alert error">{error}</div>}
        {notice && <div className="admin-alert success">{notice}</div>}

        {/* Form Thêm / Sửa người mời */}
        <div className="admin-card">
          <div className="admin-card-title">
            <span>{editingId ? 'Chỉnh sửa thông tin khách mời' : 'Thêm khách mời mới'}</span>
          </div>
          <form className="admin-form" onSubmit={handleSubmit}>
            <div className="admin-field">
              <label htmlFor="guest-name">
                Tên người mời{' '}
                {!editingId && (
                  <span className="admin-field-hint">(mỗi dòng 1 người để thêm nhiều người)</span>
                )}
              </label>
              <textarea
                id="guest-name"
                className="admin-textarea"
                rows={editingId ? 2 : 4}
                placeholder={
                  editingId
                    ? 'Nhập tên người mời...'
                    : 'Nhập tên người mời, xuống dòng để thêm nhiều người:\nAnh Minh\nChị Lan\nVợ chồng Bạn Tuấn'
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="guest-side">Khách của</label>
              <select
                id="guest-side"
                className="admin-select"
                value={side}
                onChange={(e) => setSide(e.target.value as GuestSide)}
              >
                <option value="groom">Khách của Chú rể</option>
                <option value="bride">Khách của Cô dâu</option>
              </select>
            </div>

            <div className="admin-form-buttons">
              <button type="submit" className="admin-submit-btn" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu'}
              </button>
              {editingId && (
                <button type="button" className="admin-cancel-btn" onClick={resetForm}>
                  Hủy
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Danh sách khách mời */}
        <div className="admin-card">
          <div className="admin-toolbar">
            <div className="admin-tabs">
              <button
                type="button"
                className={`admin-tab${filterSide === 'all' ? ' active' : ''}`}
                onClick={() => setFilterSide('all')}
              >
                Tất cả ({counts.total})
              </button>
              <button
                type="button"
                className={`admin-tab${filterSide === 'groom' ? ' active' : ''}`}
                onClick={() => setFilterSide('groom')}
              >
                Khách Chú rể ({counts.groom})
              </button>
              <button
                type="button"
                className={`admin-tab${filterSide === 'bride' ? ' active' : ''}`}
                onClick={() => setFilterSide('bride')}
              >
                Khách Cô dâu ({counts.bride})
              </button>
            </div>

            <input
              type="search"
              className="admin-search"
              placeholder="Tìm theo tên người mời..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="admin-subtoolbar">
            <div className="admin-tabs">
              <button
                type="button"
                className={`admin-tab small${filterInvited === 'all' ? ' active' : ''}`}
                onClick={() => setFilterInvited('all')}
              >
                Tất cả trạng thái ({counts.invited + counts.uninvited})
              </button>
              <button
                type="button"
                className={`admin-tab small${filterInvited === 'uninvited' ? ' active' : ''}`}
                onClick={() => setFilterInvited('uninvited')}
              >
                Chưa mời ({counts.uninvited})
              </button>
              <button
                type="button"
                className={`admin-tab small${filterInvited === 'invited' ? ' active' : ''}`}
                onClick={() => setFilterInvited('invited')}
              >
                Đã mời ({counts.invited})
              </button>
            </div>
          </div>

          <div className="admin-table-wrap">
            {loading ? (
              <div className="admin-empty">Đang tải danh sách khách mời...</div>
            ) : filteredGuests.length === 0 ? (
              <div className="admin-empty">
                {guests.length === 0
                  ? 'Chưa có khách mời nào trong danh sách. Hãy thêm khách mời ở biểu mẫu bên trên!'
                  : 'Không có khách mời nào phù hợp với bộ lọc hiện tại.'}
              </div>
            ) : (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th style={{ width: '52px' }}>STT</th>
                    <th style={{ width: '90px' }}>Mã link</th>
                    <th>Tên người mời</th>
                    <th style={{ width: '155px' }}>Khách của</th>
                    <th style={{ width: '125px' }}>Trạng thái</th>
                    <th style={{ width: '215px', textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGuests.map((guest, idx) => {
                    const shortCode = getGuestShortCode(guest.id)
                    const isInvited = Boolean(guest.is_invited)
                    return (
                      <tr key={guest.id} className={isInvited ? 'row-invited' : undefined}>
                        <td>{idx + 1}</td>
                        <td>
                          <code>?c={shortCode}</code>
                        </td>
                        <td style={{ fontWeight: 600 }}>{guest.name}</td>
                        <td>
                          <span className={`side-badge ${guest.side}`}>
                            {guest.side === 'groom' ? 'Khách của Chú rể' : 'Khách của Cô dâu'}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`invited-toggle ${isInvited ? 'invited' : 'uninvited'}`}
                            onClick={() => handleToggleInvited(guest)}
                            disabled={togglingId === guest.id}
                            title={isInvited ? 'Bấm để bỏ đánh dấu đã mời' : 'Bấm để đánh dấu đã mời'}
                          >
                            {isInvited ? '✓ Đã mời' : '○ Chưa mời'}
                          </button>
                        </td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              type="button"
                              className="admin-action-btn"
                              onClick={() => handleCopyInviteLink(guest)}
                              title={`Sao chép ${window.location.origin}${basePath}/?c=${shortCode}`}
                            >
                              Copy link
                            </button>
                            <button
                              type="button"
                              className="admin-action-btn"
                              onClick={() => handleEdit(guest)}
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              className="admin-action-btn delete"
                              onClick={() => handleDelete(guest)}
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
