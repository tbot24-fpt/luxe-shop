const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
const dbPath = path.join(dataDir, 'shop.db');

let db;

// Auto-save to disk
function save() {
  const data = db.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}

// Wrapper to match better-sqlite3 API style
function prepare(sql) {
  return {
    run(...params) {
      db.run(sql, params);
      const r = db.exec('SELECT last_insert_rowid() as id');
      save();
      return { lastInsertRowid: r.length ? r[0].values[0][0] : 0 };
    },
    get(...params) {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      if (stmt.step()) {
        const cols = stmt.getColumnNames();
        const vals = stmt.get();
        stmt.free();
        const row = {};
        cols.forEach((c, i) => row[c] = vals[i]);
        return row;
      }
      stmt.free();
      return undefined;
    },
    all(...params) {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      const rows = [];
      const cols = stmt.getColumnNames();
      while (stmt.step()) {
        const vals = stmt.get();
        const row = {};
        cols.forEach((c, i) => row[c] = vals[i]);
        rows.push(row);
      }
      stmt.free();
      return rows;
    }
  };
}

async function initDB() {
  const SQL = await initSqlJs();
  if (fs.existsSync(dbPath)) {
    const buf = fs.readFileSync(dbPath);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, brand TEXT DEFAULT '',
    category TEXT NOT NULL, price INTEGER NOT NULL, originalPrice INTEGER DEFAULT 0,
    badge TEXT DEFAULT '', rating REAL DEFAULT 5.0, reviews INTEGER DEFAULT 0,
    img TEXT DEFAULT '', description TEXT DEFAULT '', stock INTEGER DEFAULT 100,
    active INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL, customer_address TEXT NOT NULL, customer_email TEXT DEFAULT '',
    items TEXT NOT NULL, subtotal INTEGER NOT NULL, total INTEGER NOT NULL,
    note TEXT DEFAULT '', status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Seed admin
  const ac = prepare('SELECT COUNT(*) as c FROM admins').get();
  if (ac.c === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.run('INSERT INTO admins (username, password) VALUES (?, ?)', ['admin', hash]);
    save();
    console.log('✅ Default admin: admin / admin123');
  }

  // Seed products
  const pc = prepare('SELECT COUNT(*) as c FROM products').get();
  if (pc.c === 0) {
    const seed = [
      ["Áo Polo Premium","LUXE","ao",690000,890000,"Hot",4.8,234,"https://images.unsplash.com/photo-1625910513413-5fc28e44362e?w=400&h=400&fit=crop","Áo polo cotton cao cấp"],
      ["Quần Jeans Slim Fit","DENIM CO","quan",890000,1200000,"-26%",4.7,189,"https://images.unsplash.com/photo-1542272604-787c3835535d?w=400&h=400&fit=crop","Quần jeans co giãn slim fit"],
      ["Giày Sneaker Urban","STEP","giay",1490000,1990000,"New",4.9,312,"https://images.unsplash.com/photo-1549298916-b41d501d3772?w=400&h=400&fit=crop","Sneaker đế êm streetwear"],
      ["Đồng Hồ Classic","TIMEX","phukien",2490000,3200000,"-22%",4.8,156,"https://images.unsplash.com/photo-1524592094714-0f0654e20314?w=400&h=400&fit=crop","Đồng hồ mặt tròn classic"],
      ["Áo Hoodie Oversize","LUXE","ao",590000,790000,"Best",4.6,278,"https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=400&h=400&fit=crop","Hoodie oversize unisex"],
      ["Quần Kaki Modern","URBAN","quan",750000,950000,"-21%",4.5,145,"https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=400&h=400&fit=crop","Quần kaki modern fit"],
      ["Giày Boot Da","LEATHER","giay",2190000,2890000,"Hot",4.9,201,"https://images.unsplash.com/photo-1608256246200-53e635b5b65f?w=400&h=400&fit=crop","Boot da bò thật"],
      ["Kính Mát Aviator","SHADE","phukien",890000,1200000,"New",4.7,167,"https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=400&h=400&fit=crop","Kính aviator UV400"],
    ];
    for (const s of seed) {
      db.run('INSERT INTO products (name,brand,category,price,originalPrice,badge,rating,reviews,img,description) VALUES (?,?,?,?,?,?,?,?,?,?)', s);
    }
    save();
    console.log('✅ Seeded 8 products');
  }

  return { prepare, save, raw: db };
}

module.exports = { initDB, getDB: () => ({ prepare, save, raw: db }) };
