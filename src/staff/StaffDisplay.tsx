import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Edit3,
  LayoutDashboard,
  LogOut,
  MailPlus,
  Plus,
  Search,
  Shield,
  User,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { ScanzaLogo } from '../components/ScanzaLogo';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { useScanzaStore } from '../store/scanzaStore';
import { CORE_ROLE_MATRIX, buildRestaurantRoute, canAccessRoute, hasPermission } from '../services/permissions';
import { getServiceRequestStatusLabel, getTableStatusLabel } from '../utils/scanzaFormatters';
import type {
  ShiftRecord,
  StaffAvailability,
  StaffMember,
  StaffRole,
} from '../types/scanza';
import './StaffDisplay.css';

type StaffTab = 'roster' | 'assignments' | 'roles' | 'activity' | 'shifts';

export default function StaffDisplay() {
  const navigate = useNavigate();
  const {
    state,
    activeRestaurant,
    getStaffForRestaurant,
    getShiftsForRestaurant,
    getInvitationsForRestaurant,
    getTablesForRestaurant,
    getServiceRequestsForRestaurant,
    getActivityLogsForRestaurant,
    getNotificationsForRestaurant,
    addStaffMember,
    updateStaffMember,
    toggleStaffShift,
    toggleStaffActive,
    inviteStaffMember,
    revokeStaffInvitation,
    assignWaiterToTable,
    createShift,
    updateShiftStatus,
    updateServiceRequestStatus,
    signOutDemo,
  } = useScanzaStore();

  const session = state.authSession;
  const canManageRoles = hasPermission(session, 'manage:roles');

  const [activeTab, setActiveTab] = useState<StaffTab>('roster');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [selectedStaffForHistory, setSelectedStaffForHistory] = useState<StaffMember | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const staff = useMemo(
    () => getStaffForRestaurant(activeRestaurant.id),
    [getStaffForRestaurant, activeRestaurant.id]
  );
  const shifts = useMemo(
    () => getShiftsForRestaurant(activeRestaurant.id),
    [getShiftsForRestaurant, activeRestaurant.id]
  );
  const invitations = useMemo(
    () => getInvitationsForRestaurant(activeRestaurant.id),
    [getInvitationsForRestaurant, activeRestaurant.id]
  );
  const tables = useMemo(
    () => getTablesForRestaurant(activeRestaurant.id),
    [getTablesForRestaurant, activeRestaurant.id]
  );
  const serviceRequests = useMemo(
    () => getServiceRequestsForRestaurant(activeRestaurant.id),
    [getServiceRequestsForRestaurant, activeRestaurant.id]
  );
  const activityLogs = useMemo(
    () => getActivityLogsForRestaurant(activeRestaurant.id),
    [getActivityLogsForRestaurant, activeRestaurant.id]
  );
  const notifications = useMemo(
    () => getNotificationsForRestaurant(activeRestaurant.id),
    [getNotificationsForRestaurant, activeRestaurant.id]
  );

  // Overview Counts
  const totalStaff = staff.length;
  const activeStaffCount = staff.filter((s) => s.isActive).length;
  const workingNowCount = staff.filter((s) => s.isActive && s.status === 'On Duty').length;
  const assignedWaitersCount = staff.filter(
    (s) => s.role === 'Waiter' && tables.some((t) => t.assignedWaiterId === s.id)
  ).length;
  const kitchenStaffCount = staff.filter(
    (s) => s.role === 'Kitchen Staff' || s.role === 'Chef'
  ).length;
  const managersCount = staff.filter((s) => s.role === 'Manager' || s.role === 'Owner').length;
  const pendingInvitesCount = invitations.filter((i) => i.status === 'Pending').length;

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((m) => {
      const matchRole = roleFilter === 'all' || m.role === roleFilter;
      const matchSearch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.employeeId.toLowerCase().includes(q);
      return matchRole && matchSearch;
    });
  }, [staff, roleFilter, search]);

  const activeWaiters = useMemo(
    () => staff.filter((s) => s.role === 'Waiter' && s.isActive),
    [staff]
  );

  // Modal Form States
  const [newStaffForm, setNewStaffForm] = useState({
    name: '',
    role: 'Waiter' as StaffRole,
    phone: '',
    email: '',
    zone: 'Main Dining' as StaffMember['zone'],
    shift: '12:00 PM – 11:00 PM',
  });

  const [inviteForm, setInviteForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'Waiter' as StaffRole,
    zone: 'Main Dining' as StaffMember['zone'],
  });

  const [shiftForm, setShiftForm] = useState({
    staffId: staff[0]?.id || '',
    dateLabel: 'Today',
    startTime: '12:00 PM',
    endTime: '10:00 PM',
    zone: 'Main Dining' as StaffMember['zone'],
    notes: '',
  });

  const handleCreateStaff = () => {
    if (!newStaffForm.name.trim()) return;
    addStaffMember({
      restaurantId: activeRestaurant.id,
      name: newStaffForm.name.trim(),
      role: newStaffForm.role,
      status: 'On Duty',
      shift: newStaffForm.shift,
      phone: newStaffForm.phone.trim() || 'Not provided',
      email:
        newStaffForm.email.trim() ||
        `${newStaffForm.name.trim().toLowerCase().replace(/\s+/g, '.')}@scanza.local`,
      zone: newStaffForm.zone,
    });
    setNewStaffForm({
      name: '',
      role: 'Waiter',
      phone: '',
      email: '',
      zone: 'Main Dining',
      shift: '12:00 PM – 11:00 PM',
    });
    setAddModalOpen(false);
    showToast('Staff member added to team.');
  };

  const handleSaveEditStaff = () => {
    if (!editingStaff || !editingStaff.name.trim()) return;
    updateStaffMember(editingStaff.id, {
      name: editingStaff.name.trim(),
      role: editingStaff.role,
      phone: editingStaff.phone,
      email: editingStaff.email,
      zone: editingStaff.zone,
      shift: editingStaff.shift,
      availability: editingStaff.availability,
    });
    setEditingStaff(null);
    showToast('Staff profile updated.');
  };

  const handleSendInvite = () => {
    if (!inviteForm.name.trim() || !inviteForm.email.trim()) return;
    inviteStaffMember({
      restaurantId: activeRestaurant.id,
      name: inviteForm.name.trim(),
      email: inviteForm.email.trim(),
      phone: inviteForm.phone.trim() || 'Not provided',
      role: inviteForm.role,
      zone: inviteForm.zone,
    });
    setInviteForm({ name: '', email: '', phone: '', role: 'Waiter', zone: 'Main Dining' });
    setInviteModalOpen(false);
    showToast('Staff invitation created and queued for email delivery.');
  };

  const handleCreateShift = () => {
    const member = staff.find((s) => s.id === (shiftForm.staffId || staff[0]?.id));
    if (!member) return;
    createShift({
      restaurantId: activeRestaurant.id,
      staffId: member.id,
      staffName: member.name,
      role: member.role,
      dateLabel: shiftForm.dateLabel,
      startTime: shiftForm.startTime,
      endTime: shiftForm.endTime,
      zone: shiftForm.zone,
      notes: shiftForm.notes.trim() || undefined,
    });
    setShiftModalOpen(false);
    showToast(`Shift created for ${member.name}.`);
  };

  return (
    <div className="scanza-staff-root">
      <header className="st-topbar">
        <div className="st-brand">
          <ScanzaLogo variant="dark" size="md" showWordmark={false} />
          <div>
            <h1>SCANZA Manager &amp; Staff Operations · {activeRestaurant.name}</h1>
            <p>
              Signed in as <strong>{session.name}</strong> ({session.role}) · Operational Team Control
            </p>
          </div>
        </div>

        <div className="st-actions">
          {canAccessRoute(session, '/waiter') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'waiter')} className="st-btn">
              <Utensils size={14} />
              Waiter Display
            </Link>
          )}
          {canAccessRoute(session, '/restaurant/kds') && (
            <Link to={buildRestaurantRoute(activeRestaurant.slug, 'kds')} className="st-btn">
              <ChefHat size={14} />
              KDS
            </Link>
          )}
          <Link to={buildRestaurantRoute(activeRestaurant.slug, 'res-dash')} className="st-btn">
            <LayoutDashboard size={14} />
            Owner Dashboard
          </Link>
          <Link to={buildRestaurantRoute(activeRestaurant.slug, 'account')} className="st-btn">
            <User size={14} />
            Account
          </Link>
          <button
            type="button"
            className="st-btn"
            onClick={() => {
              signOutDemo();
              navigate('/login', { replace: true });
            }}
          >
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </header>

      <main className="st-container">
        <BackendStatusBanner />
        {/* A. Staff Overview Strip */}
        <section className="st-kpis" aria-label="Staff overview">
          <div className="st-kpi">
            <div className="st-kpi-label">Total Staff</div>
            <div className="st-kpi-val">{totalStaff}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Active Staff</div>
            <div className="st-kpi-val">{activeStaffCount}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Working Now</div>
            <div className="st-kpi-val">{workingNowCount}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Assigned Waiters</div>
            <div className="st-kpi-val">{assignedWaitersCount}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Kitchen Staff</div>
            <div className="st-kpi-val">{kitchenStaffCount}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Managers &amp; Owners</div>
            <div className="st-kpi-val">{managersCount}</div>
          </div>
          <div className="st-kpi">
            <div className="st-kpi-label">Pending Invites</div>
            <div className="st-kpi-val">{pendingInvitesCount}</div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <nav className="st-tabs" role="tablist" aria-label="Staff management tabs">
          {(
            [
              { id: 'roster', label: 'Staff Directory', icon: <Users size={14} /> },
              { id: 'assignments', label: 'Table Assignments', icon: <UserCheck size={14} /> },
              { id: 'shifts', label: 'Shift Management', icon: <CalendarClock size={14} /> },
              { id: 'activity', label: 'Staff Activity & Tasks', icon: <Activity size={14} /> },
              { id: 'roles', label: 'Roles & Permissions', icon: <Shield size={14} /> },
            ] as { id: StaffTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`st-tab ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>

        {/* B. STAFF MANAGEMENT ROSTER */}
        {activeTab === 'roster' && (
          <>
            <section className="st-card">
              <div className="st-card-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1 }}>
                  <div style={{ position: 'relative', minWidth: 220, flex: 1, maxWidth: 340 }}>
                    <Search
                      size={14}
                      style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--st-muted)' }}
                    />
                    <input
                      className="st-input"
                      style={{ paddingLeft: 32, width: '100%' }}
                      placeholder="Search staff by name, email, or ID..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <select
                    className="st-select"
                    aria-label="Filter by role"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as 'all' | StaffRole)}
                  >
                    <option value="all">All Roles</option>
                    <option value="Owner">Owner</option>
                    <option value="Manager">Manager</option>
                    <option value="Waiter">Waiter</option>
                    <option value="Kitchen Staff">Kitchen Staff</option>
                    <option value="Chef">Chef</option>
                    <option value="Cashier">Cashier</option>
                  </select>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="st-btn"
                    onClick={() => setInviteModalOpen(true)}
                  >
                    <MailPlus size={14} /> Invite Staff
                  </button>
                  <button
                    type="button"
                    className="st-btn st-btn-primary"
                    onClick={() => setAddModalOpen(true)}
                  >
                    <UserPlus size={14} /> Add Staff Member
                  </button>
                </div>
              </div>

              {filteredStaff.length === 0 ? (
                <div className="st-empty">No staff members match your current filter.</div>
              ) : (
                <div className="st-table-wrap">
                  <table className="st-table">
                    <thead>
                      <tr>
                        <th>Staff Member</th>
                        <th>Role</th>
                        <th>Zone &amp; Shift</th>
                        <th>Duty / Availability</th>
                        <th>Completed Tasks</th>
                        <th>Account</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStaff.map((m) => (
                        <tr key={m.id} style={{ opacity: m.isActive ? 1 : 0.6 }}>
                          <td>
                            <strong>{m.name}</strong>
                            <div style={{ fontSize: 11.5, color: 'var(--st-muted)' }}>
                              {m.employeeId} · {m.email} · {m.phone}
                            </div>
                          </td>
                          <td>
                            <span className="st-badge lime">{m.role}</span>
                          </td>
                          <td>
                            <div>{m.zone}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--st-muted)' }}>{m.shift}</div>
                          </td>
                          <td>
                            <span
                              className={`st-badge ${
                                m.status === 'On Duty'
                                  ? 'green'
                                  : m.status === 'Break'
                                  ? 'amber'
                                  : 'neutral'
                              }`}
                            >
                              {m.status}
                            </span>
                            <div style={{ fontSize: 11, color: 'var(--st-muted)', marginTop: 3 }}>
                              {m.availability}
                            </div>
                          </td>
                          <td>
                            <strong>{m.completedTasksCount ?? 0}</strong> tasks
                          </td>
                          <td>
                            <span className={`st-badge ${m.isActive ? 'green' : 'red'}`}>
                              {m.isActive ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="st-btn st-btn-sm"
                                onClick={() => setEditingStaff(m)}
                              >
                                <Edit3 size={12} /> Edit
                              </button>
                              <button
                                type="button"
                                className="st-btn st-btn-sm"
                                onClick={() => {
                                  toggleStaffShift(m.id);
                                  showToast(`Updated duty status for ${m.name}.`);
                                }}
                              >
                                Cycle Duty
                              </button>
                              <button
                                type="button"
                                className="st-btn st-btn-sm"
                                onClick={() => setSelectedStaffForHistory(m)}
                              >
                                History
                              </button>
                              <button
                                type="button"
                                className={`st-btn st-btn-sm ${m.isActive ? 'st-btn-danger' : 'st-btn-primary'}`}
                                onClick={() => {
                                  toggleStaffActive(m.id);
                                  showToast(
                                    `${m.name} ${m.isActive ? 'deactivated' : 'reactivated'}.`
                                  );
                                }}
                              >
                                {m.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Pending Invitations */}
            <section className="st-card">
              <div className="st-card-head">
                <h2 className="st-card-title">Staff Invitations ({invitations.length})</h2>
              </div>
              {invitations.length === 0 ? (
                <div className="st-empty">No pending staff invitations.</div>
              ) : (
                <div className="st-table-wrap">
                  <table className="st-table">
                    <thead>
                      <tr>
                        <th>Invitee</th>
                        <th>Role &amp; Zone</th>
                        <th>Invited At</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invitations.map((inv) => (
                        <tr key={inv.id}>
                          <td>
                            <strong>{inv.name}</strong>
                            <div style={{ fontSize: 11.5, color: 'var(--st-muted)' }}>
                              {inv.email} · {inv.phone}
                            </div>
                          </td>
                          <td>
                            {inv.role} · {inv.zone}
                          </td>
                          <td>{inv.invitedAt}</td>
                          <td>
                            <span
                              className={`st-badge ${
                                inv.status === 'Pending'
                                  ? 'amber'
                                  : inv.status === 'Accepted'
                                  ? 'green'
                                  : 'neutral'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td>
                            {inv.status === 'Pending' && (
                              <button
                                type="button"
                                className="st-btn st-btn-sm st-btn-danger"
                                onClick={() => {
                                  revokeStaffInvitation(inv.id);
                                  showToast(`Revoked invitation for ${inv.name}.`);
                                }}
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {/* TABLE ASSIGNMENTS */}
        {activeTab === 'assignments' && (
          <section className="st-card">
            <div className="st-card-head">
              <div>
                <h2 className="st-card-title">Assign Waiters to Restaurant Tables</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--st-text-soft)' }}>
                  Changes immediately sync to the Waiter Display and Owner Floor Plan.
                </p>
              </div>
            </div>

            {tables.length === 0 ? (
              <div className="st-empty">No tables configured for {activeRestaurant.name} yet.</div>
            ) : (
              <div className="st-table-wrap">
                <table className="st-table">
                  <thead>
                    <tr>
                      <th>Table</th>
                      <th>Zone &amp; Seats</th>
                      <th>Current Status</th>
                      <th>Assigned Waiter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tables.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <strong>{t.number}</strong>
                        </td>
                        <td>
                          {t.zone} · {t.seats} seats
                        </td>
                        <td>
                          <span className="st-badge neutral">{getTableStatusLabel(t.status)}</span>
                        </td>
                        <td>
                          <select
                            className="st-select"
                            aria-label={`Assign waiter to ${t.number}`}
                            value={t.assignedWaiterId}
                            onChange={(e) => {
                              assignWaiterToTable(t.id, e.target.value, session.name);
                              showToast(`Updated waiter assignment for ${t.number}.`);
                            }}
                          >
                            <option value="">Unassigned</option>
                            {activeWaiters.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name} ({w.zone})
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* E. SHIFT MANAGEMENT */}
        {activeTab === 'shifts' && (
          <section className="st-card">
            <div className="st-card-head">
              <div>
                <h2 className="st-card-title">Shift Schedule &amp; Availability</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--st-text-soft)' }}>
                  Create shifts, assign employees, and track current vs completed shifts.
                </p>
              </div>
              <button
                type="button"
                className="st-btn st-btn-primary"
                onClick={() => {
                  setShiftForm((p) => ({ ...p, staffId: staff[0]?.id || '' }));
                  setShiftModalOpen(true);
                }}
              >
                <Plus size={14} /> Create Shift
              </button>
            </div>

            {shifts.length === 0 ? (
              <div className="st-empty">No shifts scheduled yet. Create your first shift above.</div>
            ) : (
              <div className="st-table-wrap">
                <table className="st-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Role &amp; Zone</th>
                      <th>Day &amp; Hours</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shifts.map((sh) => (
                      <tr key={sh.id}>
                        <td>
                          <strong>{sh.staffName}</strong>
                        </td>
                        <td>
                          {sh.role} · {sh.zone}
                        </td>
                        <td>
                          {sh.dateLabel} · {sh.startTime} – {sh.endTime}
                        </td>
                        <td>
                          <span
                            className={`st-badge ${
                              sh.status === 'Active'
                                ? 'green'
                                : sh.status === 'Scheduled'
                                ? 'blue'
                                : sh.status === 'Completed'
                                ? 'neutral'
                                : 'red'
                            }`}
                          >
                            {sh.status}
                          </span>
                        </td>
                        <td>
                          <select
                            className="st-select"
                            aria-label={`Shift status for ${sh.staffName}`}
                            value={sh.status}
                            onChange={(e) => {
                              updateShiftStatus(sh.id, e.target.value as ShiftRecord['status']);
                              showToast(`Shift for ${sh.staffName} marked ${e.target.value}.`);
                            }}
                          >
                            <option value="Scheduled">Scheduled</option>
                            <option value="Active">Active</option>
                            <option value="Completed">Completed</option>
                            <option value="Missed">Missed</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* D. STAFF ACTIVITY & TASKS */}
        {activeTab === 'activity' && (
          <div className="st-grid-2">
            <section className="st-card">
              <div className="st-card-head">
                <h2 className="st-card-title">Pending &amp; Completed Service Tasks</h2>
              </div>
              {serviceRequests.length === 0 ? (
                <div className="st-empty">No table service tasks recorded yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {serviceRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid var(--st-border)',
                        background: req.status === 'completed' ? 'var(--st-surface)' : 'var(--color-primary-soft)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <strong>
                          {req.tableNumber} · {req.label}
                        </strong>
                        <div style={{ fontSize: 12, color: 'var(--st-text-soft)' }}>
                          {req.createdAt} · Assigned: {req.assignedWaiterName || 'Floor Team'}
                        </div>
                      </div>
                      {req.status !== 'completed' ? (
                        <button
                          type="button"
                          className="st-btn st-btn-sm st-btn-primary"
                          onClick={() => {
                            updateServiceRequestStatus(req.id, 'completed', session.name);
                            showToast(`Completed request for ${req.tableNumber}.`);
                          }}
                        >
                          Mark Complete
                        </button>
                      ) : (
                        <span className="st-badge green">
                          {getServiceRequestStatusLabel(req.status)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="st-card">
              <div className="st-card-head">
                <h2 className="st-card-title">Recent Staff Activity &amp; Alerts</h2>
              </div>
              {activityLogs.length === 0 && notifications.length === 0 ? (
                <div className="st-empty">No recent operational activity logged.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {activityLogs.slice(0, 10).map((log) => (
                    <div
                      key={log.id}
                      style={{
                        padding: 11,
                        borderRadius: 10,
                        border: '1px solid var(--st-border)',
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                        <strong>
                          {log.user} · {log.action}
                        </strong>
                        <span style={{ fontSize: 11.5, color: 'var(--st-muted)' }}>{log.timestamp}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--st-text-soft)' }}>{log.details}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* C. ROLE MANAGEMENT */}
        {activeTab === 'roles' && (
          <section className="st-card">
            <div className="st-card-head">
              <div>
                <h2 className="st-card-title">Role-Based Access Control (RBAC) Matrix</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--st-text-soft)' }}>
                  {canManageRoles
                    ? 'As Owner, you can assign any role when adding or editing staff members.'
                    : 'View role boundaries enforced across SCANZA interfaces. Only Owners may assign Owner or Manager permissions.'}
                </p>
              </div>
            </div>

            <div className="st-grid-2">
              {CORE_ROLE_MATRIX.map((r) => (
                <div
                  key={r.role}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: '1px solid var(--st-border)',
                    background: 'var(--st-bg)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong style={{ fontSize: 15 }}>{r.role}</strong>
                    <span className="st-badge lime">
                      {staff.filter((s) => s.role === r.role).length} assigned
                    </span>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--st-text-soft)' }}>
                    {r.summary}
                  </p>
                  <div style={{ fontSize: 11.5, color: 'var(--st-muted)', marginBottom: 10 }}>
                    Allowed Routes: <code>{r.routes.join(', ')}</code>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {r.permissions.map((perm) => (
                      <div
                        key={perm.label}
                        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}
                      >
                        <span>{perm.label}</span>
                        <span className={`st-badge ${perm.granted ? 'green' : 'neutral'}`}>
                          {perm.granted ? 'Allowed' : 'Restricted'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* ADD STAFF MODAL */}
      {addModalOpen && (
        <div className="st-modal-backdrop" onClick={() => setAddModalOpen(false)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <div className="st-modal-head">
              <strong>Add Staff Member</strong>
              <button type="button" className="st-btn st-btn-sm" onClick={() => setAddModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="st-modal-body">
              <div className="st-field">
                <label>Full Name</label>
                <input
                  className="st-input"
                  value={newStaffForm.name}
                  onChange={(e) => setNewStaffForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Kabir Sharma"
                />
              </div>
              <div className="st-field">
                <label>Role</label>
                <select
                  className="st-select"
                  value={newStaffForm.role}
                  onChange={(e) => setNewStaffForm((p) => ({ ...p, role: e.target.value as StaffRole }))}
                >
                  <option value="Waiter">Waiter</option>
                  <option value="Kitchen Staff">Kitchen Staff</option>
                  <option value="Chef">Chef</option>
                  <option value="Cashier">Cashier</option>
                  <option value="Receptionist">Receptionist</option>
                  {canManageRoles && <option value="Manager">Manager</option>}
                </select>
              </div>
              <div className="st-field">
                <label>Email</label>
                <input
                  className="st-input"
                  value={newStaffForm.email}
                  onChange={(e) => setNewStaffForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="kabir@restaurant.com"
                />
              </div>
              <div className="st-field">
                <label>Phone</label>
                <input
                  className="st-input"
                  value={newStaffForm.phone}
                  onChange={(e) => setNewStaffForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+91 98000 00000"
                />
              </div>
              <div className="st-field">
                <label>Primary Zone</label>
                <select
                  className="st-select"
                  value={newStaffForm.zone}
                  onChange={(e) =>
                    setNewStaffForm((p) => ({ ...p, zone: e.target.value as StaffMember['zone'] }))
                  }
                >
                  <option value="Main Dining">Main Dining</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="Private Dining">Private Dining</option>
                  <option value="Bar">Bar</option>
                  <option value="Kitchen">Kitchen</option>
                  <option value="Front Desk">Front Desk</option>
                </select>
              </div>
            </div>
            <div className="st-modal-foot">
              <button type="button" className="st-btn" onClick={() => setAddModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className="st-btn st-btn-primary" onClick={handleCreateStaff}>
                Add Member
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT STAFF MODAL */}
      {editingStaff && (
        <div className="st-modal-backdrop" onClick={() => setEditingStaff(null)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <div className="st-modal-head">
              <strong>Edit Staff · {editingStaff.name}</strong>
              <button type="button" className="st-btn st-btn-sm" onClick={() => setEditingStaff(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="st-modal-body">
              <div className="st-field">
                <label>Name</label>
                <input
                  className="st-input"
                  value={editingStaff.name}
                  onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                />
              </div>
              <div className="st-field">
                <label>Role</label>
                <select
                  className="st-select"
                  value={editingStaff.role}
                  onChange={(e) =>
                    setEditingStaff({ ...editingStaff, role: e.target.value as StaffRole })
                  }
                >
                  <option value="Waiter">Waiter</option>
                  <option value="Kitchen Staff">Kitchen Staff</option>
                  <option value="Chef">Chef</option>
                  <option value="Cashier">Cashier</option>
                  <option value="Receptionist">Receptionist</option>
                  {canManageRoles && <option value="Manager">Manager</option>}
                  {canManageRoles && <option value="Owner">Owner</option>}
                </select>
              </div>
              <div className="st-field">
                <label>Zone</label>
                <select
                  className="st-select"
                  value={editingStaff.zone}
                  onChange={(e) =>
                    setEditingStaff({
                      ...editingStaff,
                      zone: e.target.value as StaffMember['zone'],
                    })
                  }
                >
                  <option value="Main Dining">Main Dining</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="Private Dining">Private Dining</option>
                  <option value="Bar">Bar</option>
                  <option value="Kitchen">Kitchen</option>
                  <option value="Front Desk">Front Desk</option>
                </select>
              </div>
              <div className="st-field">
                <label>Availability</label>
                <select
                  className="st-select"
                  value={editingStaff.availability}
                  onChange={(e) =>
                    setEditingStaff({
                      ...editingStaff,
                      availability: e.target.value as StaffAvailability,
                    })
                  }
                >
                  <option value="Available">Available</option>
                  <option value="Busy">Busy</option>
                  <option value="On Break">On Break</option>
                  <option value="Unavailable">Unavailable</option>
                </select>
              </div>
            </div>
            <div className="st-modal-foot">
              <button type="button" className="st-btn" onClick={() => setEditingStaff(null)}>
                Cancel
              </button>
              <button type="button" className="st-btn st-btn-primary" onClick={handleSaveEditStaff}>
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INVITE STAFF MODAL */}
      {inviteModalOpen && (
        <div className="st-modal-backdrop" onClick={() => setInviteModalOpen(false)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <div className="st-modal-head">
              <strong>Invite Team Member</strong>
              <button type="button" className="st-btn st-btn-sm" onClick={() => setInviteModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="st-modal-body">
              <div className="st-field">
                <label>Full Name</label>
                <input
                  className="st-input"
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="st-field">
                <label>Work Email</label>
                <input
                  className="st-input"
                  type="email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="st-field">
                <label>Role</label>
                <select
                  className="st-select"
                  value={inviteForm.role}
                  onChange={(e) => setInviteForm((p) => ({ ...p, role: e.target.value as StaffRole }))}
                >
                  <option value="Waiter">Waiter</option>
                  <option value="Kitchen Staff">Kitchen Staff</option>
                  <option value="Manager">Manager</option>
                </select>
              </div>
            </div>
            <div className="st-modal-foot">
              <button type="button" className="st-btn" onClick={() => setInviteModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className="st-btn st-btn-primary" onClick={handleSendInvite}>
                Send Invitation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SHIFT MODAL */}
      {shiftModalOpen && (
        <div className="st-modal-backdrop" onClick={() => setShiftModalOpen(false)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <div className="st-modal-head">
              <strong>Schedule Shift</strong>
              <button type="button" className="st-btn st-btn-sm" onClick={() => setShiftModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="st-modal-body">
              <div className="st-field">
                <label>Employee</label>
                <select
                  className="st-select"
                  value={shiftForm.staffId}
                  onChange={(e) => setShiftForm((p) => ({ ...p, staffId: e.target.value }))}
                >
                  {staff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="st-field">
                <label>Day</label>
                <select
                  className="st-select"
                  value={shiftForm.dateLabel}
                  onChange={(e) => setShiftForm((p) => ({ ...p, dateLabel: e.target.value }))}
                >
                  <option value="Today">Today</option>
                  <option value="Tomorrow">Tomorrow</option>
                  <option value="Weekend">Weekend</option>
                </select>
              </div>
              <div className="st-grid-2">
                <div className="st-field">
                  <label>Start Time</label>
                  <input
                    className="st-input"
                    value={shiftForm.startTime}
                    onChange={(e) => setShiftForm((p) => ({ ...p, startTime: e.target.value }))}
                  />
                </div>
                <div className="st-field">
                  <label>End Time</label>
                  <input
                    className="st-input"
                    value={shiftForm.endTime}
                    onChange={(e) => setShiftForm((p) => ({ ...p, endTime: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="st-modal-foot">
              <button type="button" className="st-btn" onClick={() => setShiftModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className="st-btn st-btn-primary" onClick={handleCreateShift}>
                Save Shift
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STAFF HISTORY MODAL */}
      {selectedStaffForHistory && (
        <div className="st-modal-backdrop" onClick={() => setSelectedStaffForHistory(null)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <div className="st-modal-head">
              <strong>
                Activity &amp; Task History · {selectedStaffForHistory.name}
              </strong>
              <button
                type="button"
                className="st-btn st-btn-sm"
                onClick={() => setSelectedStaffForHistory(null)}
              >
                <X size={14} />
              </button>
            </div>
            <div className="st-modal-body">
              <div style={{ fontSize: 13 }}>
                Completed Tasks: <strong>{selectedStaffForHistory.completedTasksCount ?? 0}</strong> ·
                Attendance: <strong>{selectedStaffForHistory.attendancePct}%</strong>
              </div>
              {activityLogs
                .filter((l) => l.user === selectedStaffForHistory.name)
                .map((l) => (
                  <div
                    key={l.id}
                    style={{
                      padding: 10,
                      borderRadius: 9,
                      border: '1px solid var(--st-border)',
                      fontSize: 12.5,
                    }}
                  >
                    <strong>{l.action}</strong> · {l.timestamp}
                    <div style={{ color: 'var(--st-text-soft)' }}>{l.details}</div>
                  </div>
                ))}
              {activityLogs.filter((l) => l.user === selectedStaffForHistory.name).length === 0 && (
                <div className="st-empty">No recent activity entries recorded for this staff member.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="st-toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} color="var(--color-success)" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
