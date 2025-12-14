const { db, init } = require('./db');
const bcrypt = require('bcrypt');

init();

async function seed() {
  db.get('SELECT id FROM users WHERE username = ?', ['admin'], async (err, row) => {
    if (err) {
      console.error('DB error:', err);
      process.exit(1);
    }
    if (row) {
      console.log('Admin user already exists (id=' + row.id + ')');
      process.exit(0);
    }

    try {
      const hash = await bcrypt.hash('password', 10);
      db.run('INSERT INTO users (username, password_hash, display_name) VALUES (?, ?, ?)', ['admin', hash, 'Admin'], function(err2) {
        if (err2) { console.error('Insert user error:', err2); process.exit(1); }
        const adminId = this.lastID;
        db.run('INSERT INTO topics (title, author_id) VALUES (?, ?)', ['Welcome to the forum', adminId], function(err3) {
          if (err3) { console.error('Insert topic error:', err3); process.exit(1); }
          const topicId = this.lastID;
          db.run('INSERT INTO posts (topic_id, author_id, content) VALUES (?, ?, ?)', [topicId, adminId, 'This is the first seeded post.'], function(err4) {
            if (err4) { console.error('Insert post error:', err4); process.exit(1); }
            console.log('Seeding complete. Admin user created with username: admin and password: password');
            process.exit(0);
          });
        });
      });
    } catch (e) {
      console.error('Hash error:', e);
      process.exit(1);
    }
  });
}

seed();
