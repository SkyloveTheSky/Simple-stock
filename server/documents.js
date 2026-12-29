const { httpError } = require("./http");
const { applyMovement } = require("./stock");
const { writeAudit } = require("./db");

function mapDocument(row) {
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    status: row.status,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name || "",
    documentDate: row.document_date,
    notes: row.notes || "",
    createdBy: row.created_by,
    createdByName: row.created_by_name || null,
    validatedBy: row.validated_by,
    validatedByName: row.validated_by_name || null,
    createdAt: row.created_at,
    validatedAt: row.validated_at,
    cancelledAt: row.cancelled_at,
    lineCount: Number(row.line_count || 0),
  };
}

function mapLine(row) {
  return {
    id: row.id,
    productId: row.product_id,
    reference: row.reference,
    name: row.product_name,
    unit: row.unit,
    location: row.location || "",
    barcode: row.barcode || "",
    quantity: Number(row.quantity),
    currentQty: Number(row.current_qty),
    note: row.note || "",
  };
}

function documentSelect() {
  return `SELECT d.*,
            s.name AS supplier_name,
            creator.display_name AS created_by_name,
            validator.display_name AS validated_by_name,
            (SELECT COUNT(*) FROM stock_document_lines l WHERE l.document_id = d.id) AS line_count
          FROM stock_documents d
          LEFT JOIN suppliers s ON s.id = d.supplier_id
          JOIN users creator ON creator.id = d.created_by
          LEFT JOIN users validator ON validator.id = d.validated_by`;
}

function getDocument(db, id) {
  const row = db.prepare(`${documentSelect()} WHERE d.id = ?`).get(id);
  if (!row) throw httpError(404, "Bon introuvable.");
  return mapDocument(row);
}

function listLines(db, documentId) {
  return db
    .prepare(
      `SELECT l.*, p.reference, p.name AS product_name, p.unit, p.location, p.barcode,
              p.quantity AS current_qty
       FROM stock_document_lines l
       JOIN products p ON p.id = l.product_id
       WHERE l.document_id = ?
       ORDER BY p.name COLLATE NOCASE`
    )
    .all(documentId)
    .map(mapLine);
}

function getDocumentDetail(db, id) {
  return { ...getDocument(db, id), lines: listLines(db, id) };
}

function listDocuments(db, type, status) {
  const clauses = [];
  const params = [];
  if (type) {
    clauses.push("d.type = ?");
    params.push(type);
  }
  if (status) {
    clauses.push("d.status = ?");
    params.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(`${documentSelect()} ${where} ORDER BY d.id DESC`)
    .all(...params)
    .map(mapDocument);
}

function findOrCreateSupplier(db, name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return null;
  const existing = db
    .prepare("SELECT id FROM suppliers WHERE name = ? COLLATE NOCASE")
    .get(trimmed);
  if (existing) return existing.id;
  return db.prepare("INSERT INTO suppliers (name) VALUES (?)").run(trimmed).lastInsertRowid;
}

function normalizeLines(db, lines, { allowEmpty = false } = {}) {
  if (!Array.isArray(lines) || lines.length === 0) {
    if (allowEmpty) return [];
    throw httpError(400, "Ajoutez au moins un article.");
  }
  const seen = new Set();
  return lines.map((line, index) => {
    const productId = Number(line.productId);
    const quantity = Number(line.quantity);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw httpError(400, `Article invalide à la ligne ${index + 1}.`);
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw httpError(400, `Quantité invalide à la ligne ${index + 1}.`);
    }
    if (seen.has(productId)) {
      throw httpError(400, "Un article ne peut apparaître qu'une fois sur le bon.");
    }
    seen.add(productId);
    const product = db.prepare("SELECT id FROM products WHERE id = ?").get(productId);
    if (!product) throw httpError(404, "Article introuvable.");
    return {
      productId,
      quantity,
      note: String(line.note || "").trim().slice(0, 200),
    };
  });
}

function replaceLines(db, documentId, lines) {
  db.prepare("DELETE FROM stock_document_lines WHERE document_id = ?").run(documentId);
  const insert = db.prepare(
    `INSERT INTO stock_document_lines (document_id, product_id, quantity, note)
     VALUES (?, ?, ?, ?)`
  );
  for (const line of lines) {
    insert.run(documentId, line.productId, line.quantity, line.note || null);
  }
}

function createDocument(db, { type, supplierName, documentDate, notes, lines, userId }) {
  if (!["reception", "preparation"].includes(type)) {
    throw httpError(400, "Type de bon invalide.");
  }
  const date = String(documentDate || "").trim() || new Date().toISOString().slice(0, 10);
  const run = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO stock_documents
          (code, type, status, supplier_id, document_date, notes, created_by)
         VALUES ('', ?, 'brouillon', ?, ?, ?, ?)`
      )
      .run(
        type,
        type === "reception" ? findOrCreateSupplier(db, supplierName) : null,
        date,
        notes || null,
        userId
      );
    const id = result.lastInsertRowid;
    const prefix = type === "reception" ? "REC" : "PRE";
    const code = `${prefix}-${String(id).padStart(4, "0")}`;
    db.prepare("UPDATE stock_documents SET code = ? WHERE id = ?").run(code, id);
    if (Array.isArray(lines) && lines.length) {
      replaceLines(db, id, normalizeLines(db, lines));
    }
    writeAudit(db, userId, "bon_creation", { id, code, type });
    return getDocumentDetail(db, id);
  });
  return run();
}

function saveDocument(db, id, { supplierName, documentDate, notes, lines, userId }) {
  const run = db.transaction(() => {
    const current = getDocument(db, id);
    if (current.status !== "brouillon") {
      throw httpError(409, "Seul un brouillon peut être modifié.");
    }
    db.prepare(
      `UPDATE stock_documents
       SET supplier_id = ?, document_date = ?, notes = ?
       WHERE id = ?`
    ).run(
      current.type === "reception" ? findOrCreateSupplier(db, supplierName) : null,
      String(documentDate || current.documentDate).trim(),
      notes || null,
      id
    );
    replaceLines(db, id, normalizeLines(db, lines || [], { allowEmpty: true }));
    writeAudit(db, userId, "bon_modification", { id, code: current.code });
    return getDocumentDetail(db, id);
  });
  return run();
}

function validateDocument(db, id, userId) {
  const run = db.transaction(() => {
    const current = getDocumentDetail(db, id);
    if (current.status !== "brouillon") {
      throw httpError(409, "Seul un brouillon peut être validé.");
    }
    if (!current.lines.length) {
      throw httpError(400, "Ajoutez au moins un article avant de valider.");
    }
    const movementType = current.type === "reception" ? "entree" : "sortie";
    const reason =
      current.type === "reception"
        ? `Réception ${current.code}${current.supplierName ? ` — ${current.supplierName}` : ""}`
        : `Préparation ${current.code}`;
    for (const line of current.lines) {
      applyMovement(db, {
        productId: line.productId,
        type: movementType,
        quantity: line.quantity,
        reason,
        userId,
      });
    }
    db.prepare(
      `UPDATE stock_documents
       SET status = 'valide', validated_by = ?, validated_at = datetime('now')
       WHERE id = ?`
    ).run(userId, id);
    writeAudit(db, userId, "bon_validation", { id, code: current.code, type: current.type });
    return getDocumentDetail(db, id);
  });
  return run();
}

function cancelDocument(db, id, userId) {
  const current = getDocument(db, id);
  if (current.status !== "brouillon") {
    throw httpError(409, "Seul un brouillon peut être annulé.");
  }
  db.prepare(
    `UPDATE stock_documents
     SET status = 'annule', cancelled_at = datetime('now')
     WHERE id = ?`
  ).run(id);
  writeAudit(db, userId, "bon_annulation", { id, code: current.code });
  return getDocumentDetail(db, id);
}

function listSuppliers(db) {
  return db
    .prepare("SELECT id, name FROM suppliers ORDER BY name COLLATE NOCASE")
    .all();
}

module.exports = {
  listDocuments,
  getDocumentDetail,
  createDocument,
  saveDocument,
  validateDocument,
  cancelDocument,
  listSuppliers,
};
