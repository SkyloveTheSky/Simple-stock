const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { DEFAULT_CURRENCY } = require("../constants");

function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  migrate(db);
  return db;
}

function migrate(db) {
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  db.exec(schema);

  const applied = db.prepare("SELECT id FROM schema_migrations WHERE id = 1").get();
  if (!applied) {
    const insertSetting = db.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
    );
    insertSetting.run("organization_name", "Mon organisation");
    insertSetting.run("server_port", "3847");
    db.prepare("INSERT INTO schema_migrations (id) VALUES (1)").run();
  }

  const columns = db.prepare("PRAGMA table_info(products)").all();
  if (!columns.some((column) => column.name === "unit_price")) {
    db.exec("ALTER TABLE products ADD COLUMN unit_price REAL NOT NULL DEFAULT 0");
  }
  if (!columns.some((column) => column.name === "location")) {
    db.exec("ALTER TABLE products ADD COLUMN location TEXT");
  }
  if (!columns.some((column) => column.name === "barcode")) {
    db.exec("ALTER TABLE products ADD COLUMN barcode TEXT");
  }

  db.exec("CREATE INDEX IF NOT EXISTS idx_products_location ON products(location)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode)");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_unique ON products(barcode) WHERE barcode IS NOT NULL AND barcode != ''"
  );

  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").run(
    "currency",
    DEFAULT_CURRENCY
  );
}

function getSetting(db, key, fallback = "") {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : fallback;
}

function setSetting(db, key, value) {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, String(value));
}

function writeAudit(db, userId, action, details) {
  db.prepare(
    "INSERT INTO audit_log (user_id, action, details) VALUES (?, ?, ?)"
  ).run(userId || null, action, details ? JSON.stringify(details) : null);
}

module.exports = {
  openDatabase,
  getSetting,
  setSetting,
  writeAudit,
};
