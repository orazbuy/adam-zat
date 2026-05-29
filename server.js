const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const JWT_SECRET = process.env.JWT_SECRET || 'adam-zat-secret-2024';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/adamzat';
const PORT = process.env.PORT || 3000;

// ─── MongoDB Schemas ───────────────────────────────────────────────────────────

mongoose.connect(MONGO_URI).then(() => console.log('MongoDB connected')).catch(console.error);

const UserSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  friends: [{ type: String }],
  friendRequests: [{ type: String }],
  totalScore: { type: Number, default: 0 },
  gamesPlayed: { type: Number, default: 0 }
}, { timestamps: true });

const User = mongoose.model('User', UserSchema);

// ─── Auth Middleware ───────────────────────────────────────────────────────────

function authMiddleware(req, res, next) {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ─── Auth Routes ───────────────────────────────────────────────────────────────

app.post('/api/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
    if (username.length < 3) return res.status(400).json({ error: 'Username min 3 chars' });
    if (password.length < 4) return res.status(400).json({ error: 'Password min 4 chars' });

    const existing = await User.findOne({ username });
    if (existing) return res.status(400).json({ error: 'Username already taken' });

    const hashed = await bcrypt.hash(password, 10);
    const user = new User({ username, password: hashed });
    await user.save();

    const token = jwt.sign({ id: user._id, username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, username });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ error: 'User not found' });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ error: 'Wrong password' });

    const token = jwt.sign({ id: user._id, username }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, username });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/me', authMiddleware, async (req, res) => {
  const user = await User.findById(req.user.id).select('-password');
  res.json(user);
});

// ─── Friend Routes ─────────────────────────────────────────────────────────────

app.post('/api/friends/request', authMiddleware, async (req, res) => {
  try {
    const { targetUsername } = req.body;
    if (targetUsername === req.user.username) return res.status(400).json({ error: 'Cannot add yourself' });

    const target = await User.findOne({ username: targetUsername });
    if (!target) return res.status(404).json({ error: 'User not found' });

    if (target.friends.includes(req.user.username)) return res.status(400).json({ error: 'Already friends' });
    if (target.friendRequests.includes(req.user.username)) return res.status(400).json({ error: 'Request already sent' });

    target.friendRequests.push(req.user.username);
    await target.save();

    // Notify online user
    const targetSocket = onlineUsers.get(targetUsername);
    if (targetSocket) {
      io.to(targetSocket).emit('friendRequest', { from: req.user.username });
    }

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/friends/accept', authMiddleware, async (req, res) => {
  try {
    const { fromUsername } = req.body;
    const me = await User.findById(req.user.id);
    const them = await User.findOne({ username: fromUsername });

    if (!them) return res.status(404).json({ error: 'User not found' });

    me.friendRequests = me.friendRequests.filter(u => u !== fromUsername);
    if (!me.friends.includes(fromUsername)) me.friends.push(fromUsername);
    if (!them.friends.includes(req.user.username)) them.friends.push(req.user.username);

    await me.save();
    await them.save();

    const theirSocket = onlineUsers.get(fromUsername);
    if (theirSocket) io.to(theirSocket).emit('friendAccepted', { by: req.user.username });

    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/friends/decline', authMiddleware, async (req, res) => {
  try {
    const { fromUsername } = req.body;
    const me = await User.findById(req.user.id);
    me.friendRequests = me.friendRequests.filter(u => u !== fromUsername);
    await me.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/friends', authMiddleware, async (req, res) => {
  const me = await User.findById(req.user.id).select('-password');
  const friendsData = [];
  for (const f of me.friends) {
    const isOnline = onlineUsers.has(f);
    friendsData.push({ username: f, online: isOnline });
  }
  res.json({
    friends: friendsData,
    requests: me.friendRequests,
    totalScore: me.totalScore,
    gamesPlayed: me.gamesPlayed
  });
});

// ─── Kazakh Alphabet ───────────────────────────────────────────────────────────

const KAZAKH_LETTERS = [
  'А','Ә','Б','В','Г','Ғ','Д','Е','Ж','З',
  'И','К','Қ','Л','М','Н','Ң','О','Ө','П',
  'Р','С','Т','У','Ү','Ф','Х','Һ','Ш','Ы','І'
];

// ─── Game State ────────────────────────────────────────────────────────────────

const rooms = new Map();       // roomId -> room object
const onlineUsers = new Map(); // username -> socketId

function generateRoomId() {
  return Math.random().toString(36).substr(2, 6).toUpperCase();
}

function getRandomLetter() {
  return KAZAKH_LETTERS[Math.floor(Math.random() * KAZAKH_LETTERS.length)];
}

// ─── Socket.io ─────────────────────────────────────────────────────────────────

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('No token'));
  try {
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  const username = socket.user.username;
  onlineUsers.set(username, socket.id);
  console.log(`${username} connected`);

  // Notify friends
  socket.broadcast.emit('userOnline', { username });

  // ── Create Room ──────────────────────────────────────────────────────────────
  socket.on('createRoom', () => {
    const roomId = generateRoomId();
    const room = {
      id: roomId,
      host: username,
      players: [{ username, score: 0, ready: false }],
      status: 'waiting', // waiting | playing | scoring
      round: 0,
      letter: null,
      answers: {},
      timer: null
    };
    rooms.set(roomId, room);
    socket.join(roomId);
    socket.emit('roomCreated', { roomId, room: sanitizeRoom(room) });
  });

  // ── Join Room ────────────────────────────────────────────────────────────────
  socket.on('joinRoom', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room) return socket.emit('error', { message: 'Room not found' });
    if (room.status !== 'waiting') return socket.emit('error', { message: 'Game already started' });
    if (room.players.length >= 10) return socket.emit('error', { message: 'Room is full' });
    if (room.players.find(p => p.username === username)) {
      socket.join(roomId);
      return socket.emit('roomJoined', { roomId, room: sanitizeRoom(room) });
    }

    room.players.push({ username, score: 0, ready: false });
    socket.join(roomId);
    io.to(roomId).emit('roomUpdated', sanitizeRoom(room));
    socket.emit('roomJoined', { roomId, room: sanitizeRoom(room) });
  });

  // ── Invite Friend ────────────────────────────────────────────────────────────
  socket.on('inviteFriend', ({ friendUsername, roomId }) => {
    const friendSocket = onlineUsers.get(friendUsername);
    if (friendSocket) {
      io.to(friendSocket).emit('gameInvite', { from: username, roomId });
    }
  });

  // ── Start Game ───────────────────────────────────────────────────────────────
  socket.on('startGame', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.host !== username) return;
    if (room.players.length < 1) return;

    startRound(room);
  });

  // ── Submit Answers ───────────────────────────────────────────────────────────
  socket.on('submitAnswers', ({ roomId, answers }) => {
    const room = rooms.get(roomId);
    if (!room || room.status !== 'playing') return;

    room.answers[username] = answers;
    const player = room.players.find(p => p.username === username);
    if (player) player.ready = true;

    io.to(roomId).emit('playerReady', { username, readyCount: Object.keys(room.answers).length, total: room.players.length });

    // If all players submitted
    if (Object.keys(room.answers).length >= room.players.length) {
      if (room.timer) clearTimeout(room.timer);
      endRound(room);
    }
  });

  // ── Next Round ───────────────────────────────────────────────────────────────
  socket.on('nextRound', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room || room.host !== username) return;
    startRound(room);
  });

  // ── Leave Room ───────────────────────────────────────────────────────────────
  socket.on('leaveRoom', ({ roomId }) => {
    leaveRoom(socket, roomId, username);
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(username);
    socket.broadcast.emit('userOffline', { username });
    // Remove from rooms
    for (const [roomId, room] of rooms.entries()) {
      if (room.players.find(p => p.username === username)) {
        leaveRoom(socket, roomId, username);
      }
    }
    console.log(`${username} disconnected`);
  });
});

// ─── Game Logic ────────────────────────────────────────────────────────────────

const CATEGORIES = ['Адам', 'Зат', 'Жануар', 'Қала', 'Тағам', 'Көлік', 'Кино'];

function startRound(room) {
  room.status = 'playing';
  room.round++;
  room.letter = getRandomLetter();
  room.answers = {};
  room.players.forEach(p => p.ready = false);

  io.to(room.id).emit('roundStart', {
    round: room.round,
    letter: room.letter,
    categories: CATEGORIES,
    timeLimit: 45
  });

  // Auto-end after 45 seconds
  room.timer = setTimeout(() => {
    endRound(room);
  }, 45000);
}

function endRound(room) {
  room.status = 'scoring';

  // Calculate scores
  const scores = {};
  room.players.forEach(p => { scores[p.username] = 0; });

  CATEGORIES.forEach((cat, i) => {
    const categoryAnswers = {};
    room.players.forEach(p => {
      const ans = (room.answers[p.username]?.[i] || '').trim().toUpperCase();
      if (ans && ans.startsWith(room.letter)) {
        categoryAnswers[p.username] = ans;
      }
    });

    const answerers = Object.keys(categoryAnswers);
    const answerValues = Object.values(categoryAnswers);

    answerers.forEach(player => {
      const myAnswer = categoryAnswers[player];
      const others = answerValues.filter(a => a !== myAnswer || answerers.filter(p => categoryAnswers[p] === myAnswer).length > 1);
      const duplicateCount = answerValues.filter(a => a === myAnswer).length;

      if (answerers.length === 1) {
        // Only one person answered this category
        scores[player] += 15;
      } else if (duplicateCount > 1) {
        // Duplicate answer
        scores[player] += 5;
      } else {
        // Unique answer
        scores[player] += 10;
      }
    });
  });

  // Update total scores
  room.players.forEach(p => {
    p.score += scores[p.username] || 0;
  });

  io.to(room.id).emit('roundEnd', {
    answers: room.answers,
    roundScores: scores,
    totalScores: room.players.map(p => ({ username: p.username, score: p.score })),
    letter: room.letter,
    categories: CATEGORIES
  });

  // Save to DB async
  room.players.forEach(async p => {
    try {
      await User.findOneAndUpdate(
        { username: p.username },
        { $inc: { totalScore: scores[p.username] || 0 } }
      );
    } catch {}
  });
}

function leaveRoom(socket, roomId, username) {
  const room = rooms.get(roomId);
  if (!room) return;

  room.players = room.players.filter(p => p.username !== username);
  socket.leave(roomId);

  if (room.players.length === 0) {
    if (room.timer) clearTimeout(room.timer);
    rooms.delete(roomId);
  } else {
    if (room.host === username) room.host = room.players[0].username;
    io.to(roomId).emit('roomUpdated', sanitizeRoom(room));
    io.to(roomId).emit('playerLeft', { username });
  }
}

function sanitizeRoom(room) {
  return {
    id: room.id,
    host: room.host,
    players: room.players.map(p => ({ username: p.username, score: p.score, ready: p.ready })),
    status: room.status,
    round: room.round,
    letter: room.letter
  };
}

// ─── Start Server ──────────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`Adam Zat server running on port ${PORT}`);
});
