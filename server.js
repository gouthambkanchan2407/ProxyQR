const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;

// Generate server secret for cryptographic signatures
const SERVER_SECRET = crypto.randomBytes(32).toString('hex');
console.log('Server initialized with secret key.');

app.use(cors());
app.use(express.json());
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// Simulated File Database Paths
const DB_DIR = path.join(__dirname, 'db');
const USERS_FILE = path.join(DB_DIR, 'users.json');
const SESSIONS_FILE = path.join(DB_DIR, 'sessions.json');
const ATTENDANCE_FILE = path.join(DB_DIR, 'attendance.json');

// Ensure DB directory and files exist
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const initJsonFile = (filePath, defaultData) => {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultData, null, 2));
  }
};

// Seed default admin and user credentials if DB is empty
initJsonFile(USERS_FILE, [
  {
    id: "admin-1",
    username: "admin",
    name: "System Administrator",
    password: "admin", // Simple password for demo
    role: "admin",
    deviceId: null
  },
  {
    id: "stud-1",
    username: "student1",
    name: "Alex Mercer",
    password: "123",
    role: "student",
    deviceId: null
  },
  {
    id: "stud-2",
    username: "student2",
    name: "Jane Doe",
    password: "123",
    role: "student",
    deviceId: null
  }
]);
initJsonFile(SESSIONS_FILE, []);
initJsonFile(ATTENDANCE_FILE, []);

// Helper functions to read/write files
function readData(filePath) {
  try {
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return [];
  }
}

function writeData(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error(`Error writing to ${filePath}:`, err);
    return false;
  }
}

// -------------------------------------------------------------
// GEOLOCATION CALCULATOR (Haversine Formula)
// -------------------------------------------------------------
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // metres
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // in metres
}

// -------------------------------------------------------------
// AUTHENTICATION APIs
// -------------------------------------------------------------
app.post('/api/auth/register', (req, res) => {
  const { username, name, password, role, course, contactNumber } = req.body;
  if (!username || !name || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const users = readData(USERS_FILE);
  if (users.find(u => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ error: 'Username already exists' });
  }

  const newUser = {
    id: 'user_' + crypto.randomUUID().slice(0, 8),
    username,
    name,
    password,
    role: role || 'student',
    deviceId: null,
    course: course || null,
    contactNumber: contactNumber || null
  };

  users.push(newUser);
  writeData(USERS_FILE, users);
  res.json({
    success: true,
    user: {
      id: newUser.id,
      username: newUser.username,
      name: newUser.name,
      role: newUser.role,
      course: newUser.course,
      contactNumber: newUser.contactNumber
    }
  });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password, clientDeviceId } = req.body;
  const users = readData(USERS_FILE);
  const user = users.find(u => 
    u.username.toLowerCase() === username.toLowerCase() && 
    (u.password === password || (u.passwordHash && bcrypt.compareSync(password, u.passwordHash)))
  );

  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials or phone number' });
  }

  // Set device lock if student has no device assigned yet
  if (user.role === 'student' && clientDeviceId) {
    if (!user.deviceId) {
      user.deviceId = clientDeviceId;
      writeData(USERS_FILE, users);
    }
  }

  res.json({
    success: true,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      deviceId: user.deviceId,
      course: user.course || null,
      contactNumber: user.contactNumber || null
    }
  });
});

app.post('/api/auth/clear-device', (req, res) => {
  const { userId } = req.body;
  const users = readData(USERS_FILE);
  const user = users.find(u => u.id === userId);

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  user.deviceId = null;
  writeData(USERS_FILE, users);
  res.json({ success: true, message: `Device binding cleared for student ${user.name}` });
});

app.get('/api/users', (req, res) => {
  const users = readData(USERS_FILE);
  // Return users without password
  const sanitized = users.map(u => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    deviceId: u.deviceId,
    course: u.course || null,
    contactNumber: u.contactNumber || null
  }));
  res.json(sanitized);
});

app.put('/api/users/:id', (req, res) => {
  const { id } = req.params;
  const { name, username, password, course, contactNumber } = req.body;
  const users = readData(USERS_FILE);
  const userIndex = users.findIndex(u => u.id === id);

  if (userIndex === -1) {
    return res.status(404).json({ error: 'User not found' });
  }

  const existingUser = users[userIndex];

  if (username && username.toLowerCase() !== existingUser.username.toLowerCase()) {
    const usernameTaken = users.some(u => u.id !== id && u.username.toLowerCase() === username.toLowerCase());
    if (usernameTaken) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    existingUser.username = username;
  }

  if (name) existingUser.name = name;
  if (password) existingUser.password = password;
  if (course !== undefined) existingUser.course = course;
  if (contactNumber !== undefined) existingUser.contactNumber = contactNumber;

  users[userIndex] = existingUser;
  writeData(USERS_FILE, users);

  res.json({
    success: true,
    user: {
      id: existingUser.id,
      username: existingUser.username,
      name: existingUser.name,
      role: existingUser.role,
      course: existingUser.course,
      contactNumber: existingUser.contactNumber
    }
  });
});

app.delete('/api/users/:id', (req, res) => {
  const { id } = req.params;
  let users = readData(USERS_FILE);
  const user = users.find(u => u.id === id);

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  users = users.filter(u => u.id !== id);
  writeData(USERS_FILE, users);

  // Clean up associated attendance records for this student
  let attendance = readData(ATTENDANCE_FILE);
  attendance = attendance.filter(a => a.userId !== id);
  writeData(ATTENDANCE_FILE, attendance);

  res.json({ success: true, message: 'Student removed successfully' });
});


// Helper to automatically check and expire active sessions whose duration has elapsed
function checkAndExpireSessions() {
  const sessions = readData(SESSIONS_FILE);
  let changed = false;
  const now = Date.now();

  sessions.forEach(sess => {
    if (sess.active && sess.duration) {
      const createdAtMs = new Date(sess.createdAt).getTime();
      const durationMs = sess.duration * 60 * 1000;
      if (now - createdAtMs > durationMs) {
        sess.active = false;
        changed = true;
        console.log(`Session "${sess.title}" (${sess.id}) has expired. Setting active = false.`);
      }
    }
  });

  if (changed) {
    writeData(SESSIONS_FILE, sessions);
  }
}

// -------------------------------------------------------------
// SESSION MANAGEMENT APIs
// -------------------------------------------------------------
app.get('/api/sessions', (req, res) => {
  checkAndExpireSessions();
  const sessions = readData(SESSIONS_FILE);
  res.json(sessions);
});

app.post('/api/sessions', (req, res) => {
  const { title, latitude, longitude, radius, duration } = req.body;
  if (!title || latitude === undefined || longitude === undefined || !radius || !duration) {
    return res.status(400).json({ error: 'Session fields (title, latitude, longitude, radius, duration) are required' });
  }

  const sessions = readData(SESSIONS_FILE);
  const newSession = {
    id: 'sess_' + crypto.randomUUID().slice(0, 8),
    title,
    latitude: parseFloat(latitude),
    longitude: parseFloat(longitude),
    radius: parseInt(radius),
    duration: parseInt(duration),
    active: true,
    createdAt: new Date().toISOString()
  };

  sessions.push(newSession);
  writeData(SESSIONS_FILE, sessions);
  res.json({ success: true, session: newSession });
});

app.post('/api/sessions/:id/toggle', (req, res) => {
  checkAndExpireSessions();
  const { id } = req.params;
  const sessions = readData(SESSIONS_FILE);
  const session = sessions.find(s => s.id === id);

  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  session.active = !session.active;
  if (session.active) {
    session.createdAt = new Date().toISOString();
  }
  writeData(SESSIONS_FILE, sessions);
  res.json({ success: true, session });
});

app.delete('/api/sessions/:id', (req, res) => {
  const { id } = req.params;
  let sessions = readData(SESSIONS_FILE);
  sessions = sessions.filter(s => s.id !== id);
  writeData(SESSIONS_FILE, sessions);

  // Clean up associated attendance records for this session
  let attendance = readData(ATTENDANCE_FILE);
  attendance = attendance.filter(a => a.sessionId !== id);
  writeData(ATTENDANCE_FILE, attendance);

  res.json({ success: true });
});

app.put('/api/sessions/:id', (req, res) => {
  const { id } = req.params;
  const { title, latitude, longitude, radius, duration } = req.body;
  const sessions = readData(SESSIONS_FILE);
  const sessionIndex = sessions.findIndex(s => s.id === id);

  if (sessionIndex === -1) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const existingSession = sessions[sessionIndex];

  if (title) existingSession.title = title;
  if (latitude !== undefined) existingSession.latitude = parseFloat(latitude);
  if (longitude !== undefined) existingSession.longitude = parseFloat(longitude);
  if (radius !== undefined) existingSession.radius = parseInt(radius);
  if (duration !== undefined) existingSession.duration = parseInt(duration);

  sessions[sessionIndex] = existingSession;
  writeData(SESSIONS_FILE, sessions);

  res.json({ success: true, session: existingSession });
});

// -------------------------------------------------------------
// DYNAMIC CRYPTOGRAPHIC TOKEN GENERATION
// -------------------------------------------------------------
const TOKEN_LIFETIME_MS = 10000;
const TOKEN_GRACE_PERIOD_MS = 30000;

app.get('/api/token/generate/:sessionId', (req, res) => {
  checkAndExpireSessions();
  const { sessionId } = req.params;
  const sessions = readData(SESSIONS_FILE);
  const session = sessions.find(s => s.id === sessionId);

  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  if (!session.active) {
    return res.status(400).json({ error: 'Session is inactive' });
  }

  const timestamp = Date.now();
  const rawData = `${sessionId}:${timestamp}`;
  const hmac = crypto.createHmac('sha256', SERVER_SECRET).update(rawData).digest('hex');
  const token = `${sessionId}:${timestamp}:${hmac}`;

  // Return details to client
  res.json({
    token,
    expiresIn: TOKEN_LIFETIME_MS,
    serverTime: timestamp
  });
});

// -------------------------------------------------------------
// ATTENDANCE SUBMISSION & VERIFICATION
// -------------------------------------------------------------
app.post('/api/attendance/checkin', (req, res) => {
  checkAndExpireSessions();
  const { sessionId, token, latitude, longitude, deviceId, userId } = req.body;
  const ipAddress = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

  if (!sessionId || !token || !userId) {
    return res.status(400).json({ error: 'Missing session ID, token, or user ID' });
  }

  const users = readData(USERS_FILE);
  const user = users.find(u => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: 'Student user not found' });
  }

  const sessions = readData(SESSIONS_FILE);
  const session = sessions.find(s => s.id === sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }
  if (!session.active) {
    return res.status(400).json({ error: 'Session is closed for attendance' });
  }

  const attendance = readData(ATTENDANCE_FILE);
  // Prevent duplicate verified attendance, but allow retry after a flagged submission
  const existingVerifiedRecord = attendance.find(a => a.sessionId === sessionId && a.userId === userId && a.status === 'verified');
  if (existingVerifiedRecord) {
    return res.status(400).json({ error: 'You have already marked attendance for this session' });
  }

  // Initialize checks
  let isVerified = true;
  let flagReasons = [];

  // 1. DYNAMIC TOKEN CHECK (HMAC validation and timestamp validation)
  const tokenParts = token.split(':');
  if (tokenParts.length !== 3) {
    return res.status(400).json({ error: 'Malformed verification token' });
  }

  const [tSessionId, tTimestampStr, tSignature] = tokenParts;
  const tTimestamp = parseInt(tTimestampStr);

  // Check if token sessionId matches requested sessionId
  if (tSessionId !== sessionId) {
    return res.status(400).json({ error: 'Token is for a different session' });
  }

  // Recalculate HMAC signature to verify origin integrity
  const dataToVerify = `${tSessionId}:${tTimestampStr}`;
  const computedHmac = crypto.createHmac('sha256', SERVER_SECRET).update(dataToVerify).digest('hex');

  if (computedHmac !== tSignature) {
    return res.status(400).json({ error: 'Invalid cryptographic verification token' });
  }

  // Token time validity: flag expired tokens
  const now = Date.now();
  const timeDifference = now - tTimestamp;
  if (timeDifference > TOKEN_GRACE_PERIOD_MS) {
    flagReasons.push('token_expired');
    isVerified = false;
  }

  // 2. GEOLOCATION VERIFICATION
  let distance = null;
  if (latitude !== undefined && longitude !== undefined) {
    distance = calculateDistance(
      parseFloat(latitude),
      parseFloat(longitude),
      session.latitude,
      session.longitude
    );
    if (distance > session.radius) {
      flagReasons.push('outside_geofence');
      isVerified = false;
    }
  } else {
    flagReasons.push('missing_geolocation');
    isVerified = false;
  }

  // 3. DEVICE FINGERPRINT / PROXY LOCKCHECK
  // Flag device mismatch if student has a bound device that does not match current deviceId
  if (user.deviceId && deviceId && user.deviceId !== deviceId) {
    flagReasons.push('device_mismatch');
    isVerified = false;
  }

  // Check if the device ID used has already checked-in other accounts for this session
  if (deviceId) {
    const deviceDuplicate = attendance.find(a => a.sessionId === sessionId && a.deviceId === deviceId && a.userId !== userId);
    if (deviceDuplicate) {
      isVerified = false;
      flagReasons.push('device_shared_proxy');
      // Flag the duplicate record as well if not already flagged
      const duplicateRecord = attendance.find(a => a.sessionId === sessionId && a.deviceId === deviceId);
      if (duplicateRecord && !duplicateRecord.flagReasons.includes('device_shared_proxy')) {
        duplicateRecord.status = 'flagged';
        duplicateRecord.flagReasons.push('device_shared_proxy');
      }
    }
  }

  // Save attendance entry
  const newAttendance = {
    id: 'att_' + crypto.randomUUID().slice(0, 8),
    sessionId,
    userId,
    studentName: user.name,
    timestamp: new Date().toISOString(),
    latitude: latitude ? parseFloat(latitude) : null,
    longitude: longitude ? parseFloat(longitude) : null,
    distance: distance ? parseFloat(distance.toFixed(1)) : null,
    deviceId: deviceId || 'unknown',
    ipAddress,
    status: isVerified ? 'verified' : 'flagged',
    flagReasons
  };

  attendance.push(newAttendance);
  writeData(ATTENDANCE_FILE, attendance);

  if (!isVerified) {
    return res.status(400).json({
      error: 'Attendance flagged and recorded as suspicious.',
      reasons: flagReasons,
      log: newAttendance
    });
  }

  res.json({ success: true, message: 'Attendance marked successfully!', log: newAttendance });
});

// -------------------------------------------------------------
// ANALYTICS & LOG REPORTING APIs
// -------------------------------------------------------------
app.get('/api/attendance/session/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const attendance = readData(ATTENDANCE_FILE);
  const records = attendance.filter(a => a.sessionId === sessionId);
  res.json(records);
});

app.get('/api/attendance/stats', (req, res) => {
  const users = readData(USERS_FILE);
  const sessions = readData(SESSIONS_FILE);
  const attendance = readData(ATTENDANCE_FILE);

  const studentsCount = users.filter(u => u.role === 'student').length;
  const totalSessions = sessions.length;
  const totalLogs = attendance.length;
  const verifiedLogs = attendance.filter(a => a.status === 'verified').length;
  const flaggedLogs = attendance.filter(a => a.status === 'flagged').length;

  // Calculate session attendance rates
  const sessionStats = sessions.map(sess => {
    const sessRecords = attendance.filter(a => a.sessionId === sess.id);
    const present = sessRecords.length;
    const rate = studentsCount > 0 ? (present / studentsCount) * 100 : 0;
    const flagged = sessRecords.filter(r => r.status === 'flagged').length;

    return {
      sessionId: sess.id,
      title: sess.title,
      date: sess.createdAt.split('T')[0],
      presentCount: present,
      flaggedCount: flagged,
      rate: parseFloat(rate.toFixed(1))
    };
  });

  res.json({
    studentsCount,
    totalSessions,
    totalLogs,
    verifiedLogs,
    flaggedLogs,
    sessionStats
  });
});

// Export Attendance Logs to CSV format
app.get('/api/attendance/export/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  const sessions = readData(SESSIONS_FILE);
  const session = sessions.find(s => s.id === sessionId);

  if (!session) {
    return res.status(404).send('Session not found');
  }

  const attendance = readData(ATTENDANCE_FILE);
  const records = attendance.filter(a => a.sessionId === sessionId);

  // Build CSV payload
  let csv = 'Attendance ID,Student Name,User ID,Timestamp,Latitude,Longitude,Distance (m),Device UUID,IP Address,Status,Flag Reasons\n';
  records.forEach(r => {
    csv += `"${r.id}","${r.studentName}","${r.userId}","${r.timestamp}","${r.latitude || ''}","${r.longitude || ''}","${r.distance !== null ? r.distance : ''}","${r.deviceId}","${r.ipAddress}","${r.status}","${r.flagReasons.join(';')}"\n`;
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=attendance_${session.title.replace(/\s+/g, '_')}_${session.id}.csv`);
  res.status(200).send(csv);
});

// Start Server
app.listen(PORT, () => {
  console.log(`QRCodeAttend running at http://localhost:${PORT}`);
});
