document.addEventListener('DOMContentLoaded', () => {
  // Global analytical instances
  let ratioChartInstance = null;
  let ratesChartInstance = null;

  // DOM Elements - Tab Controls
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  // DOM Elements - Session Creator
  const createSessionForm = document.getElementById('create-session-form');
  const sessTitle = document.getElementById('sess-title');
  const sessLat = document.getElementById('sess-lat');
  const sessLon = document.getElementById('sess-lon');
  const sessRadius = document.getElementById('sess-radius');
  const sessDuration = document.getElementById('sess-duration');
  const getAdminGpsBtn = document.getElementById('get-admin-gps-btn');
  const useDefaultGpsBtn = document.getElementById('use-default-gps-btn');
  const mapRadiusLbl = document.getElementById('map-radius-lbl');

  // DOM Elements - Statistics Dashboard
  const statStudents = document.getElementById('stat-students');
  const statSessions = document.getElementById('stat-sessions');
  const statVerified = document.getElementById('stat-verified');
  const statFlagged = document.getElementById('stat-flagged');

  // DOM Elements - Sessions Table
  const sessionsTableBody = document.getElementById('sessions-table-body');

  // DOM Elements - Attendance Registry Tab
  const attendanceSessionSelect = document.getElementById('attendance-session-select');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const attendanceTableBody = document.getElementById('attendance-table-body');

  // DOM Elements - Security & Student Tabs
  const proxyTableBody = document.getElementById('proxy-table-body');
  const usersTableBody = document.getElementById('users-table-body');

  // -------------------------------------------------------------
  // TAB NAVIGATION MANAGER
  // -------------------------------------------------------------
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      // Toggle button states
      tabButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // Toggle panels
      const targetTab = btn.getAttribute('data-tab');
      tabContents.forEach(content => {
        content.style.display = content.id === targetTab ? 'block' : 'none';
      });

      // Reload relevant data when tabs switch
      if (targetTab === 'analytics-tab') {
        renderCharts();
      } else if (targetTab === 'users-tab') {
        loadUsersTable();
      } else if (targetTab === 'security-tab') {
        loadSecurityProxyLogs();
      } else if (targetTab === 'sessions-tab') {
        loadSessionsTable();
      } else if (targetTab === 'presenter-tab') {
        loadPresenterSessions();
      }
    });
  });

  // Dynamic click navigation for statistics cards
  const cardVerified = document.getElementById('card-verified');
  const cardFlagged = document.getElementById('card-flagged');

  if (cardVerified) {
    cardVerified.addEventListener('click', () => {
      const btn = document.querySelector('button[data-tab="attendance-tab"]');
      if (btn) btn.click();
    });
  }

  if (cardFlagged) {
    cardFlagged.addEventListener('click', () => {
      const btn = document.querySelector('button[data-tab="security-tab"]');
      if (btn) btn.click();
    });
  }

  // Dynamic label updating on radius change
  sessRadius.addEventListener('input', () => {
    mapRadiusLbl.textContent = `Radius: ${sessRadius.value}m`;
  });

  // -------------------------------------------------------------
  // GEOFENCE LOCATION HELPERS
  // -------------------------------------------------------------
  getAdminGpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
      alert('HTML5 Geolocation is not supported by your browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        sessLat.value = position.coords.latitude;
        sessLon.value = position.coords.longitude;
        alert('Coordinates updated to your device GPS location!');
      },
      (error) => {
        alert(`Failed to retrieve location: ${error.message}`);
      },
      { enableHighAccuracy: true }
    );
  });

  useDefaultGpsBtn.addEventListener('click', () => {
    sessLat.value = "12.9715987";
    sessLon.value = "77.5945627";
    sessRadius.value = "50";
    mapRadiusLbl.textContent = "Radius: 50m";
  });

  // -------------------------------------------------------------
  // CREATE SESSION HANDLER
  // -------------------------------------------------------------
  createSessionForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const title = sessTitle.value.trim();
    const latitude = parseFloat(sessLat.value);
    const longitude = parseFloat(sessLon.value);
    const radius = parseInt(sessRadius.value);
    const duration = parseInt(sessDuration.value);

    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, latitude, longitude, radius, duration })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to create session');

      alert(`Session "${title}" successfully launched!`);
      sessTitle.value = '';
      sessDuration.value = '';

      // Refresh views
      loadSystemStats();
      loadSessionsTable();
      populateSessionsDropdowns();
    } catch (err) {
      alert(`Error creating session: ${err.message}`);
    }
  });

  // -------------------------------------------------------------
  // LOAD SYSTEM STATISTICS & ANALYTICS
  // -------------------------------------------------------------
  async function loadSystemStats() {
    try {
      const response = await fetch('/api/attendance/stats');
      if (!response.ok) throw new Error('Stats pulling failed');

      const data = await response.json();

      statStudents.textContent = data.studentsCount;
      statSessions.textContent = data.totalSessions;
      statVerified.textContent = data.verifiedLogs;
      statFlagged.textContent = data.flaggedLogs;
    } catch (err) {
      console.error('Error fetching statistics:', err);
    }
  }

  // Draw visual stats curves
  async function renderCharts() {
    try {
      const response = await fetch('/api/attendance/stats');
      if (!response.ok) throw new Error('Stats pulling failed');
      const data = await response.json();

      // Ratio Chart (Doughnut)
      const ctxRatio = document.getElementById('ratioChart').getContext('2d');
      if (ratioChartInstance) ratioChartInstance.destroy();

      ratioChartInstance = new Chart(ctxRatio, {
        type: 'doughnut',
        data: {
          labels: ['Verified Check-ins', 'Flagged Proxies'],
          datasets: [{
            data: [data.verifiedLogs, data.flaggedLogs],
            backgroundColor: ['#10b981', '#ef4444'],
            borderColor: '#0b0f19',
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          plugins: {
            legend: {
              labels: { color: '#f3f4f6' }
            }
          }
        }
      });

      // Rates Chart (Bar)
      const ctxRates = document.getElementById('ratesChart').getContext('2d');
      if (ratesChartInstance) ratesChartInstance.destroy();

      const sessionLabels = data.sessionStats.map(s => s.title);
      const sessionRates = data.sessionStats.map(s => s.rate);

      ratesChartInstance = new Chart(ctxRates, {
        type: 'bar',
        data: {
          labels: sessionLabels,
          datasets: [{
            label: 'Attendance Rate %',
            data: sessionRates,
            backgroundColor: 'rgba(59, 130, 246, 0.7)',
            borderColor: '#3b82f6',
            borderWidth: 1
          }]
        },
        options: {
          responsive: true,
          scales: {
            y: {
              min: 0,
              max: 100,
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
              ticks: { color: '#9ca3af' }
            },
            x: {
              grid: { color: 'rgba(255, 255, 255, 0.05)' },
              ticks: { color: '#9ca3af' }
            }
          },
          plugins: {
            legend: { display: false }
          }
        }
      });
    } catch (err) {
      console.error('Error drawing analytical charts:', err);
    }
  }

  // -------------------------------------------------------------
  // TAB CONTENTS: TABLE POPULATION
  // -------------------------------------------------------------

  // Tab 1: Sessions
  // Tab 1: Sessions
  async function loadSessionsTable() {
    try {
      const response = await fetch('/api/sessions');
      const sessions = await response.json();

      sessionsTableBody.innerHTML = '';
      if (sessions.length === 0) {
        sessionsTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-secondary);">No lecture sessions created yet.</td></tr>`;
        return;
      }

      sessions.reverse().forEach(sess => {
        const tr = document.createElement('tr');

        const statusText = sess.active ? 'Active' : 'Closed';
        const statusClass = sess.active ? 'badge-success' : 'badge-danger';

        tr.innerHTML = `
          <td><strong>${sess.title}</strong></td>
          <td>${new Date(sess.createdAt).toLocaleDateString()}</td>
          <td>${sess.radius}m</td>
          <td><span class="badge ${statusClass}">${statusText}</span></td>
          <td>
            <div style="display:flex; gap: 8px; flex-wrap: wrap;">
              <button class="btn btn-secondary toggle-sess-btn" style="padding: 6px 12px; font-size: 0.75rem;" data-id="${sess.id}">
                ${sess.active ? 'Disable' : 'Enable'}
              </button>
              <button class="btn btn-secondary edit-sess-btn" style="padding: 6px 12px; font-size: 0.75rem; background: rgba(59, 130, 246, 0.1); border-color: rgba(59, 130, 246, 0.2); color: #60a5fa;" data-id="${sess.id}">
                Edit
              </button>
              <button class="btn btn-danger delete-sess-btn" style="padding: 6px 12px; font-size: 0.75rem;" data-id="${sess.id}">
                Delete
              </button>
            </div>
          </td>
        `;
        sessionsTableBody.appendChild(tr);
      });
    } catch (err) {
      console.error('Error loading sessions table:', err);
    }
  }

  // Event Delegation for sessions table actions (Toggle, Edit, Delete)
  sessionsTableBody.addEventListener('click', async (e) => {
    const target = e.target;

    // Toggle session button
    const toggleBtn = target.closest('.toggle-sess-btn');
    if (toggleBtn) {
      const id = toggleBtn.getAttribute('data-id');
      if (!id) return;
      try {
        await fetch(`/api/sessions/${id}/toggle`, { method: 'POST' });
        loadSessionsTable();
        loadSystemStats();
        populateSessionsDropdowns();
      } catch (err) {
        console.error('Error toggling session:', err);
      }
      return;
    }

    // Edit session button
    const editBtn = target.closest('.edit-sess-btn');
    if (editBtn) {
      const id = editBtn.getAttribute('data-id');
      if (!id) return;
      try {
        const response = await fetch('/api/sessions');
        const sessions = await response.json();
        const sess = sessions.find(s => s.id === id);
        if (!sess) return;

        document.getElementById('edit-session-id').value = sess.id;
        document.getElementById('edit-session-title').value = sess.title;
        document.getElementById('edit-session-lat').value = sess.latitude;
        document.getElementById('edit-session-lon').value = sess.longitude;
        document.getElementById('edit-session-radius').value = sess.radius;
        document.getElementById('edit-session-duration').value = sess.duration || 60;

        document.getElementById('edit-session-modal').style.display = 'flex';
      } catch (err) {
        console.error('Error opening edit modal:', err);
      }
      return;
    }

    // Delete session button
    const deleteBtn = target.closest('.delete-sess-btn');
    if (deleteBtn) {
      const id = deleteBtn.getAttribute('data-id');
      if (!id) return;

      if (!deleteBtn.classList.contains('confirm-active')) {
        // Reset all other delete buttons
        document.querySelectorAll('.delete-sess-btn').forEach(b => {
          b.classList.remove('confirm-active');
          b.textContent = 'Delete';
        });
        deleteBtn.classList.add('confirm-active');
        deleteBtn.textContent = 'Confirm?';

        setTimeout(() => {
          if (deleteBtn.classList.contains('confirm-active')) {
            deleteBtn.classList.remove('confirm-active');
            deleteBtn.textContent = 'Delete';
          }
        }, 3000);
        return;
      }

      try {
        const res = await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || 'Failed to delete session');
        }
        loadSessionsTable();
        loadSystemStats();
        populateSessionsDropdowns();
      } catch (err) {
        alert(`Error deleting session: ${err.message}`);
      }
      return;
    }
  });

  // Populate dropdowns for filters
  async function populateSessionsDropdowns() {
    try {
      const response = await fetch('/api/sessions');
      const sessions = await response.json();

      // Attendance log filter dropdown
      attendanceSessionSelect.innerHTML = '<option value="" disabled selected>Select a lecture...</option>';
      const reversedSessions = [...sessions].reverse();
      reversedSessions.forEach(sess => {
        const opt = document.createElement('option');
        opt.value = sess.id;
        opt.textContent = `${sess.title} (${new Date(sess.createdAt).toLocaleDateString()})`;
        attendanceSessionSelect.appendChild(opt);
      });

      if (reversedSessions.length > 0) {
        // Automatically select the latest session and load its logs
        const latestSess = reversedSessions[0];
        attendanceSessionSelect.value = latestSess.id;
        exportCsvBtn.removeAttribute('disabled');
        exportCsvBtn.onclick = () => {
          window.location.href = `/api/attendance/export/${latestSess.id}`;
        };
        loadAttendanceLogsTable(latestSess.id);
      }
    } catch (err) {
      console.error('Dropdown population failed:', err);
    }
  }

  // Tab 2: Attendance Logs
  attendanceSessionSelect.addEventListener('change', async () => {
    const sessionId = attendanceSessionSelect.value;
    if (!sessionId) return;

    // Configure export redirect
    exportCsvBtn.removeAttribute('disabled');
    exportCsvBtn.onclick = () => {
      window.location.href = `/api/attendance/export/${sessionId}`;
    };

    loadAttendanceLogsTable(sessionId);
  });

  async function loadAttendanceLogsTable(sessionId) {
    try {
      const response = await fetch(`/api/attendance/session/${sessionId}`);
      const logs = await response.json();

      attendanceTableBody.innerHTML = '';
      if (logs.length === 0) {
        attendanceTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-secondary);">No student logs recorded for this session.</td></tr>`;
        return;
      }

      logs.forEach(log => {
        const tr = document.createElement('tr');

        let distanceText = log.distance !== null ? `${log.distance} meters` : 'N/A';
        if (log.flagReasons.includes('outside_geofence')) {
          distanceText = `<span style="color: var(--danger); font-weight: 500;">${distanceText} (Out of range)</span>`;
        }

        let deviceText = log.deviceId;
        if (log.flagReasons.includes('device_mismatch') || log.flagReasons.includes('device_shared_proxy')) {
          deviceText = `<span style="color: var(--danger); font-weight:500;">${deviceText.substring(0, 10)}...</span>`;
        } else {
          deviceText = `<span style="color: var(--text-secondary);">${deviceText.substring(0, 10)}...</span>`;
        }

        const isVerified = log.status === 'verified';
        const badgeClass = isVerified ? 'badge-success' : 'badge-danger';
        const badgeText = isVerified ? 'Verified' : 'Flagged';

        tr.innerHTML = `
          <td><strong>${log.studentName}</strong></td>
          <td>${new Date(log.timestamp).toLocaleTimeString()}</td>
          <td>${distanceText}</td>
          <td>${deviceText}</td>
          <td>
            <span class="badge ${badgeClass}" title="${log.flagReasons.join(', ') || 'Cleared'}">
              ${badgeText}
            </span>
          </td>
        `;
        attendanceTableBody.appendChild(tr);
      });
    } catch (err) {
      console.error('Error loading attendance logs table:', err);
    }
  }

  // Tab 3: Security & Flags
  async function loadSecurityProxyLogs() {
    try {
      const response = await fetch('/api/sessions');
      const sessions = await response.json();

      proxyTableBody.innerHTML = '';
      let flagCount = 0;

      // Scan all sessions for flags
      for (const sess of sessions) {
        const logResponse = await fetch(`/api/attendance/session/${sess.id}`);
        const logs = await logResponse.json();
        const flaggedLogs = logs.filter(l => l.status === 'flagged');

        flaggedLogs.forEach(log => {
          flagCount++;
          const tr = document.createElement('tr');

          // Map technical error strings to clear UI alerts
          const styledReasons = log.flagReasons.map(r => {
            if (r === 'token_expired') return '<span class="badge badge-warning">Expired Code</span>';
            if (r === 'outside_geofence') return '<span class="badge badge-danger">Out of Range</span>';
            if (r === 'device_mismatch') return '<span class="badge badge-danger">Unbound Device</span>';
            if (r === 'device_shared_proxy') return '<span class="badge badge-danger">Multi-scan Proxy</span>';
            return `<span class="badge badge-warning">${r}</span>`;
          }).join(' ');

          tr.innerHTML = `
            <td>
              <strong>${log.studentName}</strong><br>
              <span style="font-size: 0.75rem; color: var(--text-muted);">IP: ${log.ipAddress}</span>
            </td>
            <td>${styledReasons}</td>
            <td><span style="font-family: monospace; font-size: 0.8rem;">${log.deviceId.substring(0, 12)}...</span></td>
            <td>${sess.title}</td>
            <td>
              <button class="btn btn-secondary clear-uuid-btn" style="padding: 6px 10px; font-size: 0.75rem;" data-uid="${log.userId}">
                Reset Device Lock
              </button>
            </td>
          `;
          proxyTableBody.appendChild(tr);
        });
      }

      if (flagCount === 0) {
        proxyTableBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-secondary);">No proxy infractions reported!</td></tr>`;
      } else {
        bindResetBindingActions();
      }
    } catch (err) {
      console.error('Error loading proxy security logs:', err);
    }
  }

  let cachedStudents = [];

  // Tab 4: Student Database
  async function loadUsersTable() {
    try {
      const response = await fetch('/api/users');
      const users = await response.json();

      cachedStudents = users.filter(u => u.role === 'student');
      usersTableBody.innerHTML = '';

      if (cachedStudents.length === 0) {
        usersTableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-secondary); height: 80px;">No student profiles found.</td></tr>`;
        return;
      }

      cachedStudents.forEach(student => {
        const tr = document.createElement('tr');

        const deviceDisplay = student.deviceId
          ? `<span style="font-family: monospace; font-size: 0.8rem; color: #10b981;">🔒 Bound: ${student.deviceId.substring(0, 10)}...</span>`
          : '<span style="color: var(--text-muted); font-size: 0.8rem; font-style: italic;">Unlocked</span>';

        const courseDisplay = student.course || 'N/A';
        const contactDisplay = student.contactNumber || 'N/A';

        tr.innerHTML = `
          <td>
            <strong>${student.name}</strong><br>
            <span style="font-size: 0.75rem; color: var(--text-secondary);">@${student.username}</span>
          </td>
          <td>
            <span style="font-size: 0.85rem; font-weight: 500;">${courseDisplay}</span><br>
            <span style="font-size: 0.75rem; color: var(--text-muted);">${contactDisplay}</span>
          </td>
          <td>${deviceDisplay}</td>
          <td>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <button class="btn btn-secondary clear-uuid-btn" style="padding: 6px 10px; font-size: 0.75rem;" data-uid="${student.id}" ${!student.deviceId ? 'disabled' : ''} title="Clear device lock bind">
                Unbind
              </button>
              <button class="btn btn-secondary edit-student-btn" style="padding: 6px 10px; font-size: 0.75rem; background: rgba(59, 130, 246, 0.1); border-color: rgba(59, 130, 246, 0.2); color: #60a5fa;" data-uid="${student.id}">
                Edit
              </button>
              <button class="btn btn-danger remove-student-btn" style="padding: 6px 10px; font-size: 0.75rem;" data-uid="${student.id}">
                Remove
              </button>
            </div>
          </td>
        `;
        usersTableBody.appendChild(tr);
      });

      bindResetBindingActions();
      bindEditRemoveActions();
    } catch (err) {
      console.error('Error loading user tables:', err);
    }
  }

  function bindResetBindingActions() {
    document.querySelectorAll('.clear-uuid-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const userId = btn.getAttribute('data-uid');
        if (!userId) return;

        if (!btn.classList.contains('confirm-active')) {
          // Reset other clear buttons
          document.querySelectorAll('.clear-uuid-btn').forEach(b => {
            b.classList.remove('confirm-active');
            b.textContent = 'Unbind';
          });
          btn.classList.add('confirm-active');
          btn.textContent = 'Confirm?';

          setTimeout(() => {
            if (btn.classList.contains('confirm-active')) {
              btn.classList.remove('confirm-active');
              btn.textContent = 'Unbind';
            }
          }, 3000);
          return;
        }

        try {
          const response = await fetch('/api/auth/clear-device', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId })
          });

          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Failed to clear binding');

          alert(data.message);

          loadUsersTable();
          loadSecurityProxyLogs();
        } catch (err) {
          alert(`Error clearing binding: ${err.message}`);
        }
      });
    });
  }

  function bindEditRemoveActions() {
    // Edit buttons
    document.querySelectorAll('.edit-student-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-uid');
        const student = cachedStudents.find(s => s.id === id);
        if (!student) return;

        document.getElementById('edit-student-id').value = student.id;
        document.getElementById('edit-student-name').value = student.name;
        document.getElementById('edit-student-username').value = student.username;
        document.getElementById('edit-student-password').value = '';
        document.getElementById('edit-student-course').value = student.course || '';
        document.getElementById('edit-student-contact').value = student.contactNumber || '';

        document.getElementById('edit-student-modal').style.display = 'flex';
      });
    });

    // Remove student buttons
    document.querySelectorAll('.remove-student-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-uid');
        const student = cachedStudents.find(s => s.id === id);
        if (!student) return;

        if (!btn.classList.contains('confirm-active')) {
          // Reset other remove buttons
          document.querySelectorAll('.remove-student-btn').forEach(b => {
            b.classList.remove('confirm-active');
            b.textContent = 'Remove';
          });
          btn.classList.add('confirm-active');
          btn.textContent = 'Confirm?';

          setTimeout(() => {
            if (btn.classList.contains('confirm-active')) {
              btn.classList.remove('confirm-active');
              btn.textContent = 'Remove';
            }
          }, 3000);
          return;
        }

        try {
          const response = await fetch(`/api/users/${id}`, { method: 'DELETE' });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Failed to remove student');

          alert('Student profile deleted successfully.');
          loadUsersTable();
          loadSystemStats();
        } catch (err) {
          alert(`Error: ${err.message}`);
        }
      });
    });
  }

  // Edit modal setup
  const editStudentForm = document.getElementById('edit-student-form');
  const editStudentModal = document.getElementById('edit-student-modal');
  const closeEditModalBtn = document.getElementById('close-edit-modal-btn');

  closeEditModalBtn.addEventListener('click', () => {
    editStudentModal.style.display = 'none';
  });

  editStudentForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('edit-student-id').value;
    const name = document.getElementById('edit-student-name').value.trim();
    const username = document.getElementById('edit-student-username').value.trim();
    const password = document.getElementById('edit-student-password').value;
    const course = document.getElementById('edit-student-course').value.trim();
    const contactNumber = document.getElementById('edit-student-contact').value.trim();

    const payload = { name, username, course, contactNumber };
    if (password) payload.password = password;

    try {
      const response = await fetch(`/api/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to update student profile');

      alert('Student profile updated successfully!');
      editStudentModal.style.display = 'none';
      loadUsersTable();
      loadSystemStats();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });

  // DOM Elements - Admin Auth
  const adminLoginSection = document.getElementById('admin-login-section');
  const adminRegisterSection = document.getElementById('admin-register-section');
  const adminDashboardSection = document.getElementById('admin-dashboard-section');
  const toggleAdminRegister = document.getElementById('toggle-admin-register');
  const toggleAdminLogin = document.getElementById('toggle-admin-login');

  const adminLoginForm = document.getElementById('admin-login-form');
  const adminRegisterForm = document.getElementById('admin-register-form');
  const adminLoginError = document.getElementById('admin-login-error');
  const adminRegisterError = document.getElementById('admin-register-error');
  const adminLogoutBtn = document.getElementById('admin-logout-btn');

  toggleAdminRegister.addEventListener('click', (e) => {
    e.preventDefault();
    adminLoginSection.style.display = 'none';
    adminRegisterSection.style.display = 'block';
  });

  toggleAdminLogin.addEventListener('click', (e) => {
    e.preventDefault();
    adminRegisterSection.style.display = 'none';
    adminLoginSection.style.display = 'block';
  });

  function showAdminDashboard(user) {
    sessionStorage.setItem('currentUser', JSON.stringify(user));
    adminLoginSection.style.display = 'none';
    adminRegisterSection.style.display = 'none';
    adminDashboardSection.style.display = 'block';
    document.getElementById('admin-back-link').style.display = 'none';

    // Execute dashboard initializers
    loadSystemStats();
    loadSessionsTable();
    populateSessionsDropdowns();
  }

  adminLoginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    adminLoginError.style.display = 'none';

    const username = document.getElementById('admin-username').value.trim();
    const password = document.getElementById('admin-password').value;

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Login failed');
      if (data.user.role !== 'admin') throw new Error('Unauthorized role');

      showAdminDashboard(data.user);
    } catch (err) {
      adminLoginError.textContent = err.message;
      adminLoginError.style.display = 'block';
    }
  });

  adminRegisterForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    adminRegisterError.style.display = 'none';

    const name = document.getElementById('admin-reg-name').value.trim();
    const username = document.getElementById('admin-reg-username').value.trim();
    const password = document.getElementById('admin-reg-password').value;
    const contactNumber = document.getElementById('admin-reg-contact').value.trim();

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, username, password, role: 'admin', contactNumber })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Registration failed');

      alert('Admin account registered successfully! Please log in.');
      adminRegisterSection.style.display = 'none';
      adminLoginSection.style.display = 'block';
    } catch (err) {
      adminRegisterError.textContent = err.message;
      adminRegisterError.style.display = 'block';
    }
  });

  adminLogoutBtn.addEventListener('click', () => {
    sessionStorage.removeItem('currentUser');
    window.location.href = 'index.html';
  });

  // -------------------------------------------------------------
  // INTEGRATED PRESENTER LOGIC
  // -------------------------------------------------------------
  let presenterSessionId = null;
  let qrTimer = null;
  let tickerTimer = null;
  let qrCodeGenerator = null;
  const REFRESH_INTERVAL = 10000; // 10 seconds
  const TICKER_INTERVAL = 3000;  // 3 seconds

  const startPresentingBtn = document.getElementById('start-presenting-btn');
  const stopPresentationBtn = document.getElementById('stop-presentation-btn');
  const sessionsDropdown = document.getElementById('sessions-dropdown');
  const setupSection = document.getElementById('setup-section');
  const presentationSection = document.getElementById('presentation-section');
  const projSessionTitle = document.getElementById('proj-session-title');
  const timerBarFill = document.getElementById('timer-bar-fill');
  const timerSeconds = document.getElementById('timer-seconds');
  const checkedInCount = document.getElementById('checked-in-count');
  const scannedStudentsList = document.getElementById('scanned-students-list');
  const emptyFeedMsg = document.getElementById('empty-feed-msg');
  const qrcodeCanvas = document.getElementById('qrcode-canvas');

  async function loadPresenterSessions() {
    try {
      const response = await fetch('/api/sessions');
      const sessions = await response.json();

      const active = sessions.filter(s => s.active);
      sessionsDropdown.innerHTML = '';

      if (active.length === 0) {
        const opt = document.createElement('option');
        opt.textContent = 'No active lectures found. Create one in Admin.';
        opt.disabled = true;
        opt.selected = true;
        sessionsDropdown.appendChild(opt);
        startPresentingBtn.disabled = true;
        return;
      }

      startPresentingBtn.disabled = false;
      active.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = `${s.title}`;
        sessionsDropdown.appendChild(opt);
      });
    } catch (err) {
      console.error('Error fetching sessions:', err);
    }
  }

  startPresentingBtn.addEventListener('click', () => {
    presenterSessionId = sessionsDropdown.value;
    if (!presenterSessionId) return;

    const selectedText = sessionsDropdown.options[sessionsDropdown.selectedIndex].text;
    projSessionTitle.textContent = selectedText;

    setupSection.style.display = 'none';
    presentationSection.style.display = 'block';

    startTokenRotation();
    startAttendanceTicker();
  });

  stopPresentationBtn.addEventListener('click', () => {
    clearInterval(qrTimer);
    clearInterval(tickerTimer);
    presenterSessionId = null;
    qrcodeCanvas.innerHTML = '';
    presentationSection.style.display = 'none';
    setupSection.style.display = 'block';
    loadPresenterSessions();
  });

  function startTokenRotation() {
    let timeLeft = REFRESH_INTERVAL;
    rotateToken();

    qrTimer = setInterval(() => {
      timeLeft -= 100;
      if (timeLeft <= 0) {
        timeLeft = REFRESH_INTERVAL;
        rotateToken();
      }
      const pct = (timeLeft / REFRESH_INTERVAL) * 100;
      timerBarFill.style.width = `${pct}%`;
      timerSeconds.textContent = `${Math.ceil(timeLeft / 1000)}s`;
    }, 100);
  }

  async function rotateToken() {
    if (!presenterSessionId) return;

    try {
      const response = await fetch(`/api/token/generate/${presenterSessionId}`);
      if (!response.ok) throw new Error('Failed to generate token');

      const data = await response.json();
      const tokenString = data.token;
      qrcodeCanvas.innerHTML = '';

      qrCodeGenerator = new QRCode(qrcodeCanvas, {
        text: tokenString,
        width: 230,
        height: 230,
        colorDark: "#060911",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
      });

      console.log('Dynamic token rotated.');
    } catch (err) {
      console.error('Error rotating token:', err);
    }
  }

  function startAttendanceTicker() {
    pullAttendance();
    tickerTimer = setInterval(pullAttendance, TICKER_INTERVAL);
  }

  const loggedIds = new Set();

  async function pullAttendance() {
    if (!presenterSessionId) return;

    try {
      const response = await fetch(`/api/attendance/session/${presenterSessionId}`);
      if (!response.ok) throw new Error('Error pulling logs');

      const logs = await response.json();
      checkedInCount.textContent = logs.filter(log => log.status === 'verified').length;

      if (logs.length === 0) {
        emptyFeedMsg.style.display = 'block';
        scannedStudentsList.style.display = 'none';
        return;
      }

      emptyFeedMsg.style.display = 'none';
      scannedStudentsList.style.display = 'flex';

      logs.reverse().forEach(log => {
        if (!loggedIds.has(log.id)) {
          loggedIds.add(log.id);

          const div = document.createElement('div');
          div.className = 'list-item pulse';

          let statusBadge = '';
          if (log.status === 'verified') {
            statusBadge = '<span class="badge badge-success">Verified</span>';
          } else {
            statusBadge = `<span class="badge badge-danger" title="${log.flagReasons.join(', ')}">Flagged</span>`;
          }

          div.innerHTML = `
            <div>
              <strong>${log.studentName}</strong>
              <div style="font-size: 0.75rem; color: var(--text-secondary);">
                ${new Date(log.timestamp).toLocaleTimeString()} | Distance: ${log.distance !== null ? log.distance + 'm' : 'N/A'}
              </div>
            </div>
            ${statusBadge}
          `;

          scannedStudentsList.insertBefore(div, scannedStudentsList.firstChild);

          setTimeout(() => {
            div.classList.remove('pulse');
          }, 2000);
        }
      });
    } catch (err) {
      console.error('Ticker feed failed:', err);
    }
  }

  // -------------------------------------------------------------
  // SESSION EDITING LOGIC
  // -------------------------------------------------------------
  const editSessionForm = document.getElementById('edit-session-form');
  const editSessionModal = document.getElementById('edit-session-modal');
  const closeEditSessionModalBtn = document.getElementById('close-edit-session-modal-btn');
  const getEditGpsBtn = document.getElementById('get-edit-gps-btn');

  closeEditSessionModalBtn.addEventListener('click', () => {
    editSessionModal.style.display = 'none';
  });

  getEditGpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
      alert('HTML5 Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        document.getElementById('edit-session-lat').value = position.coords.latitude;
        document.getElementById('edit-session-lon').value = position.coords.longitude;
        alert('Coordinates updated to your device GPS location!');
      },
      (error) => {
        alert(`Failed to retrieve location: ${error.message}`);
      },
      { enableHighAccuracy: true }
    );
  });

  editSessionForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('edit-session-id').value;
    const title = document.getElementById('edit-session-title').value.trim();
    const latitude = parseFloat(document.getElementById('edit-session-lat').value);
    const longitude = parseFloat(document.getElementById('edit-session-lon').value);
    const radius = parseInt(document.getElementById('edit-session-radius').value);
    const duration = parseInt(document.getElementById('edit-session-duration').value);

    try {
      const response = await fetch(`/api/sessions/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, latitude, longitude, radius, duration })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to update lecture session');

      alert('Lecture session updated successfully!');
      editSessionModal.style.display = 'none';
      loadSessionsTable();
      loadSystemStats();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });

  // -------------------------------------------------------------
  // INITIALIZERS / SESSION CHECKS
  // -------------------------------------------------------------
  const currentUser = JSON.parse(sessionStorage.getItem('currentUser'));
  if (currentUser) {
    if (currentUser.role === 'admin') {
      showAdminDashboard(currentUser);
    } else {
      window.location.href = 'index.html';
    }
  } else {
    adminLoginSection.style.display = 'block';
    adminRegisterSection.style.display = 'none';
    adminDashboardSection.style.display = 'none';
    document.getElementById('admin-back-link').style.display = 'inline-flex';
  }
});
