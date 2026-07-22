document.addEventListener('DOMContentLoaded', () => {
  // Constants & Global Variables
  const API_URL = ''; // Relative path since hosted on same server
  let currentUser = null;
  let html5QrcodeScanner = null;

  // Generate or retrieve persistent Device UUID (Device fingerprinting proxy lock)
  let deviceUuid = localStorage.getItem('device_uuid');
  if (!deviceUuid) {
    deviceUuid = 'device_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('device_uuid', deviceUuid);
  }
  document.getElementById('device-uuid').textContent = deviceUuid;

  // Track coordinates
  let currentLatitude = null;
  let currentLongitude = null;

  // DOM Elements - Navigation & Auth
  const loginSection = document.getElementById('login-section');
  const registerSection = document.getElementById('register-section');
  const dashboardSection = document.getElementById('dashboard-section');
  const toggleRegister = document.getElementById('toggle-register');
  const toggleLogin = document.getElementById('toggle-login');

  const loginForm = document.getElementById('login-form');
  const registerForm = document.getElementById('register-form');
  const loginError = document.getElementById('login-error');
  const registerError = document.getElementById('register-error');

  const statusBadge = document.getElementById('status-badge');
  const portalTitle = document.getElementById('portal-title');
  const studentName = document.getElementById('student-name');
  const studentId = document.getElementById('student-id');
  const logoutBtn = document.getElementById('logout-btn');

  // DOM Elements - Active Dashboard
  const activeSessionsSelect = document.getElementById('active-sessions-select');
  const gpsCoords = document.getElementById('gps-coordinates');
  const gpsAccuracy = document.getElementById('gps-accuracy');
  const refreshGpsBtn = document.getElementById('refresh-gps-btn');

  const startScannerBtn = document.getElementById('start-scanner-btn');
  const stopScannerBtn = document.getElementById('stop-scanner-btn');
  const scannerContainer = document.getElementById('scanner-container');
  const checkinResult = document.getElementById('checkin-result');

  // DOM Elements - Developer Mock Tools
  const toggleMockTools = document.getElementById('toggle-mock-tools');
  const mockToolsPanel = document.getElementById('mock-tools-panel');
  const mockToken = document.getElementById('mock-token');
  const mockLat = document.getElementById('mock-lat');
  const mockLon = document.getElementById('mock-lon');
  const submitMockCheckin = document.getElementById('submit-mock-checkin');

  // -------------------------------------------------------------
  // SECTIONS ROUTER
  // -------------------------------------------------------------
  toggleRegister.addEventListener('click', (e) => {
    e.preventDefault();
    loginSection.style.display = 'none';
    registerSection.style.display = 'block';
  });

  toggleLogin.addEventListener('click', (e) => {
    e.preventDefault();
    registerSection.style.display = 'none';
    loginSection.style.display = 'block';
  });

  function showDashboard(user) {
    currentUser = user;
    sessionStorage.setItem('currentUser', JSON.stringify(user));
    loginSection.style.display = 'none';
    registerSection.style.display = 'none';
    dashboardSection.style.display = 'block';

    studentName.textContent = user.name;
    studentId.textContent = user.id;
    statusBadge.textContent = 'Authorized';
    statusBadge.className = 'badge badge-success';
    portalTitle.textContent = 'Student Terminal';

    // Begin data fetching
    fetchActiveSessions();
    fetchLocation();
  }

  function handleLogout() {
    currentUser = null;
    sessionStorage.removeItem('currentUser');
    window.location.href = 'index.html';
  }

  logoutBtn.addEventListener('click', handleLogout);

  // Check if session is already active at startup
  const storedUser = JSON.parse(sessionStorage.getItem('currentUser'));
  if (storedUser) {
    if (storedUser.role === 'student') {
      showDashboard(storedUser);
    } else {
      window.location.href = 'index.html';
    }
  }

  // -------------------------------------------------------------
  // AUTHENTICATION CLIENT CALLS
  // -------------------------------------------------------------
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.style.display = 'none';

    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, clientDeviceId: deviceUuid })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Login failed');
      }

      showDashboard(data.user);
    } catch (err) {
      loginError.textContent = err.message;
      loginError.style.display = 'block';
    }
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    registerError.style.display = 'none';

    const name = document.getElementById('reg-name').value.trim();
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const course = document.getElementById('reg-course').value.trim();
    const contactNumber = document.getElementById('reg-contact').value.trim();

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, username, password, role: 'student', course, contactNumber })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Registration failed');
      }

      alert('Profile registered successfully! Please log in.');
      registerSection.style.display = 'none';
      loginSection.style.display = 'block';
    } catch (err) {
      registerError.textContent = err.message;
      registerError.style.display = 'block';
    }
  });

  // -------------------------------------------------------------
  // ACTIVE SESSIONS & GEOLOCATION API
  // -------------------------------------------------------------
  async function fetchActiveSessions() {
    try {
      const response = await fetch('/api/sessions');
      const sessions = await response.json();

      const active = sessions.filter(s => s.active);
      activeSessionsSelect.innerHTML = '';

      if (active.length === 0) {
        const opt = document.createElement('option');
        opt.textContent = 'No active lectures at this moment';
        opt.disabled = true;
        opt.selected = true;
        activeSessionsSelect.appendChild(opt);
        return;
      }

      // Load sessions into picker
      active.forEach(sess => {
        const opt = document.createElement('option');
        opt.value = sess.id;
        opt.textContent = `${sess.title} (${sess.radius}m boundary)`;
        activeSessionsSelect.appendChild(opt);
      });
    } catch (err) {
      console.error('Error fetching sessions:', err);
    }
  }

  function fetchLocation() {
    gpsCoords.textContent = 'Locating device...';
    gpsAccuracy.textContent = 'Requesting hardware parameters...';

    if (!navigator.geolocation) {
      gpsCoords.textContent = 'GPS coordinates unavailable';
      gpsAccuracy.textContent = 'Browser does not support HTML5 Geolocation.';
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        currentLatitude = position.coords.latitude;
        currentLongitude = position.coords.longitude;
        gpsCoords.textContent = `Latitude: ${currentLatitude.toFixed(6)}, Longitude: ${currentLongitude.toFixed(6)}`;
        gpsAccuracy.textContent = `Accuracy: ±${position.coords.accuracy.toFixed(1)} meters`;

        // Auto-fill developer mocks
        mockLat.value = currentLatitude;
        mockLon.value = currentLongitude;
      },
      (error) => {
        gpsCoords.textContent = 'Location blocked / timed out';
        gpsAccuracy.textContent = `Error: ${error.message}. Please enable high accuracy GPS.`;
        console.error('Geolocation error:', error);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  refreshGpsBtn.addEventListener('click', fetchLocation);

  // -------------------------------------------------------------
  // CAMERA SCANNER HANDLERS
  // -------------------------------------------------------------
  startScannerBtn.addEventListener('click', () => {
    checkinResult.style.display = 'none';

    // Ensure session is selected
    if (!activeSessionsSelect.value) {
      alert('Please select an active lecture session first!');
      return;
    }

    scannerContainer.style.display = 'block';
    startScannerBtn.style.display = 'none';

    // Start scanner using html5-qrcode
    html5QrcodeScanner = new Html5Qrcode("camera-reader");
    const config = { fps: 10, qrbox: { width: 220, height: 220 } };

    html5QrcodeScanner.start(
      { facingMode: "environment" },
      config,
      onScanSuccess,
      onScanFailure
    ).catch(err => {
      alert("Failed to access camera: " + err + ". You can use developer mock tool inputs below.");
      stopCamera();
    });
  });

  stopScannerBtn.addEventListener('click', stopCamera);

  function stopCamera() {
    if (html5QrcodeScanner) {
      html5QrcodeScanner.stop().then(() => {
        html5QrcodeScanner = null;
        scannerContainer.style.display = 'none';
        startScannerBtn.style.display = 'block';
      }).catch(err => {
        console.error("Error stopping scanner", err);
      });
    } else {
      scannerContainer.style.display = 'none';
      startScannerBtn.style.display = 'block';
    }
  }

  function onScanSuccess(decodedText, decodedResult) {
    console.log(`Scan successful. Value: ${decodedText}`);
    // Play subtle beep sound or alert
    stopCamera();
    submitCheckin(decodedText);
  }

  function onScanFailure(error) {
    // Suppress console spam from normal search sweeps
  }

  // -------------------------------------------------------------
  // ATTENDANCE TRANSMISSION ROUTE
  // -------------------------------------------------------------
  async function submitCheckin(token) {
    checkinResult.style.display = 'none';
    const sessionId = activeSessionsSelect.value;

    if (!sessionId) {
      alert('No active lecture selected!');
      return;
    }

    const payload = {
      sessionId,
      token,
      latitude: currentLatitude,
      longitude: currentLongitude,
      deviceId: deviceUuid,
      userId: currentUser.id
    };

    try {
      const response = await fetch('/api/attendance/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Check-in failed');
      }

      // Success Display
      checkinResult.className = 'alert alert-success';
      checkinResult.innerHTML = `
        <div style="font-weight: 700; font-size: 1.1rem; margin-bottom: 5px;">✅ Attendance Marked!</div>
        <div>Session: <strong>${data.log.studentName}</strong> checked into ${activeSessionsSelect.options[activeSessionsSelect.selectedIndex].text}</div>
        <div style="font-size: 0.8rem; margin-top: 5px; color: rgba(255, 255, 255, 0.8);">Timestamp: ${new Date(data.log.timestamp).toLocaleTimeString()} | Distance: ${data.log.distance}m</div>
      `;
      checkinResult.style.display = 'block';
    } catch (err) {
      // Error / Proxy Flag Display
      checkinResult.className = 'alert alert-danger';
      checkinResult.innerHTML = `
        <div style="font-weight: 700; font-size: 1.1rem; margin-bottom: 5px;">❌ Check-In Denied / Flagged</div>
        <div>${err.message}</div>
      `;
      checkinResult.style.display = 'block';
    }
  }

  // -------------------------------------------------------------
  // DEVELOPER MOCKS & SIMULATOR
  // -------------------------------------------------------------
  toggleMockTools.addEventListener('click', (e) => {
    e.preventDefault();
    const isHidden = mockToolsPanel.style.display === 'none';
    mockToolsPanel.style.display = isHidden ? 'block' : 'none';
  });

  submitMockCheckin.addEventListener('click', () => {
    const mockTkn = mockToken.value.trim();
    const mLat = parseFloat(mockLat.value);
    const mLon = parseFloat(mockLon.value);

    if (!mockTkn) {
      alert('Please fill in a token string!');
      return;
    }

    // Set variables to match mock coordinates
    currentLatitude = isNaN(mLat) ? null : mLat;
    currentLongitude = isNaN(mLon) ? null : mLon;

    if (currentLatitude && currentLongitude) {
      gpsCoords.textContent = `Latitude: ${currentLatitude.toFixed(6)}, Longitude: ${currentLongitude.toFixed(6)} (Mocked)`;
    }

    submitCheckin(mockTkn);
  });
});
