const express = require('express');
const path = require('path');
const bcrypt = require('bcrypt');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);

const { db, init } = require('./db');

init();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: __dirname }),
  secret: 'change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

// Use SESSION_SECRET from environment in production. Exit if not provided.
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  console.error('ERROR: SESSION_SECRET environment variable is not set. Set SESSION_SECRET before starting the server.');
  process.exit(1);
}

// Reconfigure session middleware to use the provided secret
// (replace previous middleware if needed)
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: __dirname }),
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

app.use(express.static(path.join(__dirname)));

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  res.status(401).json({ error: 'Unauthorized' });
}

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing fields' });
  try {
    const hash = await bcrypt.hash(password, 10);
    db.run('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)', [username, hash, username], function(err) {
      if (err) {
        if (req.headers.accept && req.headers.accept.indexOf('text/html') !== -1) return res.redirect('/register.html?error=username');
        return res.status(400).json({ error: 'Username taken' });
      }
      req.session.userId = this.lastID;
      req.session.username = username;
      if (req.is('application/x-www-form-urlencoded') || (req.headers.accept && req.headers.accept.indexOf('text/html') !== -1)) {
        return res.redirect('/');
      }
      res.json({ id: this.lastID, username });
    });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing fields' });
  db.get('SELECT id, password_hash FROM users WHERE username = ?', [username], async (err, row) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!row) return res.status(400).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) return res.status(400).json({ error: 'Invalid credentials' });
    req.session.userId = row.id;
    req.session.username = username;
    if (req.is('application/x-www-form-urlencoded') || (req.headers.accept && req.headers.accept.indexOf('text/html') !== -1)) {
      return res.redirect('/');
    }
    res.json({ id: row.id, username });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    if (req.is('application/x-www-form-urlencoded') || (req.headers.accept && req.headers.accept.indexOf('text/html') !== -1)) return res.redirect('/');
    res.json({ ok: true });
  });
});

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  db.get('SELECT id, username, display_name, created_at, bio FROM users WHERE id = ?', [req.session.userId], (err, user) => {
    if (err || !user) return res.json({ user: null });
    res.json({ user });
  });
});

app.get('/api/topics', (req, res) => {
  const sql = `SELECT t.id, t.title, t.created_at, u.username AS author, u.display_name AS display_name,
               (SELECT COUNT(*) FROM posts p WHERE p.topic_id = t.id) AS replies
               FROM topics t JOIN users u ON t.author_id = u.id
               ORDER BY t.created_at DESC`;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    res.json(rows);
  });
});

app.get('/api/sections/:id/topics', (req, res) => {
  const sectionId = parseInt(req.params.id, 10);
  const sql = `SELECT t.id, t.title, t.created_at, u.username AS author, u.display_name AS display_name,
               (SELECT COUNT(*) FROM posts p WHERE p.topic_id = t.id) AS replies
               FROM topics t JOIN users u ON t.author_id = u.id
               WHERE t.section_id = ?
               ORDER BY t.created_at DESC`;
  db.all(sql, [sectionId], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    res.json(rows);
  });
});

app.post('/api/topics', requireAuth, (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) return res.status(400).json({ error: 'Missing fields' });
  db.run('INSERT INTO topics (title, author_id) VALUES (?, ?)', [title, req.session.userId], function(err) {
    if (err) return res.status(500).json({ error: 'Server error' });
    const topicId = this.lastID;
    db.run('INSERT INTO posts (topic_id, author_id, content) VALUES (?, ?, ?)', [topicId, req.session.userId, content], function(err2) {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json({ id: topicId, title });
    });
  });
});

app.get('/api/topics/:id', (req, res) => {
  const topicId = parseInt(req.params.id, 10);
  db.get('SELECT t.id, t.title, u.username AS author, u.display_name AS display_name, t.created_at FROM topics t JOIN users u ON t.author_id = u.id WHERE t.id = ?', [topicId], (err, topic) => {
    if (err || !topic) return res.status(404).json({ error: 'Not found' });
    db.all('SELECT p.id, p.content, p.created_at, u.username AS author, u.display_name AS display_name FROM posts p JOIN users u ON p.author_id = u.id WHERE p.topic_id = ? ORDER BY p.created_at ASC', [topicId], (err2, posts) => {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json({ topic, posts });
    });
  });
});

app.get('/api/users/:username', (req, res) => {
  const username = req.params.username;
  db.get('SELECT id, username, created_at, bio, display_name FROM users WHERE username = ?', [username], (err, user) => {
    if (err || !user) return res.status(404).json({ error: 'Not found' });
    db.get('SELECT COUNT(*) AS topics FROM topics WHERE author_id = ?', [user.id], (err2, trow) => {
      if (err2) return res.status(500).json({ error: 'Server error' });
      db.get('SELECT COUNT(*) AS posts FROM posts WHERE author_id = ?', [user.id], (err3, prow) => {
        if (err3) return res.status(500).json({ error: 'Server error' });
        res.json({ id: user.id, username: user.username, display_name: user.display_name, created_at: user.created_at, bio: user.bio, topics: trow.topics, posts: prow.posts });
      });
    });
  });
});

// Messaging endpoints
app.post('/api/messages/send', requireAuth, (req, res) => {
  const { to, content } = req.body;
  if (!to || !content) return res.status(400).json({ error: 'Missing fields' });
  db.get('SELECT id FROM users WHERE username = ?', [to], (err, user) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!user) return res.status(404).json({ error: 'Recipient not found' });
    db.run('INSERT INTO messages (sender_id, recipient_id, content) VALUES (?, ?, ?)', [req.session.userId, user.id, content], function(err2) {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json({ id: this.lastID });
    });
  });
});

app.get('/api/messages/inbox', requireAuth, (req, res) => {
  const sql = `SELECT m.id, m.content, m.is_read, m.created_at, u.username AS sender, u.display_name AS sender_display
               FROM messages m JOIN users u ON m.sender_id = u.id
               WHERE m.recipient_id = ?
               ORDER BY m.created_at DESC`;
  db.all(sql, [req.session.userId], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    res.json(rows);
  });
});

app.get('/api/messages/sent', requireAuth, (req, res) => {
  const sql = `SELECT m.id, m.content, m.is_read, m.created_at, u.username AS recipient, u.display_name AS recipient_display
               FROM messages m JOIN users u ON m.recipient_id = u.id
               WHERE m.sender_id = ?
               ORDER BY m.created_at DESC`;
  db.all(sql, [req.session.userId], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    res.json(rows);
  });
});

app.post('/api/messages/:id/read', requireAuth, (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  db.get('SELECT recipient_id FROM messages WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!row) return res.status(404).json({ error: 'Not found' });
    if (row.recipient_id !== req.session.userId) return res.status(403).json({ error: 'Forbidden' });
    db.run('UPDATE messages SET is_read = 1 WHERE id = ?', [id], function(err2) {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json({ ok: true });
    });
  });
});

// Mark all messages in a thread from :username to current user as read
app.post('/api/messages/thread/:username/read', requireAuth, (req, res) => {
  const other = req.params.username;
  db.get('SELECT id FROM users WHERE username = ?', [other], (err, user) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!user) return res.status(404).json({ error: 'User not found' });
    db.run('UPDATE messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ?', [user.id, req.session.userId], function(err2) {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json({ ok: true });
    });
  });
});

// Thread between current user and another by username
app.get('/api/messages/thread/:username', requireAuth, (req, res) => {
  const other = req.params.username;
  db.get('SELECT id FROM users WHERE username = ?', [other], (err, user) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const sql = `SELECT m.id, m.sender_id, m.recipient_id, m.content, m.created_at, u.username AS sender
                 FROM messages m JOIN users u ON m.sender_id = u.id
                 WHERE (m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?)
                 ORDER BY m.created_at ASC`;
    db.all(sql, [req.session.userId, user.id, user.id, req.session.userId], (err2, rows) => {
      if (err2) return res.status(500).json({ error: 'Server error' });
      res.json(rows);
    });
  });
});

app.put('/api/users/me', requireAuth, (req, res) => {
  const { display_name, bio } = req.body;
  const userId = req.session.userId;
  if (typeof display_name === 'undefined' && typeof bio === 'undefined') return res.status(400).json({ error: 'Nothing to update' });
  if (display_name && display_name.length > 25) return res.status(400).json({ error: 'Display name too long' });
  const updates = [];
  const params = [];
  if (typeof display_name !== 'undefined') { updates.push('display_name = ?'); params.push(display_name); }
  if (typeof bio !== 'undefined') { updates.push('bio = ?'); params.push(bio); }
  params.push(userId);
  const sql = `UPDATE users SET ${updates.join(', ')} WHERE id = ?`;
  db.run(sql, params, function(err2) {
    if (err2) return res.status(500).json({ error: 'Server error' });
    db.get('SELECT id, username, display_name, created_at, bio FROM users WHERE id = ?', [userId], (err3, user) => {
      if (err3 || !user) return res.status(500).json({ error: 'Server error' });
      res.json({ user });
    });
  });
});

app.post('/api/topics/:id/posts', requireAuth, (req, res) => {
  const topicId = parseInt(req.params.id, 10);
  const { content } = req.body;
  if (!content) return res.status(400).json({ error: 'Missing content' });
  db.run('INSERT INTO posts (topic_id, author_id, content) VALUES (?, ?, ?)', [topicId, req.session.userId, content], function(err) {
    if (err) return res.status(500).json({ error: 'Server error' });
    res.json({ id: this.lastID });
  });
});

const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => console.log(`Server started on http://${HOST}:${PORT}`));
