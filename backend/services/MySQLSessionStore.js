const session = require("express-session");

class MySQLSessionStore extends session.Store {
  constructor(pool) {
    super();
    this.pool = pool;
  }

  async get(sid, callback) {
    try {
      const [rows] = await this.pool.execute(
        "SELECT data FROM sessions WHERE sid=? AND expires_at>NOW() LIMIT 1",
        [sid]
      );
      callback(null, rows.length ? JSON.parse(rows[0].data) : null);
    } catch (error) {
      callback(error);
    }
  }

  async set(sid, data, callback) {
    try {
      const maxAge = Number(process.env.SESSION_MAX_AGE || 28800000);
      await this.pool.execute(
        `INSERT INTO sessions (sid,data,expires_at)
         VALUES (?,?,DATE_ADD(NOW(),INTERVAL ? MILLISECOND))
         ON DUPLICATE KEY UPDATE data=VALUES(data),expires_at=VALUES(expires_at)`,
        [sid, JSON.stringify(data), maxAge]
      );
      callback && callback(null);
    } catch (error) {
      callback ? callback(error) : null;
    }
  }

  async destroy(sid, callback) {
    try {
      await this.pool.execute("DELETE FROM sessions WHERE sid=?", [sid]);
      callback && callback(null);
    } catch (error) {
      callback ? callback(error) : null;
    }
  }

  async touch(sid, data, callback) {
    try {
      const maxAge = Number(process.env.SESSION_MAX_AGE || 28800000);
      await this.pool.execute(
        `UPDATE sessions SET expires_at=DATE_ADD(NOW(),INTERVAL ? MILLISECOND)
         WHERE sid=?`,
        [maxAge, sid]
      );
      callback && callback(null);
    } catch (error) {
      callback ? callback(error) : null;
    }
  }
}

module.exports = MySQLSessionStore;
