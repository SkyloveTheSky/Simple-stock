const { httpError } = require("./http");
const { applyMovement } = require("./stock");
const { writeAudit } = require("./db");

function mapInventory(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name || null,
    status: row.status,
    notes: row.notes || "",
    createdBy: row.created_by,
    createdByName: row.created_by_name || null,
    validatedBy: row.validated_by,
    validatedByName: row.validated_by_name || null,
    createdAt: row.created_at,
    validatedAt: row.validated_at,
    cancelledAt: row.cancelled_at,
    lineCount: Number(row.line_count || 0),
    countedCount: Number(row.counted_count || 0),
    varianceCount: Number(row.variance_count || 0),
  };
}

function mapLine(row) {
  const counted = row.counted_qty == null ? null : Number(row.counted_qty);
  const theoretical = Number(row.theoretical_qty);
  const current = Number(row.current_qty);
  return {
    id: row.id,
    productId: row.product_id,
    reference: row.reference,
    name: row.product_name,
    categoryName: row.category_name || null,
    location: row.location || "",
    barcode: row.barcode || "",
    unit: row.unit,
    theoreticalQty: theoretical,
    currentQty: current,
    countedQty: counted,
    variance: counted == null ? null : counted - theoretical,
    stockMoved: current !== theoretical,
    note: row.note || "",
  };
}

function inventorySelect() {
  return `SELECT i.*,
            c.name AS category_name,
            creator.display_name AS created_by_name,
            validator.display_name AS validated_by_name,
            (SELECT COUNT(*) FROM inventory_lines l WHERE l.inventory_id = i.id) AS line_count,
            (SELECT COUNT(*) FROM inventory_lines l WHERE l.inventory_id = i.id AND l.counted_qty IS NOT NULL) AS counted_count,
            (SELECT COUNT(*) FROM inventory_lines l
              WHERE l.inventory_id = i.id
                AND l.counted_qty IS NOT NULL
                AND l.counted_qty != l.theoretical_qty) AS variance_count
          FROM inventories i
          LEFT JOIN categories c ON c.id = i.category_id
          JOIN users creator ON creator.id = i.created_by
          LEFT JOIN users validator ON validator.id = i.validated_by`;
}

function getInventory(db, id) {
  const row = db.prepare(`${inventorySelect()} WHERE i.id = ?`).get(id);
  if (!row) throw httpError(404, "Inventaire introuvable.");
  return mapInventory(row);
}

function listInventories(db, status) {
  const clauses = [];
  const params = [];
  if (status) {
    clauses.push("i.status = ?");
    params.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(`${inventorySelect()} ${where} ORDER BY i.id DESC`)
    .all(...params)
    .map(mapInventory);
}

function getOpenInventory(db) {
  const row = db.prepare(`${inventorySelect()} WHERE i.status = 'en_cours' LIMIT 1`).get();
  return row ? mapInventory(row) : null;
}

function listLines(db, inventoryId) {
  return db
    .prepare(
      `SELECT l.*,
              p.reference,
              p.name AS product_name,
              p.unit,
              p.location,
              p.barcode,
              p.quantity AS current_qty,
              c.name AS category_name
       FROM inventory_lines l
       JOIN products p ON p.id = l.product_id
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE l.inventory_id = ?
       ORDER BY p.name COLLATE NOCASE`
    )
    .all(inventoryId)
    .map(mapLine);
}

function getInventoryDetail(db, id) {
  return { ...getInventory(db, id), lines: listLines(db, id) };
}

function createInventory(db, { name, categoryId, notes, userId }) {
  const run = db.transaction(() => {
    const open = db.prepare("SELECT id, code FROM inventories WHERE status = 'en_cours'").get();
    if (open) {
      throw httpError(
        409,
        `Un inventaire est déjà en cours (${open.code}). Terminez-le ou annulez-le avant d'en ouvrir un autre.`
      );
    }

    if (categoryId) {
      const category = db.prepare("SELECT id FROM categories WHERE id = ?").get(categoryId);
      if (!category) throw httpError(400, "Catégorie introuvable.");
    }

    const products = categoryId
      ? db
          .prepare("SELECT id, quantity FROM products WHERE category_id = ? ORDER BY id")
          .all(categoryId)
      : db.prepare("SELECT id, quantity FROM products ORDER BY id").all();

    if (products.length === 0) {
      throw httpError(400, "Aucun article à inventorier.");
    }

    const result = db
      .prepare(
        `INSERT INTO inventories (code, name, category_id, status, notes, created_by)
         VALUES ('', ?, ?, 'en_cours', ?, ?)`
      )
      .run(name, categoryId || null, notes || null, userId);

    const id = result.lastInsertRowid;
    const code = `INV-${String(id).padStart(4, "0")}`;
    db.prepare("UPDATE inventories SET code = ? WHERE id = ?").run(code, id);

    const insertLine = db.prepare(
      `INSERT INTO inventory_lines (inventory_id, product_id, theoretical_qty)
       VALUES (?, ?, ?)`
    );
    for (const product of products) {
      insertLine.run(id, product.id, product.quantity);
    }

    writeAudit(db, userId, "inventaire_creation", { id, code, name, lineCount: products.length });
    return getInventoryDetail(db, id);
  });

  return run();
}

function saveCounts(db, inventoryId, lines, userId) {
  const run = db.transaction(() => {
    const inventory = db.prepare("SELECT * FROM inventories WHERE id = ?").get(inventoryId);
    if (!inventory) throw httpError(404, "Inventaire introuvable.");
    if (inventory.status !== "en_cours") {
      throw httpError(409, "Cet inventaire n'est plus modifiable.");
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      throw httpError(400, "Aucun comptage à enregistrer.");
    }

    const existing = db.prepare(
      "SELECT id FROM inventory_lines WHERE inventory_id = ? AND product_id = ?"
    );
    const update = db.prepare(
      "UPDATE inventory_lines SET counted_qty = ?, note = ? WHERE inventory_id = ? AND product_id = ?"
    );

    for (const line of lines) {
      const productId = Number(line.productId);
      if (!Number.isInteger(productId) || productId <= 0) {
        throw httpError(400, "Identifiant d'article invalide.");
      }
      if (!existing.get(inventoryId, productId)) {
        throw httpError(400, "Cet article ne fait pas partie de l'inventaire.");
      }

      let counted = null;
      if (line.countedQty !== "" && line.countedQty != null) {
        counted = Number(line.countedQty);
        if (!Number.isFinite(counted) || counted < 0) {
          throw httpError(400, "La quantité comptée doit être un nombre positif ou nul.");
        }
      }

      const note = line.note == null ? null : String(line.note).trim().slice(0, 200);
      update.run(counted, note || null, inventoryId, productId);
    }

    writeAudit(db, userId, "inventaire_comptage", {
      id: inventoryId,
      code: inventory.code,
      lines: lines.length,
    });
    return getInventoryDetail(db, inventoryId);
  });

  return run();
}

function validateInventory(db, inventoryId, userId) {
  const run = db.transaction(() => {
    const inventory = db.prepare("SELECT * FROM inventories WHERE id = ?").get(inventoryId);
    if (!inventory) throw httpError(404, "Inventaire introuvable.");
    if (inventory.status !== "en_cours") {
      throw httpError(409, "Seul un inventaire en cours peut être validé.");
    }

    const missing = db
      .prepare(
        "SELECT COUNT(*) AS n FROM inventory_lines WHERE inventory_id = ? AND counted_qty IS NULL"
      )
      .get(inventoryId).n;
    if (missing > 0) {
      throw httpError(
        409,
        `Il reste ${missing} article${missing > 1 ? "s" : ""} non compté${missing > 1 ? "s" : ""}.`
      );
    }

    const lines = db
      .prepare(
        `SELECT l.product_id, l.counted_qty, p.quantity
         FROM inventory_lines l
         JOIN products p ON p.id = l.product_id
         WHERE l.inventory_id = ?`
      )
      .all(inventoryId);

    let adjustments = 0;
    for (const line of lines) {
      const counted = Number(line.counted_qty);
      if (counted === Number(line.quantity)) continue;
      applyMovement(db, {
        productId: line.product_id,
        type: "ajustement",
        quantity: counted,
        reason: `Inventaire ${inventory.code}`,
        userId,
      });
      adjustments += 1;
    }

    db.prepare(
      `UPDATE inventories
       SET status = 'valide', validated_by = ?, validated_at = datetime('now')
       WHERE id = ?`
    ).run(userId, inventoryId);

    writeAudit(db, userId, "inventaire_validation", {
      id: inventoryId,
      code: inventory.code,
      adjustments,
    });
    return getInventoryDetail(db, inventoryId);
  });

  return run();
}

function cancelInventory(db, inventoryId, userId) {
  const run = db.transaction(() => {
    const inventory = db.prepare("SELECT * FROM inventories WHERE id = ?").get(inventoryId);
    if (!inventory) throw httpError(404, "Inventaire introuvable.");
    if (inventory.status !== "en_cours") {
      throw httpError(409, "Seul un inventaire en cours peut être annulé.");
    }

    db.prepare(
      `UPDATE inventories
       SET status = 'annule', cancelled_at = datetime('now')
       WHERE id = ?`
    ).run(inventoryId);

    writeAudit(db, userId, "inventaire_annulation", {
      id: inventoryId,
      code: inventory.code,
    });
    return getInventoryDetail(db, inventoryId);
  });

  return run();
}

module.exports = {
  listInventories,
  getOpenInventory,
  getInventoryDetail,
  createInventory,
  saveCounts,
  validateInventory,
  cancelInventory,
};
