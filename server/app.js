const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const { openDatabase, getSetting, setSetting, writeAudit } = require("./db");
const {
  hashPassword,
  publicUser,
  destroySession,
  authRequired,
  requireRoles,
  login,
  countUsers,
} = require("./auth");
const { applyMovement } = require("./stock");
const { nextReference, resolveReference } = require("./reference");
const {
  listInventories,
  getOpenInventory,
  getInventoryDetail,
  createInventory,
  saveCounts,
  validateInventory,
  cancelInventory,
} = require("./inventory");
const { seedDemoData } = require("./demo");
const { buildExport, importDataset } = require("./spreadsheet");
const {
  listDocuments,
  getDocumentDetail,
  createDocument,
  saveDocument,
  validateDocument,
  cancelDocument,
  listSuppliers,
} = require("./documents");
const {
  ROLES,
  WRITE_CATALOG,
  WRITE_MOVEMENTS,
  READ_ALL,
  DEFAULT_CURRENCY,
  CURRENCIES,
} = require("./constants");
const {
  httpError,
  asyncHandler,
  parseId,
  requireString,
  optionalString,
  requireNumber,
} = require("./http");

function mapProduct(row) {
  return {
    id: row.id,
    reference: row.reference,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name || null,
    unit: row.unit,
    unitPrice: Number(row.unit_price || 0),
    alertThreshold: row.alert_threshold,
    quantity: row.quantity,
    location: row.location || "",
    barcode: row.barcode || "",
    stockValue: Number(row.quantity) * Number(row.unit_price || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lowStock: Number(row.quantity) <= Number(row.alert_threshold),
  };
}

function normalizeBarcode(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function assertBarcodeAvailable(db, barcode, exceptId = null) {
  if (!barcode) return;
  const existing = db
    .prepare("SELECT id, name FROM products WHERE barcode = ? COLLATE NOCASE")
    .get(barcode);
  if (existing && existing.id !== exceptId) {
    throw httpError(409, `Ce code-barres est déjà utilisé par « ${existing.name} ».`);
  }
}

function productSelect() {
  return `SELECT p.*, c.name AS category_name
          FROM products p
          LEFT JOIN categories c ON c.id = p.category_id`;
}

function createApp({ dbPath, dataDir }) {
  let db = openDatabase(dbPath);
  const app = express();

  app.locals.db = db;
  app.locals.dbPath = dbPath;
  app.locals.dataDir = dataDir;

  app.use(cors({ exposedHeaders: ["Content-Disposition"] }));
  app.use(express.json({ limit: "20mb" }));

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      organizationName: getSetting(db, "organization_name", "Mon organisation"),
      currency: getSetting(db, "currency", DEFAULT_CURRENCY),
      needsAdmin: countUsers(db) === 0,
    });
  });

  app.get("/api/setup/status", (req, res) => {
    res.json({
      needsAdmin: countUsers(db) === 0,
      organizationName: getSetting(db, "organization_name", "Mon organisation"),
    });
  });

  app.post(
    "/api/setup/admin",
    asyncHandler((req, res) => {
      if (countUsers(db) > 0) {
        throw httpError(409, "Un administrateur existe déjà.");
      }
      const username = requireString(req.body.username, "L'identifiant", { max: 40 });
      const displayName = requireString(req.body.displayName, "Le nom", { max: 80 });
      const password = requireString(req.body.password, "Le mot de passe", {
        min: 6,
        max: 80,
      });
      const organizationName = optionalString(req.body.organizationName, 80);

      const result = db
        .prepare(
          `INSERT INTO users (username, display_name, password_hash, role, active)
           VALUES (?, ?, ?, 'admin', 1)`
        )
        .run(username, displayName, hashPassword(password));

      if (organizationName) {
        setSetting(db, "organization_name", organizationName);
      }

      writeAudit(db, result.lastInsertRowid, "creation_admin", { username });
      const session = login(db, username, password);
      res.status(201).json(session);
    })
  );

  app.post(
    "/api/auth/login",
    asyncHandler((req, res) => {
      res.json(login(db, req.body.username, req.body.password));
    })
  );

  const currentDb = () => db;

  app.post("/api/auth/logout", authRequired(currentDb), (req, res) => {
    destroySession(db, req.token);
    res.json({ ok: true });
  });

  app.get("/api/auth/me", authRequired(currentDb), (req, res) => {
    res.json({
      user: publicUser(req.user),
      organizationName: getSetting(db, "organization_name", "Mon organisation"),
      currency: getSetting(db, "currency", DEFAULT_CURRENCY),
    });
  });

  app.get("/api/dashboard", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const productCount = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
    const categoryCount = db.prepare("SELECT COUNT(*) AS n FROM categories").get().n;
    const alertCount = db
      .prepare("SELECT COUNT(*) AS n FROM products WHERE quantity <= alert_threshold")
      .get().n;
    const ruptureCount = db
      .prepare("SELECT COUNT(*) AS n FROM products WHERE quantity <= 0")
      .get().n;
    const stockValue = db
      .prepare("SELECT COALESCE(SUM(quantity * unit_price), 0) AS n FROM products")
      .get().n;
    const recentMovements = db
      .prepare(
        `SELECT m.*, p.name AS product_name, p.reference, p.unit, u.display_name AS user_name
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN users u ON u.id = m.user_id
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 8`
      )
      .all();
    const alerts = db
      .prepare(
        `${productSelect()}
         WHERE p.quantity <= p.alert_threshold
         ORDER BY p.quantity ASC, p.name ASC
         LIMIT 8`
      )
      .all()
      .map(mapProduct);
    const ruptures = db
      .prepare(
        `${productSelect()}
         WHERE p.quantity <= 0
         ORDER BY p.name COLLATE NOCASE
         LIMIT 8`
      )
      .all()
      .map(mapProduct);
    const draftDocuments = db
      .prepare("SELECT COUNT(*) AS n FROM stock_documents WHERE status = 'brouillon'")
      .get().n;

    const valueByCategory = db
      .prepare(
        `SELECT COALESCE(c.name, 'Sans catégorie') AS name,
                COALESCE(SUM(p.quantity * p.unit_price), 0) AS value,
                COUNT(p.id) AS product_count
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         GROUP BY c.id
         ORDER BY value DESC, name COLLATE NOCASE`
      )
      .all()
      .map((row) => ({
        name: row.name,
        value: Number(row.value),
        productCount: Number(row.product_count),
      }));

    const movementRows = db
      .prepare(
        `SELECT date(created_at) AS day, type, COUNT(*) AS n
         FROM stock_movements
         WHERE date(created_at) >= date('now', '-29 days')
         GROUP BY day, type`
      )
      .all();
    const movementsByDay = new Map();
    for (const row of movementRows) {
      const current = movementsByDay.get(row.day) || {
        date: row.day,
        entrees: 0,
        sorties: 0,
        ajustements: 0,
      };
      if (row.type === "entree") current.entrees = Number(row.n);
      if (row.type === "sortie") current.sorties = Number(row.n);
      if (row.type === "ajustement") current.ajustements = Number(row.n);
      movementsByDay.set(row.day, current);
    }
    const movements30Days = [];
    for (let offset = 29; offset >= 0; offset -= 1) {
      const day = new Date();
      day.setUTCDate(day.getUTCDate() - offset);
      const key = day.toISOString().slice(0, 10);
      movements30Days.push(
        movementsByDay.get(key) || {
          date: key,
          entrees: 0,
          sorties: 0,
          ajustements: 0,
        }
      );
    }

    const stockStatus = {
      ok: db
        .prepare(
          "SELECT COUNT(*) AS n FROM products WHERE quantity > 0 AND quantity > alert_threshold"
        )
        .get().n,
      alert: db
        .prepare(
          "SELECT COUNT(*) AS n FROM products WHERE quantity > 0 AND quantity <= alert_threshold"
        )
        .get().n,
      rupture: ruptureCount,
    };

    res.json({
      productCount,
      categoryCount,
      alertCount,
      ruptureCount,
      stockValue,
      currency: getSetting(db, "currency", DEFAULT_CURRENCY),
      openInventory: getOpenInventory(db),
      recentMovements: recentMovements.map(mapMovement),
      alerts,
      ruptures,
      draftDocuments,
      valueByCategory,
      movements30Days,
      stockStatus,
    });
  });

  app.get("/api/categories", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, COUNT(p.id) AS product_count
         FROM categories c
         LEFT JOIN products p ON p.category_id = c.id
         GROUP BY c.id
         ORDER BY c.name COLLATE NOCASE`
      )
      .all();
    res.json(
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        productCount: row.product_count,
        createdAt: row.created_at,
      }))
    );
  });

  app.post(
    "/api/categories",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const name = requireString(req.body.name, "Le nom de la catégorie", { max: 80 });
      try {
        const result = db.prepare("INSERT INTO categories (name) VALUES (?)").run(name);
        writeAudit(db, req.user.id, "categorie_creation", { name });
        res.status(201).json({ id: result.lastInsertRowid, name, productCount: 0 });
      } catch (error) {
        if (String(error.message).includes("UNIQUE")) {
          throw httpError(409, "Cette catégorie existe déjà.");
        }
        throw error;
      }
    })
  );

  app.patch(
    "/api/categories/:id",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const name = requireString(req.body.name, "Le nom de la catégorie", { max: 80 });
      const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Catégorie introuvable.");
      try {
        db.prepare("UPDATE categories SET name = ? WHERE id = ?").run(name, id);
      } catch (error) {
        if (String(error.message).includes("UNIQUE")) {
          throw httpError(409, "Cette catégorie existe déjà.");
        }
        throw error;
      }
      writeAudit(db, req.user.id, "categorie_modification", { id, name });
      res.json({ id, name });
    })
  );

  app.delete(
    "/api/categories/:id",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const existing = db.prepare("SELECT * FROM categories WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Catégorie introuvable.");
      const used = db
        .prepare("SELECT COUNT(*) AS n FROM products WHERE category_id = ?")
        .get(id).n;
      if (used > 0) {
        throw httpError(409, "Impossible de supprimer une catégorie encore utilisée.");
      }
      db.prepare("DELETE FROM categories WHERE id = ?").run(id);
      writeAudit(db, req.user.id, "categorie_suppression", { id, name: existing.name });
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/products/next-reference",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const categoryId = req.query.categoryId ? parseId(req.query.categoryId) : null;
      res.json({ reference: nextReference(db, categoryId) });
    })
  );

  app.get(
    "/api/products/lookup",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    asyncHandler((req, res) => {
      const code = requireString(req.query.code, "Le code", { max: 80 });
      const row = db
        .prepare(
          `${productSelect()}
           WHERE p.barcode = ? COLLATE NOCASE OR p.reference = ? COLLATE NOCASE
           LIMIT 1`
        )
        .get(code, code);
      if (!row) throw httpError(404, "Aucun article ne correspond à ce code.");
      res.json(mapProduct(row));
    })
  );

  app.get("/api/locations", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const rows = db
      .prepare(
        `SELECT DISTINCT location
         FROM products
         WHERE location IS NOT NULL AND TRIM(location) != ''
         ORDER BY location COLLATE NOCASE`
      )
      .all();
    res.json(rows.map((row) => row.location));
  });

  app.get("/api/products", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const q = String(req.query.q || "").trim();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const location = String(req.query.location || "").trim();
    const clauses = [];
    const params = [];

    if (q) {
      clauses.push("(p.reference LIKE ? OR p.name LIKE ? OR p.barcode LIKE ? OR p.location LIKE ?)");
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (categoryId) {
      clauses.push("p.category_id = ?");
      params.push(categoryId);
    }
    if (location === "none") {
      clauses.push("(p.location IS NULL OR TRIM(p.location) = '')");
    } else if (location) {
      clauses.push("p.location = ? COLLATE NOCASE");
      params.push(location);
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(`${productSelect()} ${where} ORDER BY p.name COLLATE NOCASE`)
      .all(...params);
    res.json(rows.map(mapProduct));
  });

  app.get(
    "/api/products/:id",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const row = db.prepare(`${productSelect()} WHERE p.id = ?`).get(id);
      if (!row) throw httpError(404, "Article introuvable.");
      const movements = db
        .prepare(
          `SELECT m.*, p.name AS product_name, p.reference, p.unit, u.display_name AS user_name
           FROM stock_movements m
           JOIN products p ON p.id = m.product_id
           JOIN users u ON u.id = m.user_id
           WHERE m.product_id = ?
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 50`
        )
        .all(id)
        .map(mapMovement);
      res.json({ ...mapProduct(row), movements });
    })
  );

  app.post(
    "/api/products",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const payload = readProductPayload(req.body, { requireReference: false });
      if (payload.categoryId) {
        const category = db
          .prepare("SELECT id FROM categories WHERE id = ?")
          .get(payload.categoryId);
        if (!category) throw httpError(400, "Catégorie introuvable.");
      }
      try {
        const created = db.transaction(() => {
          const reference = resolveReference(db, payload);
          assertBarcodeAvailable(db, payload.barcode);
          const result = db
            .prepare(
              `INSERT INTO products (reference, name, category_id, unit, unit_price, alert_threshold, quantity, location, barcode)
               VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
            )
            .run(
              reference,
              payload.name,
              payload.categoryId,
              payload.unit,
              payload.unitPrice,
              payload.alertThreshold,
              payload.location || null,
              payload.barcode
            );
          writeAudit(db, req.user.id, "article_creation", {
            reference,
            name: payload.name,
          });
          return db
            .prepare(`${productSelect()} WHERE p.id = ?`)
            .get(result.lastInsertRowid);
        })();
        res.status(201).json(mapProduct(created));
      } catch (error) {
        if (error.status) throw error;
        if (String(error.message).includes("UNIQUE")) {
          throw httpError(409, "Cette référence ou ce code-barres existe déjà.");
        }
        throw error;
      }
    })
  );

  app.patch(
    "/api/products/:id",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Article introuvable.");
      const payload = readProductPayload(req.body);
      if (payload.categoryId) {
        const category = db
          .prepare("SELECT id FROM categories WHERE id = ?")
          .get(payload.categoryId);
        if (!category) throw httpError(400, "Catégorie introuvable.");
      }
      try {
        assertBarcodeAvailable(db, payload.barcode, id);
        db.prepare(
          `UPDATE products
           SET reference = ?, name = ?, category_id = ?, unit = ?, unit_price = ?, alert_threshold = ?, location = ?, barcode = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          payload.reference,
          payload.name,
          payload.categoryId,
          payload.unit,
          payload.unitPrice,
          payload.alertThreshold,
          payload.location || null,
          payload.barcode,
          id
        );
      } catch (error) {
        if (error.status) throw error;
        if (String(error.message).includes("UNIQUE")) {
          throw httpError(409, "Cette référence ou ce code-barres existe déjà.");
        }
        throw error;
      }
      writeAudit(db, req.user.id, "article_modification", { id, reference: payload.reference });
      const row = db.prepare(`${productSelect()} WHERE p.id = ?`).get(id);
      res.json(mapProduct(row));
    })
  );

  app.delete(
    "/api/products/:id",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Article introuvable.");
      const used = db
        .prepare("SELECT COUNT(*) AS n FROM stock_movements WHERE product_id = ?")
        .get(id).n;
      if (used > 0) {
        throw httpError(
          409,
          "Impossible de supprimer un article qui a déjà des mouvements."
        );
      }
      const inventoried = db
        .prepare("SELECT COUNT(*) AS n FROM inventory_lines WHERE product_id = ?")
        .get(id).n;
      if (inventoried > 0) {
        throw httpError(
          409,
          "Impossible de supprimer un article déjà présent dans un inventaire."
        );
      }
      const documented = db
        .prepare("SELECT COUNT(*) AS n FROM stock_document_lines WHERE product_id = ?")
        .get(id).n;
      if (documented > 0) {
        throw httpError(
          409,
          "Impossible de supprimer un article déjà présent dans un bon."
        );
      }
      db.prepare("DELETE FROM products WHERE id = ?").run(id);
      writeAudit(db, req.user.id, "article_suppression", {
        id,
        reference: existing.reference,
      });
      res.json({ ok: true });
    })
  );

  app.get("/api/stock", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const rows = db
      .prepare(`${productSelect()} ORDER BY p.name COLLATE NOCASE`)
      .all()
      .map(mapProduct);
    res.json(rows);
  });

  app.get("/api/alerts", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const rows = db
      .prepare(
        `${productSelect()}
         WHERE p.quantity <= p.alert_threshold
         ORDER BY p.quantity ASC, p.name ASC`
      )
      .all()
      .map(mapProduct);
    res.json(rows);
  });

  app.get("/api/movements", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const clauses = [];
    const params = [];
    if (req.query.productId) {
      clauses.push("m.product_id = ?");
      params.push(Number(req.query.productId));
    }
    if (req.query.type) {
      clauses.push("m.type = ?");
      params.push(String(req.query.type));
    }
    if (req.query.userId) {
      clauses.push("m.user_id = ?");
      params.push(Number(req.query.userId));
    }
    if (req.query.from) {
      clauses.push("date(m.created_at) >= date(?)");
      params.push(String(req.query.from));
    }
    if (req.query.to) {
      clauses.push("date(m.created_at) <= date(?)");
      params.push(String(req.query.to));
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db
      .prepare(
        `SELECT m.*, p.name AS product_name, p.reference, p.unit, u.display_name AS user_name
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         JOIN users u ON u.id = m.user_id
         ${where}
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT 5000`
      )
      .all(...params);
    res.json(rows.map(mapMovement));
  });

  app.post(
    "/api/movements",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const productId = parseId(req.body.productId);
      const type = String(req.body.type || "");
      const quantity = requireNumber(req.body.quantity, "La quantité");
      const reason = optionalString(req.body.reason, 200);
      const movement = applyMovement(db, {
        productId,
        type,
        quantity,
        reason,
        userId: req.user.id,
      });
      if (type === "ajustement") {
        writeAudit(db, req.user.id, "ajustement", {
          productId,
          quantityAfter: movement.quantityAfter,
        });
      }
      res.status(201).json(movement);
    })
  );

  app.post(
    "/api/movements/batch",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const type = String(req.body.type || "");
      if (!["entree", "sortie"].includes(type)) {
        throw httpError(400, "Le mouvement groupé accepte une entrée ou une sortie.");
      }
      const reason = optionalString(req.body.reason, 200);
      const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
      if (!lines.length) throw httpError(400, "Ajoutez au moins un article.");
      const run = db.transaction(() => {
        const results = [];
        const seen = new Set();
        for (const [index, line] of lines.entries()) {
          const productId = parseId(line.productId);
          if (seen.has(productId)) {
            throw httpError(400, "Un article ne peut apparaître qu'une fois.");
          }
          seen.add(productId);
          const quantity = requireNumber(line.quantity, `La quantité de la ligne ${index + 1}`);
          results.push(
            applyMovement(db, {
              productId,
              type,
              quantity,
              reason,
              userId: req.user.id,
            })
          );
        }
        return results;
      });
      res.status(201).json({ type, reason, movements: run() });
    })
  );

  app.patch(
    "/api/products/:id/warehouse",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Article introuvable.");
      const location = optionalString(req.body.location, 80);
      const barcode = normalizeBarcode(req.body.barcode);
      if (barcode && barcode.length > 80) {
        throw httpError(400, "Le code-barres est trop long.");
      }
      assertBarcodeAvailable(db, barcode, id);
      db.prepare(
        `UPDATE products
         SET location = ?, barcode = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(location || null, barcode, id);
      writeAudit(db, req.user.id, "article_magasin", { id, location, barcode });
      const row = db.prepare(`${productSelect()} WHERE p.id = ?`).get(id);
      res.json(mapProduct(row));
    })
  );

  app.get("/api/suppliers", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    res.json(listSuppliers(db));
  });

  app.get("/api/documents", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const type = req.query.type ? String(req.query.type) : "";
    const status = req.query.status ? String(req.query.status) : "";
    if (type && !["reception", "preparation"].includes(type)) {
      throw httpError(400, "Type de bon invalide.");
    }
    if (status && !["brouillon", "valide", "annule"].includes(status)) {
      throw httpError(400, "Statut de bon invalide.");
    }
    res.json(listDocuments(db, type || null, status || null));
  });

  app.get(
    "/api/documents/:id",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    asyncHandler((req, res) => {
      res.json(getDocumentDetail(db, parseId(req.params.id)));
    })
  );

  app.post(
    "/api/documents",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const document = createDocument(db, {
        type: String(req.body.type || ""),
        supplierName: optionalString(req.body.supplierName, 80),
        documentDate: optionalString(req.body.documentDate, 20),
        notes: optionalString(req.body.notes, 200),
        lines: req.body.lines,
        userId: req.user.id,
      });
      res.status(201).json(document);
    })
  );

  app.patch(
    "/api/documents/:id",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      res.json(
        saveDocument(db, parseId(req.params.id), {
          supplierName: optionalString(req.body.supplierName, 80),
          documentDate: optionalString(req.body.documentDate, 20),
          notes: optionalString(req.body.notes, 200),
          lines: req.body.lines,
          userId: req.user.id,
        })
      );
    })
  );

  app.post(
    "/api/documents/:id/validate",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      res.json(validateDocument(db, parseId(req.params.id), req.user.id));
    })
  );

  app.post(
    "/api/documents/:id/cancel",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      res.json(cancelDocument(db, parseId(req.params.id), req.user.id));
    })
  );

  app.get("/api/inventories", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    const status = req.query.status ? String(req.query.status) : "";
    if (status && !["en_cours", "valide", "annule"].includes(status)) {
      throw httpError(400, "Statut d'inventaire invalide.");
    }
    res.json(listInventories(db, status || null));
  });

  app.get(
    "/api/inventories/open",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    (req, res) => {
      res.json(getOpenInventory(db));
    }
  );

  app.get(
    "/api/inventories/:id",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    asyncHandler((req, res) => {
      res.json(getInventoryDetail(db, parseId(req.params.id)));
    })
  );

  app.post(
    "/api/inventories",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const name = requireString(req.body.name, "Le nom de l'inventaire", { max: 80 });
      const notes = optionalString(req.body.notes, 200);
      const categoryId = req.body.categoryId ? parseId(req.body.categoryId) : null;
      const inventory = createInventory(db, {
        name,
        categoryId,
        notes,
        userId: req.user.id,
      });
      res.status(201).json(inventory);
    })
  );

  app.patch(
    "/api/inventories/:id/lines",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      const inventory = saveCounts(db, parseId(req.params.id), req.body.lines, req.user.id);
      res.json(inventory);
    })
  );

  app.post(
    "/api/inventories/:id/validate",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      res.json(validateInventory(db, parseId(req.params.id), req.user.id));
    })
  );

  app.post(
    "/api/inventories/:id/cancel",
    authRequired(currentDb),
    requireRoles(...WRITE_MOVEMENTS),
    asyncHandler((req, res) => {
      res.json(cancelInventory(db, parseId(req.params.id), req.user.id));
    })
  );

  app.get("/api/users", authRequired(currentDb), requireRoles(ROLES.ADMIN), (req, res) => {
    const rows = db
      .prepare("SELECT * FROM users ORDER BY display_name COLLATE NOCASE")
      .all();
    res.json(rows.map(publicUser));
  });

  app.post(
    "/api/users",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    asyncHandler((req, res) => {
      const username = requireString(req.body.username, "L'identifiant", { max: 40 });
      const displayName = requireString(req.body.displayName, "Le nom", { max: 80 });
      const password = requireString(req.body.password, "Le mot de passe", {
        min: 6,
        max: 80,
      });
      const role = String(req.body.role || "");
      if (!Object.values(ROLES).includes(role)) {
        throw httpError(400, "Rôle invalide.");
      }
      try {
        const result = db
          .prepare(
            `INSERT INTO users (username, display_name, password_hash, role, active)
             VALUES (?, ?, ?, ?, 1)`
          )
          .run(username, displayName, hashPassword(password), role);
        writeAudit(db, req.user.id, "utilisateur_creation", { username, role });
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid);
        res.status(201).json(publicUser(row));
      } catch (error) {
        if (String(error.message).includes("UNIQUE")) {
          throw httpError(409, "Cet identifiant existe déjà.");
        }
        throw error;
      }
    })
  );

  app.patch(
    "/api/users/:id",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    asyncHandler((req, res) => {
      const id = parseId(req.params.id);
      const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      if (!existing) throw httpError(404, "Utilisateur introuvable.");

      const displayName =
        req.body.displayName != null
          ? requireString(req.body.displayName, "Le nom", { max: 80 })
          : existing.display_name;
      const role = req.body.role != null ? String(req.body.role) : existing.role;
      if (!Object.values(ROLES).includes(role)) {
        throw httpError(400, "Rôle invalide.");
      }
      const active =
        req.body.active == null ? existing.active : req.body.active ? 1 : 0;

      if (existing.role === "admin" && (role !== "admin" || !active)) {
        const admins = db
          .prepare(
            "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?"
          )
          .get(id).n;
        if (admins === 0) {
          throw httpError(409, "Il doit rester au moins un administrateur actif.");
        }
      }

      db.prepare(
        "UPDATE users SET display_name = ?, role = ?, active = ? WHERE id = ?"
      ).run(displayName, role, active, id);

      if (req.body.password) {
        const password = requireString(req.body.password, "Le mot de passe", {
          min: 6,
          max: 80,
        });
        db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
          hashPassword(password),
          id
        );
      }

      if (!active) {
        db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      }

      writeAudit(db, req.user.id, "utilisateur_modification", {
        id,
        role,
        active: Boolean(active),
      });
      const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      res.json(publicUser(row));
    })
  );

  app.get("/api/audit", authRequired(currentDb), requireRoles(ROLES.ADMIN), (req, res) => {
    const rows = db
      .prepare(
        `SELECT a.*, u.display_name AS user_name, u.username
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.id DESC
         LIMIT 300`
      )
      .all();
    res.json(
      rows.map((row) => ({
        id: row.id,
        action: row.action,
        details: row.details ? JSON.parse(row.details) : null,
        userName: row.user_name || "Système",
        username: row.username,
        createdAt: row.created_at,
      }))
    );
  });

  app.get("/api/settings", authRequired(currentDb), requireRoles(...READ_ALL), (req, res) => {
    res.json({
      organizationName: getSetting(db, "organization_name", "Mon organisation"),
      currency: getSetting(db, "currency", DEFAULT_CURRENCY),
      currencies: CURRENCIES,
      serverPort: Number(getSetting(db, "server_port", "3847")),
    });
  });

  app.patch(
    "/api/settings",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    asyncHandler((req, res) => {
      if (req.body.organizationName != null) {
        const organizationName = requireString(
          req.body.organizationName,
          "Le nom de l'organisation",
          { max: 80 }
        );
        setSetting(db, "organization_name", organizationName);
      }
      if (req.body.serverPort != null) {
        const port = requireNumber(req.body.serverPort, "Le port", { min: 1 });
        if (port > 65535) throw httpError(400, "Le port est invalide.");
        setSetting(db, "server_port", String(Math.trunc(port)));
      }
      if (req.body.currency != null) {
        const currency = String(req.body.currency || "").toUpperCase();
        if (!CURRENCIES.some((item) => item.code === currency)) {
          throw httpError(400, "Devise invalide.");
        }
        setSetting(db, "currency", currency);
      }
      writeAudit(db, req.user.id, "parametres", {
        organizationName: getSetting(db, "organization_name"),
        currency: getSetting(db, "currency", DEFAULT_CURRENCY),
      });
      res.json({
        organizationName: getSetting(db, "organization_name", "Mon organisation"),
        currency: getSetting(db, "currency", DEFAULT_CURRENCY),
        currencies: CURRENCIES,
        serverPort: Number(getSetting(db, "server_port", "3847")),
      });
    })
  );

  app.post(
    "/api/demo",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    asyncHandler((req, res) => {
      seedDemoData(db, req.user.id);
      res.json({ ok: true });
    })
  );

  app.get(
    "/api/backup",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    asyncHandler((req, res) => {
      db.pragma("wal_checkpoint(TRUNCATE)");
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const filename = `stock-sauvegarde-${stamp}.db`;
      writeAudit(db, req.user.id, "sauvegarde", { filename });
      res.download(dbPath, filename);
    })
  );

  app.post(
    "/api/restore",
    authRequired(currentDb),
    requireRoles(ROLES.ADMIN),
    express.raw({ type: "application/octet-stream", limit: "100mb" }),
    asyncHandler((req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 16) {
        throw httpError(400, "Fichier de sauvegarde invalide.");
      }
      const header = req.body.subarray(0, 16).toString("utf8");
      if (!header.startsWith("SQLite format 3")) {
        throw httpError(400, "Le fichier n'est pas une base SQLite.");
      }

      const backupDir = path.join(dataDir, "backups");
      fs.mkdirSync(backupDir, { recursive: true });
      const safetyCopy = path.join(
        backupDir,
        `avant-restauration-${Date.now()}.db`
      );
      db.pragma("wal_checkpoint(TRUNCATE)");
      fs.copyFileSync(dbPath, safetyCopy);

      db.close();
      fs.writeFileSync(dbPath, req.body);
      for (const extra of [`${dbPath}-wal`, `${dbPath}-shm`]) {
        if (fs.existsSync(extra)) fs.unlinkSync(extra);
      }

      db = openDatabase(dbPath);
      app.locals.db = db;
      db.prepare("DELETE FROM sessions").run();
      writeAudit(db, null, "restauration", { safetyCopy });
      res.json({
        ok: true,
        message: "Base restaurée. Reconnectez-vous.",
      });
    })
  );

  app.get(
    "/api/export",
    authRequired(currentDb),
    requireRoles(...READ_ALL),
    asyncHandler(async (req, res) => {
      const dataset = String(req.query.dataset || "articles");
      const format = String(req.query.format || "csv");
      const template = String(req.query.template || "") === "1";
      const file = await buildExport(db, { dataset, format, template });
      writeAudit(db, req.user.id, "export", { dataset, format, template });
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
      res.send(file.buffer);
    })
  );

  app.post(
    "/api/import",
    authRequired(currentDb),
    requireRoles(...WRITE_CATALOG),
    asyncHandler(async (req, res) => {
      const dataset = String(req.body.dataset || "articles");
      const format = String(req.body.format || "csv");
      const buffer = req.body.contentBase64
        ? Buffer.from(String(req.body.contentBase64), "base64")
        : null;
      if (!buffer || !buffer.length) {
        throw httpError(400, "Fichier d'import manquant.");
      }
      const result = await importDataset(db, {
        dataset,
        format,
        buffer,
        userId: req.user.id,
      });
      writeAudit(db, req.user.id, "import", { dataset, format, ...result });
      res.json({
        ok: true,
        ...result,
        message: `${result.created} créé(s), ${result.updated} mis à jour, ${result.skipped} ignoré(s).`,
      });
    })
  );

  app.use((req, res) => {
    res.status(404).json({ error: "Route introuvable." });
  });

  app.use((error, req, res, next) => {
    const status = error.status || 500;
    if (status >= 500) {
      console.error(error);
    }
    res.status(status).json({
      error: error.message || "Erreur interne de l'application.",
    });
  });

  return app;
}

function readProductPayload(body, { requireReference = true } = {}) {
  const reference = requireReference
    ? requireString(body.reference, "La référence", { max: 40 })
    : optionalString(body.reference, 40);
  if (reference.length > 40) {
    throw httpError(400, "La référence est trop longue.");
  }
  return {
    reference,
    name: requireString(body.name, "Le nom de l'article", { max: 120 }),
    categoryId: body.categoryId ? parseId(body.categoryId) : null,
    unit: requireString(body.unit || "unité", "L'unité", { max: 30 }),
    unitPrice: requireNumber(body.unitPrice ?? 0, "Le prix unitaire", { min: 0 }),
    alertThreshold: requireNumber(body.alertThreshold ?? 0, "Le seuil d'alerte", {
      min: 0,
    }),
    location: optionalString(body.location, 80),
    barcode: (() => {
      const barcode = normalizeBarcode(body.barcode);
      if (barcode && barcode.length > 80) {
        throw httpError(400, "Le code-barres est trop long.");
      }
      return barcode;
    })(),
  };
}

function mapMovement(row) {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    reference: row.reference,
    unit: row.unit,
    type: row.type,
    quantity: row.quantity,
    quantityBefore: row.quantity_before,
    quantityAfter: row.quantity_after,
    reason: row.reason || "",
    userId: row.user_id,
    userName: row.user_name,
    createdAt: row.created_at,
  };
}

function startServer({ dbPath, dataDir, port, host = "127.0.0.1" }) {
  const app = createApp({ dbPath, dataDir });
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      resolve({ app, server, db: app.locals.db });
    });
    server.on("error", reject);
  });
}

module.exports = { createApp, startServer };
