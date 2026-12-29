const ExcelJS = require("exceljs");
const { httpError } = require("./http");
const { applyMovement } = require("./stock");
const { resolveReference } = require("./reference");

const DATASETS = {
  articles: {
    label: "Articles",
    headers: [
      "Référence",
      "Nom",
      "Catégorie",
      "Unité",
      "Prix unitaire",
      "Seuil",
      "Quantité",
      "Emplacement",
      "Code-barres",
    ],
  },
  categories: {
    label: "Catégories",
    headers: ["Nom"],
  },
  mouvements: {
    label: "Mouvements",
    headers: [
      "Date",
      "Référence",
      "Article",
      "Type",
      "Quantité",
      "Avant",
      "Après",
      "Motif",
      "Utilisateur",
    ],
  },
};

const HEADER_ALIASES = {
  reference: ["reference", "référence", "ref"],
  name: ["nom", "name", "article"],
  category: ["categorie", "catégorie", "category"],
  unit: ["unite", "unité", "unit"],
  unitPrice: ["prix unitaire", "prix", "unit price", "unit_price", "unitprice"],
  alertThreshold: ["seuil", "seuil d'alerte", "seuil dalerte", "alert threshold", "alert_threshold"],
  quantity: ["quantite", "quantité", "quantity", "stock"],
  location: ["emplacement", "location", "allee", "allée"],
  barcode: ["code barres", "code-barres", "codebarre", "barcode", "ean"],
  categoryName: ["nom", "name", "categorie", "catégorie"],
};

function normalizeHeader(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function detectSeparator(text) {
  const first = text.split(/\r?\n/).find((line) => line.trim()) || "";
  const commas = (first.match(/,/g) || []).length;
  const semis = (first.match(/;/g) || []).length;
  return semis > commas ? ";" : ",";
}

function parseCsv(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");
  if (!source.trim()) throw httpError(400, "Le fichier CSV est vide.");
  const separator = detectSeparator(source);
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  const cleaned = rows.filter((item) => item.some((value) => String(value).trim()));
  if (cleaned.length < 1) throw httpError(400, "Le fichier CSV est vide.");
  return cleaned;
}

function csvEscape(value, separator) {
  const text = value == null ? "" : String(value);
  if (/["\r\n]/.test(text) || text.includes(separator)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(headers, rows) {
  const separator = ";";
  const lines = [
    headers.map((header) => csvEscape(header, separator)).join(separator),
    ...rows.map((row) => row.map((value) => csvEscape(value, separator)).join(separator)),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

async function toXlsx(sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Simple-stock";
  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name);
    worksheet.addRow(sheet.headers);
    worksheet.getRow(1).font = { bold: true };
    for (const row of sheet.rows) worksheet.addRow(row);
    worksheet.columns.forEach((column) => {
      column.width = 18;
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function parseXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw httpError(400, "Le fichier Excel ne contient aucune feuille.");
  const rows = [];
  worksheet.eachRow((row) => {
    const values = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      values[colNumber - 1] = cell.text != null ? String(cell.text) : "";
    });
    rows.push(values.map((value) => value || ""));
  });
  const cleaned = rows.filter((item) => item.some((value) => String(value).trim()));
  if (!cleaned.length) throw httpError(400, "Le fichier Excel est vide.");
  return cleaned;
}

function rowsToObjects(rows, aliases) {
  const headers = rows[0].map(normalizeHeader);
  const index = {};
  for (const [key, names] of Object.entries(aliases)) {
    index[key] = headers.findIndex((header) => names.includes(header));
  }
  return rows.slice(1).map((row, offset) => {
    const item = { line: offset + 2 };
    for (const key of Object.keys(aliases)) {
      item[key] = index[key] >= 0 ? String(row[index[key]] ?? "").trim() : "";
    }
    return item;
  });
}

function parseNumber(value, label, line) {
  if (value === "") return null;
  const normalized = String(value).replace(/\s/g, "").replace(",", ".");
  const number = Number(normalized);
  if (!Number.isFinite(number) || number < 0) {
    throw httpError(400, `${label} invalide à la ligne ${line}.`);
  }
  return number;
}

function articleRows(db) {
  return db
    .prepare(
      `SELECT p.reference, p.name, COALESCE(c.name, '') AS category, p.unit,
              p.unit_price, p.alert_threshold, p.quantity,
              COALESCE(p.location, '') AS location, COALESCE(p.barcode, '') AS barcode
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       ORDER BY p.name COLLATE NOCASE`
    )
    .all()
    .map((row) => [
      row.reference,
      row.name,
      row.category,
      row.unit,
      row.unit_price,
      row.alert_threshold,
      row.quantity,
      row.location,
      row.barcode,
    ]);
}

function categoryRows(db) {
  return db
    .prepare("SELECT name FROM categories ORDER BY name COLLATE NOCASE")
    .all()
    .map((row) => [row.name]);
}

function movementRows(db) {
  return db
    .prepare(
      `SELECT m.created_at, p.reference, p.name, m.type, m.quantity,
              m.quantity_before, m.quantity_after, COALESCE(m.reason, '') AS reason,
              u.display_name
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id
       JOIN users u ON u.id = m.user_id
       ORDER BY m.created_at DESC, m.id DESC`
    )
    .all()
    .map((row) => [
      row.created_at,
      row.reference,
      row.name,
      row.type,
      row.quantity,
      row.quantity_before,
      row.quantity_after,
      row.reason,
      row.display_name,
    ]);
}

function datasetSheet(db, dataset) {
  if (dataset === "articles") {
    return { name: "Articles", headers: DATASETS.articles.headers, rows: articleRows(db) };
  }
  if (dataset === "categories") {
    return { name: "Catégories", headers: DATASETS.categories.headers, rows: categoryRows(db) };
  }
  if (dataset === "mouvements") {
    return { name: "Mouvements", headers: DATASETS.mouvements.headers, rows: movementRows(db) };
  }
  throw httpError(400, "Jeu de données inconnu.");
}

async function buildExport(db, { dataset, format, template }) {
  const allowedFormats = ["csv", "xlsx"];
  if (!allowedFormats.includes(format)) throw httpError(400, "Format d'export invalide.");

  const sheets =
    dataset === "tout"
      ? [datasetSheet(db, "articles"), datasetSheet(db, "categories"), datasetSheet(db, "mouvements")]
      : [datasetSheet(db, dataset)];

  if (template) {
    if (dataset === "mouvements" || dataset === "tout") {
      throw httpError(400, "Le modèle d'import concerne les articles ou les catégories.");
    }
    sheets[0].rows = [];
  }

  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    if (dataset === "tout") {
      throw httpError(400, "Le format CSV exporte un seul jeu de données.");
    }
    return {
      buffer: Buffer.from(toCsv(sheets[0].headers, sheets[0].rows), "utf8"),
      filename: `${dataset}-${stamp}.csv`,
      mime: "text/csv; charset=utf-8",
    };
  }

  return {
    buffer: await toXlsx(sheets),
    filename: `${dataset === "tout" ? "donnees" : dataset}-${stamp}.xlsx`,
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}

async function readImportRows({ format, buffer }) {
  if (format === "csv") {
    return parseCsv(Buffer.from(buffer).toString("utf8"));
  }
  if (format === "xlsx") {
    return parseXlsx(buffer);
  }
  throw httpError(400, "Format d'import invalide.");
}

function findOrCreateCategory(db, name) {
  if (!name) return null;
  const existing = db
    .prepare("SELECT id FROM categories WHERE name = ? COLLATE NOCASE")
    .get(name);
  if (existing) return existing.id;
  return db.prepare("INSERT INTO categories (name) VALUES (?)").run(name).lastInsertRowid;
}

function importCategories(db, rows, userId) {
  const items = rowsToObjects(rows, { name: HEADER_ALIASES.categoryName });
  let created = 0;
  let skipped = 0;
  for (const item of items) {
    if (!item.name) continue;
    const existing = db
      .prepare("SELECT id FROM categories WHERE name = ? COLLATE NOCASE")
      .get(item.name);
    if (existing) {
      skipped += 1;
      continue;
    }
    db.prepare("INSERT INTO categories (name) VALUES (?)").run(item.name);
    created += 1;
  }
  return { created, updated: 0, skipped, userId };
}

function headerHas(rows, aliases) {
  const headers = rows[0].map(normalizeHeader);
  return aliases.some((name) => headers.includes(name));
}

function importArticles(db, rows, userId) {
  const hasLocation = headerHas(rows, HEADER_ALIASES.location);
  const hasBarcode = headerHas(rows, HEADER_ALIASES.barcode);
  const items = rowsToObjects(rows, {
    reference: HEADER_ALIASES.reference,
    name: HEADER_ALIASES.name,
    category: HEADER_ALIASES.category,
    unit: HEADER_ALIASES.unit,
    unitPrice: HEADER_ALIASES.unitPrice,
    alertThreshold: HEADER_ALIASES.alertThreshold,
    quantity: HEADER_ALIASES.quantity,
    location: HEADER_ALIASES.location,
    barcode: HEADER_ALIASES.barcode,
  });

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of items) {
    if (!item.name && !item.reference) {
      skipped += 1;
      continue;
    }
    if (!item.name) {
      throw httpError(400, `Le nom est obligatoire à la ligne ${item.line}.`);
    }

    const categoryId = findOrCreateCategory(db, item.category);
    const unitPrice = parseNumber(item.unitPrice, "Le prix unitaire", item.line) ?? 0;
    const alertThreshold = parseNumber(item.alertThreshold, "Le seuil", item.line) ?? 0;
    const quantity = parseNumber(item.quantity, "La quantité", item.line);
    const unit = item.unit || "unité";
    const existing = item.reference
      ? db.prepare("SELECT * FROM products WHERE reference = ? COLLATE NOCASE").get(item.reference)
      : null;
    const location = hasLocation
      ? String(item.location || "").trim() || null
      : existing?.location || null;
    const barcode = hasBarcode
      ? String(item.barcode || "").trim() || null
      : existing?.barcode || null;

    if (existing) {
      db.prepare(
        `UPDATE products
         SET name = ?, category_id = ?, unit = ?, unit_price = ?, alert_threshold = ?, location = ?, barcode = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(item.name, categoryId, unit, unitPrice, alertThreshold, location, barcode, existing.id);
      if (quantity != null && Number(existing.quantity) !== quantity) {
        applyMovement(db, {
          productId: existing.id,
          type: "ajustement",
          quantity,
          reason: "Import de données",
          userId,
        });
      }
      updated += 1;
      continue;
    }

    const reference = resolveReference(db, {
      reference: item.reference,
      categoryId,
    });
    const result = db
      .prepare(
        `INSERT INTO products (reference, name, category_id, unit, unit_price, alert_threshold, quantity, location, barcode)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(reference, item.name, categoryId, unit, unitPrice, alertThreshold, location, barcode);
    if (quantity) {
      applyMovement(db, {
        productId: result.lastInsertRowid,
        type: "entree",
        quantity,
        reason: "Import de données",
        userId,
      });
    }
    created += 1;
  }

  return { created, updated, skipped };
}

async function importDataset(db, { dataset, format, buffer, userId }) {
  if (dataset === "mouvements" || dataset === "tout") {
    throw httpError(400, "L'import concerne les articles ou les catégories.");
  }
  const rows = await readImportRows({ format, buffer });
  const run = db.transaction(() => {
    if (dataset === "categories") return importCategories(db, rows, userId);
    if (dataset === "articles") return importArticles(db, rows, userId);
    throw httpError(400, "Jeu de données inconnu.");
  });
  return run();
}

module.exports = {
  DATASETS,
  buildExport,
  importDataset,
  parseCsv,
  toCsv,
};
