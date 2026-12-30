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
      if (!rows.length) return callback(null, null);
      const data = typeof rows[0].data === "string"
        ? JSON.parse(rows[0].data)
        : rows[0].data;
      callback(null, data);
    } catch (error) {
      callback(error);
    }
  }

  async set(sid, data, callback) {
    try {
      const maxAge = Number(process.env.SESSION_MAX_AGE || 28800000);
      const expiresAt = new Date(Date.now() + maxAge);
      await this.pool.execute(
        `INSERT INTO sessions (sid,data,expires_at)
         VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE data=VALUES(data),expires_at=VALUES(expires_at)`,
        [sid, JSON.stringify(data), expiresAt]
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
      const expiresAt = new Date(Date.now() + maxAge);
      await this.pool.execute(
        "UPDATE sessions SET expires_at=? WHERE sid=?",
        [expiresAt, sid]
      );
      callback && callback(null);
    } catch (error) {
      callback ? callback(error) : null;
    }
  }
}

module.exports = MySQLSessionStore;
