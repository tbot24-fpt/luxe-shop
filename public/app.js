// ============ STATE ============
let products = [];
let cart = JSON.parse(localStorage.getItem('luxe_cart') || '[]');
let currentFilter = 'all';
const API = '';

// ============ FORMAT ============
function formatPrice(n) { return Number(n).toLocaleString('vi-VN') + '₫'; }
function getStars(r) { let s=''; for(let i=0;i<Math.floor(r);i++) s+='⭐'; return s; }

// ============ LOAD PRODUCTS FROM API ============
async function loadProducts(filter='all', search='') {
  let url = API + '/api/products?';
  if (filter !== 'all') url += 'category=' + filter + '&';
  if (search) url += 'search=' + encodeURIComponent(search);
  try {
    const res = await fetch(url);
    products = await res.json();
  } catch(e) { console.error('API error, using cached'); }
  renderProducts();
}

// ============ RENDER ============
function renderProducts() {
  const grid = document.getElementById('products-grid');
  grid.innerHTML = products.map((p, i) => `
    <div class="product-card reveal" style="transition-delay:${i*0.08}s">
      <div class="product-img">
        <img src="${p.img}" alt="${p.name}" loading="lazy">
        <span class="product-badge">${p.badge}</span>
        <div class="product-actions">
          <button onclick="addToCart(${p.id})" title="Thêm giỏ hàng">🛒</button>
          <button title="Yêu thích">❤️</button>
        </div>
      </div>
      <div class="product-info">
        <div class="brand">${p.brand}</div>
        <h3>${p.name}</h3>
        <div class="rating"><span class="stars">${getStars(p.rating)}</span><span class="rating-text">(${p.reviews})</span></div>
        <div class="product-price">
          <div><span class="current">${formatPrice(p.price)}</span> <span class="original">${formatPrice(p.originalPrice)}</span></div>
          <button class="add-cart-btn" onclick="addToCart(${p.id})">+</button>
        </div>
      </div>
    </div>
  `).join('');
  setTimeout(() => grid.querySelectorAll('.reveal').forEach(el => el.classList.add('visible')), 100);
}

// ============ FILTERS ============
function setFilter(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  loadProducts(filter, document.getElementById('search-input').value);
}

function filterByCategory(cat) {
  currentFilter = cat;
  document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.filter-tab').forEach(t => {
    if((cat==='ao'&&t.textContent==='Áo')||(cat==='quan'&&t.textContent==='Quần')||
       (cat==='giay'&&t.textContent==='Giày')||(cat==='phukien'&&t.textContent==='Phụ kiện'))
      t.classList.add('active');
  });
  loadProducts(cat);
  document.getElementById('products').scrollIntoView({behavior:'smooth'});
}

function filterProducts(val) { loadProducts(currentFilter, val); }

// ============ CART ============
function addToCart(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;
  const existing = cart.find(c => c.id === id);
  if (existing) existing.qty++;
  else cart.push({id:product.id, name:product.name, price:product.price, img:product.img, qty:1});
  saveCart(); renderCart();
  showToast(`Đã thêm "${product.name}" vào giỏ hàng!`);
}

function removeFromCart(id) { cart=cart.filter(c=>c.id!==id); saveCart(); renderCart(); }

function updateQty(id, d) {
  const item=cart.find(c=>c.id===id);
  if(item){item.qty+=d; if(item.qty<=0) return removeFromCart(id); saveCart(); renderCart();}
}

function saveCart() { localStorage.setItem('luxe_cart', JSON.stringify(cart)); }

function renderCart() {
  const container=document.getElementById('cart-items');
  const countEl=document.getElementById('cart-count');
  const totalEl=document.getElementById('cart-total');
  countEl.textContent=cart.reduce((s,c)=>s+c.qty,0);
  totalEl.textContent=formatPrice(cart.reduce((s,c)=>s+c.price*c.qty,0));
  if(!cart.length){container.innerHTML='<div class="cart-empty"><div class="empty-icon">🛍️</div><p>Giỏ hàng trống</p></div>';return;}
  container.innerHTML=cart.map(item=>`
    <div class="cart-item">
      <img src="${item.img}" alt="${item.name}">
      <div class="cart-item-info">
        <h4>${item.name}</h4>
        <div class="cart-item-price">${formatPrice(item.price)}</div>
        <div class="cart-qty">
          <button onclick="updateQty(${item.id},-1)">−</button><span>${item.qty}</span><button onclick="updateQty(${item.id},1)">+</button>
        </div>
      </div>
      <button class="cart-item-remove" onclick="removeFromCart(${item.id})">🗑️</button>
    </div>
  `).join('');
}

function toggleCart() {
  document.getElementById('cart-overlay').classList.toggle('open');
  document.getElementById('cart-sidebar').classList.toggle('open');
}

// ============ CHECKOUT ============
function checkout() {
  if(!cart.length){showToast('Giỏ hàng trống!');return;}
  toggleCart();
  document.getElementById('checkout-modal').style.display='flex';
}

async function submitOrder() {
  const name=document.getElementById('o-name').value.trim();
  const phone=document.getElementById('o-phone').value.trim();
  const address=document.getElementById('o-address').value.trim();
  const email=document.getElementById('o-email').value.trim();
  const note=document.getElementById('o-note').value.trim();
  if(!name||!phone||!address){showToast('Vui lòng nhập đầy đủ thông tin!');return;}
  try {
    const res=await fetch(API+'/api/orders',{
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({customer_name:name,customer_phone:phone,customer_address:address,customer_email:email,items:cart.map(c=>({id:c.id,qty:c.qty})),note})
    });
    const data=await res.json();
    if(data.success){
      showToast(`🎉 Đặt hàng #${data.orderId} thành công! Tổng: ${formatPrice(data.total)}`);
      cart=[]; saveCart(); renderCart();
      document.getElementById('checkout-modal').style.display='none';
    } else { showToast('Lỗi: '+(data.error||'Không rõ')); }
  } catch(e) { showToast('Lỗi kết nối server!'); }
}

function closeCheckout() { document.getElementById('checkout-modal').style.display='none'; }

// ============ TOAST ============
function showToast(msg) {
  const t=document.getElementById('toast'), m=document.getElementById('toast-msg');
  m.textContent=msg; t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),2500);
}

// ============ COUNTDOWN ============
function startCountdown() {
  let total=8*3600+45*60+30;
  setInterval(()=>{
    total--; if(total<0) total=24*3600;
    document.getElementById('cd-hours').textContent=String(Math.floor(total/3600)).padStart(2,'0');
    document.getElementById('cd-mins').textContent=String(Math.floor((total%3600)/60)).padStart(2,'0');
    document.getElementById('cd-secs').textContent=String(total%60).padStart(2,'0');
  },1000);
}

// ============ SCROLL ============
function initScrollEffects() {
  const header=document.getElementById('main-header');
  window.addEventListener('scroll',()=>header.classList.toggle('scrolled',window.scrollY>50));
  const obs=new IntersectionObserver(entries=>{
    entries.forEach(e=>{if(e.isIntersecting) e.target.classList.add('visible');});
  },{threshold:0.1});
  document.querySelectorAll('.reveal').forEach(el=>obs.observe(el));
}

// ============ INIT ============
document.addEventListener('DOMContentLoaded',()=>{
  loadProducts(); renderCart(); startCountdown(); initScrollEffects();
});
