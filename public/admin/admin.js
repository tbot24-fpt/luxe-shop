let token = localStorage.getItem('luxe_admin_token');
const API = '';

function fmt(n) { return Number(n).toLocaleString('vi-VN') + '₫'; }

// ============ AUTH ============
async function login() {
  const user = document.getElementById('login-user').value;
  const pass = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  try {
    const res = await fetch(API + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user, password: pass })
    });
    const data = await res.json();
    if (!res.ok) { errEl.textContent = data.error; return; }
    token = data.token;
    localStorage.setItem('luxe_admin_token', token);
    showDashboard();
  } catch (e) { errEl.textContent = 'Lỗi kết nối server'; }
}

function logout() {
  fetch(API + '/api/admin/logout', { method: 'POST', headers: authHeaders() }).catch(() => {});
  token = null;
  localStorage.removeItem('luxe_admin_token');
  document.getElementById('dashboard').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
}

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token };
}

async function api(url, opts = {}) {
  opts.headers = { ...authHeaders(), ...(opts.headers || {}) };
  try {
    const res = await fetch(API + url, opts);
    if (res.status === 401) {
      // Token expired - try to re-login automatically
      console.warn('Token expired, please login again');
      logout();
      return null;
    }
    return await res.json();
  } catch (e) {
    console.error('API error:', e);
    alert('Lỗi kết nối server: ' + e.message);
    return null;
  }
}

// ============ DASHBOARD ============
async function showDashboard() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('dashboard').style.display = 'flex';
  await loadOverview();
}

async function loadOverview() {
  const data = await api('/api/admin/stats');
  if (!data) return;
  document.getElementById('stats-grid').innerHTML = `
    <div class="stat-card"><div class="icon">📦</div><div class="value">${data.products}</div><div class="label">Sản phẩm</div></div>
    <div class="stat-card"><div class="icon">🛒</div><div class="value">${data.orders}</div><div class="label">Đơn hàng</div></div>
    <div class="stat-card"><div class="icon">💰</div><div class="value">${fmt(data.revenue)}</div><div class="label">Doanh thu</div></div>
    <div class="stat-card"><div class="icon">⏳</div><div class="value">${data.pending}</div><div class="label">Chờ xử lý</div></div>
  `;
  const statusMap = { pending:'Chờ xử lý', confirmed:'Đã xác nhận', shipping:'Đang giao', delivered:'Đã giao', cancelled:'Đã hủy' };
  document.getElementById('recent-orders').innerHTML = data.recentOrders.map(o => `
    <tr>
      <td>#${o.id}</td>
      <td>${o.customer_name}</td>
      <td>${fmt(o.total)}</td>
      <td><span class="badge badge-${o.status}">${statusMap[o.status]}</span></td>
      <td>${new Date(o.created_at).toLocaleDateString('vi-VN')}</td>
    </tr>
  `).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text2)">Chưa có đơn hàng</td></tr>';
}

// ============ PAGES ============
function showPage(page, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  document.getElementById('page-' + page).classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  btn.classList.add('active');
  if (page === 'overview') loadOverview();
  if (page === 'products') loadProducts();
  if (page === 'orders') loadOrders();
}

// ============ PRODUCTS ============
// Store products data for edit/delete operations
let cachedProducts = [];

async function loadProducts() {
  const products = await api('/api/admin/products');
  if (!products) return;
  cachedProducts = products;
  const catMap = { ao:'Áo', quan:'Quần', giay:'Giày', phukien:'Phụ kiện' };
  document.getElementById('products-table').innerHTML = products.map(p => `
    <tr style="opacity:${p.active ? 1 : 0.5}">
      <td><img src="${p.img || 'https://via.placeholder.com/50'}" alt="${escapeHtml(p.name)}"></td>
      <td><strong>${escapeHtml(p.name)}</strong><br><small style="color:var(--text2)">${escapeHtml(p.brand)}</small></td>
      <td>${catMap[p.category] || p.category}</td>
      <td><span style="color:var(--accent);font-weight:700">${fmt(p.price)}</span>${p.originalPrice ? '<br><small style="color:var(--text2);text-decoration:line-through">' + fmt(p.originalPrice) + '</small>' : ''}</td>
      <td>${p.stock}</td>
      <td><div class="action-btns">
        <button class="btn-sm btn-edit" data-id="${p.id}">✏️ Sửa</button>
        <button class="btn-sm btn-delete" data-id="${p.id}" data-name="${escapeHtml(p.name)}">🗑️ Xóa</button>
      </div></td>
    </tr>
  `).join('');

  // Use event delegation instead of inline onclick (avoids Vietnamese char issues)
  document.getElementById('products-table').querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => editProduct(Number(btn.dataset.id)));
  });
  document.getElementById('products-table').querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteProduct(Number(btn.dataset.id), btn.dataset.name));
  });
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function openProductModal(product = null) {
  document.getElementById('modal-title').textContent = product ? 'Sửa sản phẩm' : 'Thêm sản phẩm';
  document.getElementById('edit-id').value = product ? product.id : '';
  document.getElementById('f-name').value = product?.name || '';
  document.getElementById('f-brand').value = product?.brand || '';
  document.getElementById('f-category').value = product?.category || 'ao';
  document.getElementById('f-badge').value = product?.badge || '';
  document.getElementById('f-price').value = product?.price || '';
  document.getElementById('f-originalPrice').value = product?.originalPrice || '';
  document.getElementById('f-stock').value = product?.stock ?? 100;
  document.getElementById('f-img').value = product?.img || '';
  document.getElementById('f-description').value = product?.description || '';
  document.getElementById('product-modal').style.display = 'flex';
}

function closeProductModal() {
  document.getElementById('product-modal').style.display = 'none';
}

async function editProduct(id) {
  // Use cached products first, fallback to API
  let p = cachedProducts.find(x => x.id === id);
  if (!p) {
    const products = await api('/api/admin/products');
    if (!products) return;
    cachedProducts = products;
    p = products.find(x => x.id === id);
  }
  if (p) openProductModal(p);
  else alert('Không tìm thấy sản phẩm!');
}

async function saveProduct() {
  const id = document.getElementById('edit-id').value;
  const body = {
    name: document.getElementById('f-name').value,
    brand: document.getElementById('f-brand').value,
    category: document.getElementById('f-category').value,
    badge: document.getElementById('f-badge').value,
    price: parseInt(document.getElementById('f-price').value) || 0,
    originalPrice: parseInt(document.getElementById('f-originalPrice').value) || 0,
    stock: parseInt(document.getElementById('f-stock').value) || 0,
    img: document.getElementById('f-img').value,
    description: document.getElementById('f-description').value,
    active: 1
  };
  if (!body.name || !body.price) return alert('Vui lòng nhập tên và giá sản phẩm');
  const result = id
    ? await api('/api/admin/products/' + id, { method: 'PUT', body: JSON.stringify(body) })
    : await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) });
  if (result) {
    closeProductModal();
    loadProducts();
  }
}

async function deleteProduct(id, name) {
  if (!confirm('Xóa sản phẩm "' + name + '"?')) return;
  const result = await api('/api/admin/products/' + id, { method: 'DELETE' });
  if (result) loadProducts();
}

// ============ ORDERS ============
async function loadOrders() {
  const orders = await api('/api/admin/orders');
  if (!orders) return;
  const statusMap = { pending:'Chờ xử lý', confirmed:'Đã xác nhận', shipping:'Đang giao', delivered:'Đã giao', cancelled:'Đã hủy' };
  document.getElementById('orders-table').innerHTML = orders.map(o => `
    <tr>
      <td>#${o.id}</td>
      <td>${escapeHtml(o.customer_name)}</td>
      <td>${o.customer_phone}</td>
      <td>${o.items.map(i => escapeHtml(i.name) + ' x' + i.qty).join(', ')}</td>
      <td style="font-weight:700;color:var(--accent)">${fmt(o.total)}</td>
      <td>
        <select class="status-select" data-id="${o.id}">
          ${Object.entries(statusMap).map(([k,v]) => `<option value="${k}" ${o.status===k?'selected':''}>${v}</option>`).join('')}
        </select>
      </td>
      <td>${new Date(o.created_at).toLocaleDateString('vi-VN')}</td>
    </tr>
  `).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--text2)">Chưa có đơn hàng</td></tr>';

  // Event delegation for status selects
  document.getElementById('orders-table').querySelectorAll('.status-select').forEach(sel => {
    sel.addEventListener('change', () => updateStatus(Number(sel.dataset.id), sel.value));
  });
}

async function updateStatus(id, status) {
  await api('/api/admin/orders/' + id + '/status', { method: 'PUT', body: JSON.stringify({ status }) });
}

// ============ INIT ============
if (token) {
  // Verify token is still valid
  fetch(API + '/api/admin/stats', { headers: authHeaders() })
    .then(res => {
      if (res.ok) showDashboard();
      else { logout(); } // Token expired, show login
    })
    .catch(() => { logout(); });
} 
