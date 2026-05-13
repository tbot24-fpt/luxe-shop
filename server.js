const express = require('express');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const { initDB, getDB } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Upload
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s/g, '_'))
  }),
  limits: { fileSize: 5 * 1024 * 1024 }
});

// Auth
const TOKENS = new Set();
function auth(req, res, next) {
  const t = req.headers.authorization?.replace('Bearer ', '');
  if (!t || !TOKENS.has(t)) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

// Helper
function db() { return getDB(); }

// ===== PUBLIC =====
app.get('/api/products', (req, res) => {
  const { category, search } = req.query;
  let sql = 'SELECT * FROM products WHERE active = 1';
  const p = [];
  if (category && category !== 'all') { sql += ' AND category = ?'; p.push(category); }
  if (search) { sql += ' AND name LIKE ?'; p.push('%' + search + '%'); }
  sql += ' ORDER BY created_at DESC';
  res.json(db().prepare(sql).all(...p));
});

app.get('/api/products/:id', (req, res) => {
  const p = db().prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(Number(req.params.id));
  p ? res.json(p) : res.status(404).json({ error: 'Not found' });
});

app.post('/api/orders', (req, res) => {
  const { customer_name, customer_phone, customer_address, customer_email, items, note } = req.body;
  if (!customer_name || !customer_phone || !customer_address || !items?.length)
    return res.status(400).json({ error: 'Missing required fields' });
  let subtotal = 0;
  const orderItems = [];
  for (const item of items) {
    const product = db().prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(Number(item.id));
    if (!product) return res.status(400).json({ error: `Product ${item.id} not found` });
    subtotal += product.price * item.qty;
    orderItems.push({ id: product.id, name: product.name, price: product.price, qty: item.qty, img: product.img });
    db().prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(item.qty, item.id);
  }
  const r = db().prepare(
    'INSERT INTO orders (customer_name,customer_phone,customer_address,customer_email,items,subtotal,total,note) VALUES (?,?,?,?,?,?,?,?)'
  ).run(customer_name, customer_phone, customer_address, customer_email || '', JSON.stringify(orderItems), subtotal, subtotal, note || '');
  res.json({ success: true, orderId: r.lastInsertRowid, total: subtotal });
});

// ===== ADMIN AUTH =====
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  const admin = db().prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin || !bcrypt.compareSync(password, admin.password))
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
  const token = 'tk_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  TOKENS.add(token);
  res.json({ token, username: admin.username });
});

app.post('/api/admin/logout', auth, (req, res) => {
  TOKENS.delete(req.headers.authorization?.replace('Bearer ', ''));
  res.json({ success: true });
});

// ===== ADMIN API =====
app.get('/api/admin/stats', auth, (req, res) => {
  const products = db().prepare('SELECT COUNT(*) as c FROM products WHERE active=1').get().c;
  const orders = db().prepare('SELECT COUNT(*) as c FROM orders').get().c;
  const revenue = db().prepare('SELECT COALESCE(SUM(total),0) as t FROM orders WHERE status != ?').get('cancelled').t;
  const pending = db().prepare('SELECT COUNT(*) as c FROM orders WHERE status=?').get('pending').c;
  const recent = db().prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 5').all();
  recent.forEach(o => { try { o.items = JSON.parse(o.items); } catch(e) { o.items = []; } });
  res.json({ products, orders, revenue, pending, recentOrders: recent });
});

app.get('/api/admin/products', auth, (req, res) => {
  res.json(db().prepare('SELECT * FROM products ORDER BY created_at DESC').all());
});

app.post('/api/admin/products', auth, (req, res) => {
  const { name, brand, category, price, originalPrice, badge, img, description, stock } = req.body;
  if (!name || !category || !price) return res.status(400).json({ error: 'Missing fields' });
  const r = db().prepare(
    'INSERT INTO products (name,brand,category,price,originalPrice,badge,img,description,stock) VALUES (?,?,?,?,?,?,?,?,?)'
  ).run(name, brand||'', category, price, originalPrice||0, badge||'', img||'', description||'', stock||100);
  res.json({ success: true, id: r.lastInsertRowid });
});

app.put('/api/admin/products/:id', auth, (req, res) => {
  const { name, brand, category, price, originalPrice, badge, img, description, stock, active } = req.body;
  db().prepare(
    'UPDATE products SET name=?,brand=?,category=?,price=?,originalPrice=?,badge=?,img=?,description=?,stock=?,active=? WHERE id=?'
  ).run(name, brand||'', category, price, originalPrice||0, badge||'', img||'', description||'', stock||0, active??1, Number(req.params.id));
  res.json({ success: true });
});

app.delete('/api/admin/products/:id', auth, (req, res) => {
  db().prepare('DELETE FROM products WHERE id = ?').run(Number(req.params.id));
  res.json({ success: true });
});

app.post('/api/admin/upload', auth, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  res.json({ url: '/uploads/' + req.file.filename });
});

app.get('/api/admin/orders', auth, (req, res) => {
  const orders = db().prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  orders.forEach(o => { try { o.items = JSON.parse(o.items); } catch(e) { o.items = []; } });
  res.json(orders);
});

app.put('/api/admin/orders/:id/status', auth, (req, res) => {
  const valid = ['pending', 'confirmed', 'shipping', 'delivered', 'cancelled'];
  if (!valid.includes(req.body.status)) return res.status(400).json({ error: 'Invalid status' });
  db().prepare('UPDATE orders SET status = ? WHERE id = ?').run(req.body.status, Number(req.params.id));
  res.json({ success: true });
});

// SPA fallback
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));

// Start
async function start() {
  await initDB();
  app.listen(PORT, () => {
    console.log(`
  ╔══════════════════════════════════════╗
  ║     🛍️  LUXE SHOP SERVER            ║
  ║                                      ║
  ║  🌐 Shop:  http://localhost:${PORT}      ║
  ║  🔧 Admin: http://localhost:${PORT}/admin ║
  ║  👤 Login: admin / admin123          ║
  ╚══════════════════════════════════════╝
    `);
  });
}
start();
