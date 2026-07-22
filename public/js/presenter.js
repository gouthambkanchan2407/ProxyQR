document.addEventListener('DOMContentLoaded', () => {
  let activeSessionId = null;
  let qrTimer = null;
  let tickerTimer = null;
  let qrCodeGenerator = null;

  // Configuration Constants
  const REFRESH_INTERVAL = 10000; // 10 seconds
  const TICKER_INTERVAL = 30000;  // 30 seconds

  // DOM Elements
  const setupSection = document.getElementById('setup-section');
  const presentationSection = document.getElementById('presentation-section');
  const sessionsDropdown = document.getElementById('sessions-dropdown');
  const startPresentingBtn = document.getElementById('start-presenting-btn');
  const stopPresentationBtn = document.getElementById('stop-presentation-btn');

  const projSessionTitle = document.getElementById('proj-session-title');
  const timerBarFill = document.getElementById('timer-bar-fill');
  const timerSeconds = document.getElementById('timer-seconds');
  const checkedInCount = document.getElementById('checked-in-count');

  const scannedStudentsList = document.getElementById('scanned-students-list');
  const emptyFeedMsg = document.getElementById('empty-feed-msg');
  const qrcodeCanvas = document.getElementById('qrcode-canvas');

  // Load Active Sessions
  async function loadActiveSessions() {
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

  // -------------------------------------------------------------
  // INITIALIZERS / SESSION CHECKS
  // -------------------------------------------------------------
  const currentUser = JSON.parse(sessionStorage.getItem('currentUser'));
  if (!currentUser || currentUser.role !== 'admin') {
    window.location.href = 'index.html';
    return; // Stop execution
  }

  loadActiveSessions();
  startPresentingBtn.addEventListener('click', () => {
    activeSessionId = sessionsDropdown.value;
    if (!activeSessionId) return;

    const selectedText = sessionsDropdown.options[sessionsDropdown.selectedIndex].text;
    projSessionTitle.textContent = selectedText;

    setupSection.style.display = 'none';
    presentationSection.style.display = 'block';

    // Start Token Rotation & Real-time Ticker
    startTokenRotation();
    startAttendanceTicker();
  });

  stopPresentationBtn.addEventListener('click', () => {
    // Clear all updates
    clearInterval(qrTimer);
    clearInterval(tickerTimer);
    activeSessionId = null;

    // Clear QR code element
    qrcodeCanvas.innerHTML = '';

    presentationSection.style.display = 'none';
    setupSection.style.display = 'block';

    loadActiveSessions();
  });

  // -------------------------------------------------------------
  // DYNAMIC TIME SIGNATURE TIMER
  // -------------------------------------------------------------
  function startTokenRotation() {
    let timeLeft = REFRESH_INTERVAL;

    // Initial generation
    rotateToken();

    // Timer countdown loop (runs every 100ms for smooth fluid timer bar)
    qrTimer = setInterval(() => {
      timeLeft -= 100;
      if (timeLeft <= 0) {
        timeLeft = REFRESH_INTERVAL;
        rotateToken();
      }

      // Update visual clock progress bar
      const pct = (timeLeft / REFRESH_INTERVAL) * 100;
      timerBarFill.style.width = `${pct}%`;
      timerSeconds.textContent = `${Math.ceil(timeLeft / 1000)}s`;
    }, 100);
  }

  async function rotateToken() {
    if (!activeSessionId) return;

    try {
      const response = await fetch(`/api/token/generate/${activeSessionId}`);
      if (!response.ok) {
        throw new Error('Failed to generate token');
      }

      const data = await response.json();
      const tokenString = data.token;

      // Clear previous canvas drawing
      qrcodeCanvas.innerHTML = '';

      // Draw QR code canvas using QRCode.js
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
      console.error('Error rotating dynamic token:', err);
    }
  }

  // -------------------------------------------------------------
  // RECENT CHECK-INS FEED TICKER
  // -------------------------------------------------------------
  function startAttendanceTicker() {
    // Immediate pull
    pullAttendance();

    // Poll loop
    tickerTimer = setInterval(pullAttendance, TICKER_INTERVAL);
  }

  // Set of checked-in student log IDs to prevent re-animating/clogging logs list
  const loggedIds = new Set();

  async function pullAttendance() {
    if (!activeSessionId) return;

    try {
      const response = await fetch(`/api/attendance/session/${activeSessionId}`);
      if (!response.ok) throw new Error('Error pulling logs');

      const logs = await response.json();

      // Update checked-in counter (only count verified logs)
      checkedInCount.textContent = logs.filter(log => log.status === 'verified').length;

      // Handle empty feeds
      if (logs.length === 0) {
        emptyFeedMsg.style.display = 'block';
        scannedStudentsList.style.display = 'none';
        return;
      }

      emptyFeedMsg.style.display = 'none';
      scannedStudentsList.style.display = 'flex';

      // Insert logs into feed
      logs.reverse().forEach(log => {
        if (!loggedIds.has(log.id)) {
          loggedIds.add(log.id);

          const div = document.createElement('div');
          div.className = 'list-item pulse'; // Glow animation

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

          // Prepend to top of lists
          scannedStudentsList.insertBefore(div, scannedStudentsList.firstChild);

          // Stop pulsing after 2 seconds
          setTimeout(() => {
            div.classList.remove('pulse');
          }, 2000);
        }
      });
    } catch (err) {
      console.error('Ticker feed failed:', err);
    }
  }
});
