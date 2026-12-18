import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, doc, updateDoc, deleteDoc, query, orderBy, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Firebase Web App configuration supplied by the owner.
const firebaseConfig = {
  apiKey: "AIzaSyA4mDGe4IFM1HG26bEAIWHWgxN4th1uhvo",
  authDomain: "sivanya-fancy-world.firebaseapp.com",
  projectId: "sivanya-fancy-world",
  storageBucket: "sivanya-fancy-world.firebasestorage.app",
  messagingSenderId: "1065861088244",
  appId: "1:1065861088244:web:1d120702f645463bbc6fa1"
};

const OWNER_EMAIL = "sivanyafancyworld@gmail.com";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = id => document.getElementById(id);
let productsCache = [];
let stopOrders = null;

$("shopTab").onclick = () => showTab("shop");
$("ownerTab").onclick = () => showTab("owner");
function showTab(tab) {
  $("shopView").classList.toggle("hidden", tab !== "shop");
  $("ownerView").classList.toggle("hidden", tab !== "owner");
  $("shopTab").classList.toggle("active", tab === "shop");
  $("ownerTab").classList.toggle("active", tab === "owner");
}
$("search").addEventListener("input", renderProducts);

function safeText(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

async function loadProducts() {
  try {
    const snap = await getDocs(collection(db, "Products"));
    productsCache = snap.docs.map(d => ({id:d.id,...d.data()}));
    renderProducts();
  } catch (e) {
    $("products").innerHTML = `<p>பொருட்களை ஏற்ற முடியவில்லை: ${safeText(e.message)}</p>`;
  }
}
function renderProducts() {
  const term = ($("search").value || "").toLowerCase();
  const list = productsCache.filter(p => `${p.name||p.Name||""} ${p.category||""}`.toLowerCase().includes(term));
  $("products").innerHTML = list.length ? list.map(p => {
    const name = p.name || p.Name || "Product";
    const price = Number(p.price ?? p.Price ?? 0);
    const stock = Number(p.stock ?? 0);
    const image = p.imageUrl || "";
    return `<article class="product">
      ${image ? `<img src="${safeText(image)}" alt="${safeText(name)}" onerror="this.style.display='none'">` : `<div class="placeholder">🎁</div>`}
      <h3>${safeText(name)}</h3><div class="muted">${safeText(p.category||"Fancy Items")}</div>
      <p class="price">₹${price.toFixed(2)}</p><p class="muted">${stock>0?`இருப்பு: ${stock}`:"தற்போது இருப்பில் இல்லை"}</p>
      <button class="primary" ${stock<=0?"disabled":""} data-order="${safeText(p.id)}">WhatsApp Order</button>
    </article>`;
  }).join("") : "<p>பொருட்கள் இன்னும் சேர்க்கப்படவில்லை.</p>";
  document.querySelectorAll("[data-order]").forEach(b => b.onclick = () => {
    const p = productsCache.find(x => x.id === b.dataset.order);
    const name = p?.name || p?.Name || "Product";
    const price = Number(p?.price ?? p?.Price ?? 0);
    const msg = `வணக்கம் SIVANYA FANCY WORLD, ${name} பொருள் வேண்டும். விலை: ₹${price}`;
    window.open(`https://wa.me/916381630682?text=${encodeURIComponent(msg)}`,"_blank");
  });
}

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("authMessage").textContent = "உள்நுழைகிறது...";
  try {
    const cred = await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
    if (cred.user.email?.toLowerCase() !== OWNER_EMAIL) {
      await signOut(auth);
      throw new Error("இந்த மின்னஞ்சலுக்கு Owner அனுமதி இல்லை.");
    }
    $("authMessage").textContent = "Owner Login வெற்றி!";
  } catch (err) { $("authMessage").textContent = "Login தோல்வி: " + err.message; }
});
$("logoutBtn").onclick = () => signOut(auth);

onAuthStateChanged(auth, user => {
  const isOwner = !!user && user.email?.toLowerCase() === OWNER_EMAIL;
  $("adminPanel").classList.toggle("hidden", !isOwner);
  $("logoutBtn").classList.toggle("hidden", !isOwner);
  $("loginForm").classList.toggle("hidden", isOwner);
  if (stopOrders) { stopOrders(); stopOrders = null; }
  if (isOwner) watchOrders();
});

$("productForm").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await addDoc(collection(db,"Products"), {
      name:$("pName").value.trim(), category:$("pCategory").value.trim().toLowerCase(),
      price:Number($("pPrice").value), stock:Number($("pStock").value),
      imageUrl:$("pImage").value.trim(), updatedAt:serverTimestamp()
    });
    $("productForm").reset(); $("authMessage").textContent = "பொருள் சேமிக்கப்பட்டது.";
    await loadProducts();
  } catch(err) { $("authMessage").textContent = "சேமிக்க முடியவில்லை: "+err.message; }
});

function watchOrders() {
  const q = query(collection(db,"orders"), orderBy("createdAt","desc"));
  stopOrders = onSnapshot(q, snap => {
    $("orders").innerHTML = snap.empty ? "<p>இன்னும் ஆர்டர்கள் இல்லை.</p>" : snap.docs.map(d => {
      const o=d.data();
      return `<div class="order"><b>${safeText(o.customerName)}</b><br>${safeText(o.phone)}<br>${safeText(o.productName)}<br>மொத்தம்: ₹${safeText(o.total)}<br>Status: ${safeText(o.status)}<br><button data-done="${d.id}">Completed</button></div>`;
    }).join("");
    document.querySelectorAll("[data-done]").forEach(b => b.onclick = async () => {
      try { await updateDoc(doc(db,"orders",b.dataset.done),{status:"Completed"}); }
      catch(e){ alert("Update error: "+e.message); }
    });
  }, err => $("orders").textContent = "Orders error: "+err.message);
}

loadProducts();