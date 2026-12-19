
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// FIREBASE CONFIGURATION
const firebaseConfig = {
  apiKey: "AIzaSyA4mDGe4IFM1HG26bEAIWHWgxN4th1uhvo",
  authDomain: "sivanya-fancy-world.firebaseapp.com",
  projectId: "sivanya-fancy-world",
  storageBucket: "sivanya-fancy-world.firebasestorage.app",
  messagingSenderId: "1065861088244",
  appId: "1:1065861088244:web:1d120702f645463bbc6fa1"
};

const OWNER_EMAIL = "sivanyafancyworld@gmail.com";
const WHATSAPP_NUMBER = "916381630682";

const PAYMENT_UPI_ID = "6381630682@ibl";
const PAYMENT_NAME = "LATHA N";

const PAYMENT_QR_URL = new URL(
  "phonepe-qr.jpg",
  document.baseURI
).href;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);

let productsCache = [];
let cart = new Map();

let stopOrders = null;
let stopCustomerOrders = null;

let confirmationResult = null;
let recaptchaVerifier = null;

let currentCustomer = null;

// COMMON HELPERS
function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function money(value) {
  return Number(value || 0).toFixed(2);
}

function productName(p) {
  return p.name || p.Name || "Product";
}

function productPrice(p) {
  return Number(p.price ?? p.Price ?? 0);
}

function makeWhatsAppUrl(phone, message) {
  const cleanPhone = String(phone || "").replace(/\D/g, "");

  if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
    throw new Error("சரியான மொபைல் எண் இல்லை.");
  }

  return `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(message)}`;
}

function createPaymentPageUrl(token) {
  const url = new URL("payment.html", document.baseURI);
  url.searchParams.set("token", token);
  return url.href;
}

function getCustomerPhone(user) {
  const number = String(user?.phoneNumber || "");
  return number.startsWith("+91") ? number.slice(3) : number;
}

// NAVIGATION
function showCustomerView(view) {
  $("customerLoginView").classList.add("hidden");
  $("shopView").classList.add("hidden");
  $("myOrdersView").classList.add("hidden");
  $("profileView").classList.add("hidden");

  if (view === "login") {
    $("customerLoginView").classList.remove("hidden");
    return;
  }

  if (view === "shop") {
    $("shopView").classList.remove("hidden");
  }

  if (view === "orders") {
    $("myOrdersView").classList.remove("hidden");
    loadCustomerOrders();
  }

  if (view === "profile") {
    $("profileView").classList.remove("hidden");
  }

  $("shopTab").classList.toggle("active", view === "shop");
  $("myOrdersTab").classList.toggle("active", view === "orders");
  $("profileTab").classList.toggle("active", view === "profile");
}

$("shopTab").onclick = () => showCustomerView("shop");
$("myOrdersTab").onclick = () => showCustomerView("orders");
$("profileTab").onclick = () => showCustomerView("profile");

$("ownerTab").onclick = () => {
  $("customerLoginView").classList.add("hidden");
  $("shopView").classList.add("hidden");
  $("myOrdersView").classList.add("hidden");
  $("profileView").classList.add("hidden");
  $("ownerView").classList.remove("hidden");
};

function showLoginScreen() {
  $("ownerView").classList.add("hidden");
  $("mainNavigation").classList.remove("hidden");

  $("shopTab").classList.add("hidden");
  $("myOrdersTab").classList.add("hidden");
  $("profileTab").classList.add("hidden");
  $("customerLogoutBtn").classList.add("hidden");

  showCustomerView("login");
}

// CUSTOMER PHONE OTP LOGIN
function setupRecaptcha() {
  if (recaptchaVerifier) return recaptchaVerifier;

  recaptchaVerifier = new RecaptchaVerifier(
    auth,
    "recaptcha-container",
    {
      size: "normal"
    }
  );

  return recaptchaVerifier;
}

$("sendOtpBtn").onclick = async () => {
  const phone = $("customerPhone").value.trim();

  if (!/^[6-9]\d{9}$/.test(phone)) {
    $("customerAuthMessage").textContent =
      "சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடுங்கள்.";
    return;
  }

  const button = $("sendOtpBtn");
  button.disabled = true;

  try {
    const verifier = setupRecaptcha();

    await verifier.render();

    confirmationResult = await signInWithPhoneNumber(
      auth,
      "+91" + phone,
      verifier
    );

    $("phoneLoginBox").classList.add("hidden");
    $("otpLoginBox").classList.remove("hidden");

    $("customerAuthMessage").textContent =
      "OTP அனுப்பப்பட்டுள்ளது. உங்கள் SMS-ஐ சரிபார்க்கவும்.";

  } catch (error) {
    console.error(error);

    $("customerAuthMessage").textContent =
      "OTP அனுப்ப முடியவில்லை: " + error.message;

    if (recaptchaVerifier) {
      try {
        await recaptchaVerifier.clear();
      } catch (_) {}

      recaptchaVerifier = null;
    }

  } finally {
    button.disabled = false;
  }
};

$("verifyOtpBtn").onclick = async () => {
  const otp = $("customerOtp").value.trim();

  if (!confirmationResult) {
    $("customerAuthMessage").textContent =
      "முதலில் OTP பெறுங்கள்.";
    return;
  }

  if (!/^\d{6}$/.test(otp)) {
    $("customerAuthMessage").textContent =
      "சரியான 6 இலக்க OTP உள்ளிடுங்கள்.";
    return;
  }

  $("verifyOtpBtn").disabled = true;

  try {
    await confirmationResult.confirm(otp);

    $("customerAuthMessage").textContent =
      "Login வெற்றி!";

  } catch (error) {
    $("customerAuthMessage").textContent =
      "OTP சரிபார்ப்பு தோல்வி: " + error.message;

  } finally {
    $("verifyOtpBtn").disabled = false;
  }
};

$("changePhoneBtn").onclick = async () => {
  confirmationResult = null;

  if (recaptchaVerifier) {
    try {
      await recaptchaVerifier.clear();
    } catch (_) {}

    recaptchaVerifier = null;
  }

  $("otpLoginBox").classList.add("hidden");
  $("phoneLoginBox").classList.remove("hidden");
  $("customerOtp").value = "";
  $("customerAuthMessage").textContent = "";
};

async function customerLogout() {
  await signOut(auth);
  cart.clear();
  renderCart();
}

$("customerLogoutBtn").onclick = customerLogout;
$("profileLogoutBtn").onclick = customerLogout;

// LOAD PRODUCTS
async function loadProducts() {
  try {
    const snap = await getDocs(collection(db, "Products"));

    productsCache = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    renderProducts();

  } catch (error) {
    $("products").innerHTML =
      `<p>பொருட்களை ஏற்ற முடியவில்லை: ${safeText(error.message)}</p>`;
  }
}

// DISPLAY PRODUCTS
function renderProducts() {
  const term = ($("search").value || "").toLowerCase();

  const list = productsCache.filter(p =>
    `${productName(p)} ${p.category || ""}`
      .toLowerCase()
      .includes(term)
  );

  $("products").innerHTML = list.length
    ? list.map(p => {
        const name = productName(p);
        const price = productPrice(p);
        const stock = Number(p.stock || 0);
        const image = p.imageUrl || "";

        return `
          <article class="product">
            ${
              image
                ? `<img src="${safeText(image)}"
                    alt="${safeText(name)}"
                    onerror="this.style.display='none'">`
                : `<div class="placeholder">🎁</div>`
            }

            <h3>${safeText(name)}</h3>

            <div class="muted">
              ${safeText(p.category || "Fancy Items")}
            </div>

            <p class="price">₹${money(price)}</p>

            <p class="muted">
              ${stock > 0 ? `இருப்பு: ${stock}` : "இருப்பில் இல்லை"}
            </p>

            <button class="primary"
              data-add="${safeText(p.id)}"
              ${stock <= 0 ? "disabled" : ""}>
              🛒 Cart-ல் சேர்க்கவும்
            </button>
          </article>
        `;
      }).join("")
    : "<p>பொருட்கள் இன்னும் சேர்க்கப்படவில்லை.</p>";

  document.querySelectorAll("[data-add]").forEach(button => {
    button.onclick = () => addToCart(button.dataset.add);
  });
}

$("search").addEventListener("input", renderProducts);

// ADD TO CART
function addToCart(id) {
  const product = productsCache.find(p => p.id === id);
  if (!product) return;

  const stock = Number(product.stock || 0);
  const existing = cart.get(id);
  const quantity = existing ? existing.quantity : 0;

  if (quantity >= stock) {
    alert("இந்தப் பொருளின் இருப்பு போதுமானதாக இல்லை.");
    return;
  }

  cart.set(id, {
    product,
    quantity: quantity + 1
  });

  renderCart();
}

// CHANGE QUANTITY
function changeQuantity(id, change) {
  const item = cart.get(id);
  if (!item) return;

  const stock = Number(item.product.stock || 0);
  const next = item.quantity + change;

  if (next <= 0) {
    cart.delete(id);
  } else if (next <= stock) {
    item.quantity = next;
    cart.set(id, item);
  } else {
    alert("இருப்பு அளவை விட அதிகமாக தேர்வு செய்ய முடியாது.");
  }

  renderCart();
}

// RENDER CART
function renderCart() {
  const items = [...cart.entries()];

  const count = items.reduce(
    (sum, [, item]) => sum + item.quantity,
    0
  );

  const total = items.reduce(
    (sum, [, item]) =>
      sum + productPrice(item.product) * item.quantity,
    0
  );

  $("cartCount").textContent = count;
  $("cartTotal").textContent = money(total);

  $("cartItems").innerHTML = items.length
    ? items.map(([id, item]) => {
        const p = item.product;
        const price = productPrice(p);

        return `
          <div class="cart-item">
            <b>${safeText(productName(p))}</b>
            <p>ஒரு பொருள்: ₹${money(price)}</p>

            <button type="button"
              data-minus="${safeText(id)}">−</button>

            <b>${item.quantity}</b>

            <button type="button"
              data-plus="${safeText(id)}">+</button>

            <p>மொத்தம்: ₹${money(price * item.quantity)}</p>
          </div>
        `;
      }).join("")
    : "<p>இன்னும் பொருட்கள் தேர்வு செய்யப்படவில்லை.</p>";

  document.querySelectorAll("[data-minus]").forEach(button => {
    button.onclick = () =>
      changeQuantity(button.dataset.minus, -1);
  });

  document.querySelectorAll("[data-plus]").forEach(button => {
    button.onclick = () =>
      changeQuantity(button.dataset.plus, 1);
  });

  $("checkoutBtn").disabled = items.length === 0;
}

// CUSTOMER CHECKOUT NAME FIELD
function setupCustomerFields() {
  if ($("customerName")) return;

  const checkout = $("checkoutBtn");

  const input = document.createElement("input");
  input.id = "customerName";
  input.className = "search";
  input.placeholder = "உங்கள் பெயர்";
  input.maxLength = 60;

  checkout.parentNode.insertBefore(input, checkout);
}

setupCustomerFields();

// CUSTOMER CHECKOUT
$("checkoutBtn").addEventListener("click", async () => {
  if (!auth.currentUser || !currentCustomer) {
    alert("முதலில் Mobile OTP Login செய்யுங்கள்.");
    return;
  }

  if (cart.size === 0) {
    alert("முதலில் பொருட்களைத் தேர்வு செய்யுங்கள்.");
    return;
  }

  const customerName = $("customerName").value.trim();
  const phone = getCustomerPhone(currentCustomer);

  if (!customerName) {
    alert("உங்கள் பெயரை உள்ளிடுங்கள்.");
    return;
  }

  if (!/^[6-9]\d{9}$/.test(phone)) {
    alert("மொபைல் எண் சரிபார்க்கப்படவில்லை.");
    return;
  }

  const items = [...cart.values()].map(item => {
    const p = item.product;
    const price = productPrice(p);

    return {
      productId: p.id,
      productName: productName(p),
      price,
      quantity: item.quantity,
      subtotal: price * item.quantity
    };
  });

  const total = items.reduce(
    (sum, item) => sum + item.subtotal,
    0
  );

  const message = [
    "🎀 SIVANYA FANCY WORLD",
    "புதிய ஆர்டர்",
    "",
    `வாடிக்கையாளர்: ${customerName}`,
    `மொபைல்: ${phone}`,
    "",
    "📦 ஆர்டர் விவரங்கள்:"
  ];

  items.forEach((item, index) => {
    message.push(
      `${index + 1}. ${item.productName}`,
      `விலை: ₹${money(item.price)}`,
      `அளவு: ${item.quantity}`,
      `தொகை: ₹${money(item.subtotal)}`,
      ""
    );
  });

  message.push(
    `மொத்த பொருட்கள்: ${items.reduce((s, i) => s + i.quantity, 0)}`,
    `மொத்த ஆர்டர் தொகை: ₹${money(total)}`,
    "",
    "நன்றி! ❤️"
  );

  const whatsappUrl =
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message.join("\n"))}`;

  const button = $("checkoutBtn");
  button.disabled = true;
  button.textContent = "ஆர்டர் சேமிக்கப்படுகிறது...";

  try {
    await addDoc(collection(db, "orders"), {
      customerUid: currentCustomer.uid,
      customerName,
      phone,
      items,
      total,
      status: "New",
      paymentStatus: "Pending",
      createdAt: serverTimestamp()
    });

    cart.clear();
    renderCart();

    alert("உங்கள் ஆர்டர் பதிவு செய்யப்பட்டது. WhatsApp திறக்கப்படுகிறது.");

    window.location.href = whatsappUrl;

  } catch (error) {
    alert("ஆர்டர் சேமிக்க முடியவில்லை: " + error.message);

  } finally {
    button.textContent = "WhatsApp மூலம் Order செய்யவும்";
    button.disabled = cart.size === 0;
  }
});

// CUSTOMER PRIVATE ORDERS
function loadCustomerOrders() {
  if (!currentCustomer) return;

  if (stopCustomerOrders) {
    stopCustomerOrders();
    stopCustomerOrders = null;
  }

  const q = query(
    collection(db, "orders"),
    where("customerUid", "==", currentCustomer.uid),
    orderBy("createdAt", "desc")
  );

  stopCustomerOrders = onSnapshot(q, snap => {

    $("customerOrders").innerHTML = snap.empty
      ? "<p>உங்களுடைய ஆர்டர்கள் இன்னும் இல்லை.</p>"
      : snap.docs.map(d => {
          const order = d.data();

          const status = order.status || "New";
          const paymentStatus = order.paymentStatus || "Pending";

          const steps = [
            { key: "Confirmed", label: "ஆர்டர் உறுதி செய்யப்பட்டது" },
            { key: "Ready", label: "பொருட்கள் தயார்" },
            { key: "Delivered", label: "ஆர்டர் வழங்கப்பட்டது" }
          ];

          const activeIndex = steps.findIndex(
            step => step.key === status
          );

          const tracking = steps.map((step, index) => {
            const completed = activeIndex >= index;
            const current = activeIndex === index;

            return `
              <div class="tracking-item
                ${completed ? "active" : ""}
                ${current ? "current" : ""}">
                ${completed ? "✓ " : "○ "}
                ${step.label}
              </div>
            `;
          }).join("");

          const items = (order.items || []).map(item =>
            `<p>${safeText(item.productName)} ×
            ${safeText(item.quantity)} — ₹${money(item.subtotal)}</p>`
          ).join("");

          return `
            <div class="customer-order">

              <h3>ஆர்டர் விவரங்கள்</h3>

              ${items}

              <h3>மொத்தம்: ₹${money(order.total)}</h3>

              <p>
                Order நிலை:
                <b>${safeText(status)}</b>
              </p>

              ${tracking}

              <p>
                Payment:
                <b>${paymentStatus === "Paid" ? "PAID ✓" : "Pending"}</b>
              </p>

            </div>
          `;
        }).join("");

  }, error => {
    $("customerOrders").textContent =
      "Orders ஏற்ற முடியவில்லை: " + error.message;
  });
}

// OWNER LOGIN
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  $("authMessage").textContent = "உள்நுழைகிறது...";

  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      $("email").value.trim(),
      $("password").value
    );

    if (cred.user.email?.toLowerCase() !== OWNER_EMAIL) {
      await signOut(auth);
      throw new Error("இந்த மின்னஞ்சலுக்கு Owner அனுமதி இல்லை.");
    }

    $("authMessage").textContent = "Owner Login வெற்றி!";

  } catch (error) {
    $("authMessage").textContent =
      "Login தோல்வி: " + error.message;
  }
});

$("logoutBtn").onclick = () => signOut(auth);

// AUTH STATE
onAuthStateChanged(auth, user => {

  currentCustomer = null;

  if (stopOrders) {
    stopOrders();
    stopOrders = null;
  }

  if (stopCustomerOrders) {
    stopCustomerOrders();
    stopCustomerOrders = null;
  }

  $("adminPanel").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
  $("loginForm").classList.remove("hidden");

  $("ownerView").classList.add("hidden");

  if (!user) {
    showLoginScreen();
    return;
  }

  const email = user.email?.toLowerCase();

  if (email === OWNER_EMAIL) {

    $("mainNavigation").classList.remove("hidden");

    $("customerLoginView").classList.add("hidden");
    $("shopView").classList.add("hidden");
    $("myOrdersView").classList.add("hidden");
    $("profileView").classList.add("hidden");

    $("ownerView").classList.remove("hidden");
    $("adminPanel").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");

    $("shopTab").classList.add("hidden");
    $("myOrdersTab").classList.add("hidden");
    $("profileTab").classList.add("hidden");
    $("customerLogoutBtn").classList.add("hidden");

    watchOrders();
    return;
  }

  if (user.phoneNumber) {

    currentCustomer = user;

    $("mainNavigation").classList.remove("hidden");
    $("shopTab").classList.remove("hidden");
    $("myOrdersTab").classList.remove("hidden");
    $("profileTab").classList.remove("hidden");
    $("customerLogoutBtn").classList.remove("hidden");

    $("ownerView").classList.add("hidden");

    $("customerWelcome").textContent =
      "வணக்கம்! " + user.phoneNumber;

    $("profilePhone").textContent =
      user.phoneNumber;

    showCustomerView("shop");
    return;
  }

  signOut(auth);
});

// CONFIRM ORDER AND CREATE PAYMENT SESSION
async function confirmOrder(orderId) {
  const token = crypto.randomUUID().replaceAll("-", "");

  const sessionRef = doc(db, "paymentSessions", token);

  await runTransaction(db, async transaction => {

    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await transaction.get(orderRef);

    if (!orderSnap.exists()) {
      throw new Error("Order கிடைக்கவில்லை.");
    }

    const order = orderSnap.data();

    if (order.status !== "New") {
      throw new Error("இந்த Order ஏற்கனவே செயல்படுத்தப்பட்டுள்ளது.");
    }

    const refs = order.items.map(item =>
      doc(db, "Products", item.productId)
    );

    const snapshots = [];

    for (const ref of refs) {
      snapshots.push(await transaction.get(ref));
    }

    const updates = [];

    for (let i = 0; i < order.items.length; i++) {
      const item = order.items[i];
      const snap = snapshots[i];
      const qty = Number(item.quantity);

      if (!snap.exists()) {
        throw new Error("பொருள் கிடைக்கவில்லை: " + item.productName);
      }

      const stock = Number(snap.data().stock || 0);

      if (stock < qty) {
        throw new Error(item.productName + " இருப்பு போதவில்லை.");
      }

      updates.push({
        ref: refs[i],
        stock: stock - qty
      });
    }

    updates.forEach(item => {
      transaction.update(item.ref, {
        stock: item.stock,
        updatedAt: serverTimestamp()
      });
    });

    transaction.set(sessionRef, {
      token,
      amount: Number(order.total),
      upiId: PAYMENT_UPI_ID,
      paymentName: PAYMENT_NAME,
      qrUrl: PAYMENT_QR_URL,
      status: "Pending",
      orderStatus: "Confirmed",
      createdAt: serverTimestamp()
    });

    transaction.update(orderRef, {
      status: "Confirmed",
      paymentStatus: "Pending",
      paymentSessionId: token,
      confirmedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  await loadProducts();
}

// UPDATE ORDER STATUS AND SEND WHATSAPP
async function updateOrderStatus(orderId, nextStatus, waWindow) {
  try {

    if (nextStatus === "Confirmed") {
      await confirmOrder(orderId);

    } else {

      const orderRef = doc(db, "orders", orderId);

      await updateDoc(orderRef, {
        status: nextStatus,
        updatedAt: serverTimestamp()
      });

    }

    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await getDoc(orderRef);

    if (!orderSnap.exists()) {
      throw new Error("Order கிடைக்கவில்லை.");
    }

    const order = orderSnap.data();

    if (
      nextStatus !== "Confirmed" &&
      order.paymentSessionId
    ) {
      await updateDoc(
        doc(db, "paymentSessions", order.paymentSessionId),
        {
          orderStatus: nextStatus,
          updatedAt: serverTimestamp()
        }
      );
    }

    const statusTamil = {
      Confirmed: "உங்கள் ஆர்டர் உறுதி செய்யப்பட்டுள்ளது.",
      Ready: "உங்கள் பொருட்கள் தயார் நிலையில் உள்ளன.",
      Delivered: "உங்கள் ஆர்டர் வழங்கப்பட்டது. நன்றி!"
    };

    const message = [
      "🎀 SIVANYA FANCY WORLD",
      "",
      `வணக்கம் ${order.customerName}!`,
      statusTamil[nextStatus],
      "",
      `ஆர்டர் தொகை: ₹${money(order.total)}`,
      `ஆர்டர் நிலை: ${nextStatus}`,
      ""
    ];

    if (nextStatus === "Confirmed") {

      if (!order.paymentSessionId) {
        throw new Error("Payment Link உருவாக்கப்படவில்லை.");
      }

      const paymentUrl = createPaymentPageUrl(
        order.paymentSessionId
      );

      message.push(
        "💳 உங்கள் Payment Page Link:",
        paymentUrl,
        "",
        "இந்த Link-ஐ திறந்து PhonePe QR மூலம் பணம் செலுத்தவும்.",
        "பணம் செலுத்திய Screenshot-ஐ WhatsApp-ல் அனுப்பவும்.",
        ""
      );
    }

    message.push("எங்களைத் தேர்வு செய்ததற்கு நன்றி! ❤️");

    const whatsappUrl = makeWhatsAppUrl(
      order.phone,
      message.join("\n")
    );

    if (waWindow) {
      waWindow.location.href = whatsappUrl;
    } else {
      window.location.href = whatsappUrl;
    }

  } catch (error) {
    if (waWindow) waWindow.close();

    alert("Status மாற்ற முடியவில்லை: " + error.message);
  }
}

// MARK PAYMENT AS PAID
async function markPaymentPaid(orderId, waWindow) {
  try {

    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await getDoc(orderRef);

    if (!orderSnap.exists()) {
      throw new Error("Order கிடைக்கவில்லை.");
    }

    const order = orderSnap.data();

    if (order.status !== "Confirmed") {
      throw new Error("Confirmed Order-க்கு மட்டுமே Payment பதிவு செய்யலாம்.");
    }

    if (order.paymentStatus === "Paid") {
      throw new Error("இந்த Order ஏற்கனவே Paid என பதிவு செய்யப்பட்டுள்ளது.");
    }

    await updateDoc(orderRef, {
      paymentStatus: "Paid",
      paidAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (order.paymentSessionId) {
      await updateDoc(
        doc(db, "paymentSessions", order.paymentSessionId),
        {
          status: "Paid",
          paymentStatus: "Paid",
          paidAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }
      );
    }

    const message = [
      "🎀 SIVANYA FANCY WORLD",
      "",
      `வணக்கம் ${order.customerName}!`,
      "உங்கள் Payment பெறப்பட்டு உறுதி செய்யப்பட்டுள்ளது.",
      "",
      `ஆர்டர் தொகை: ₹${money(order.total)}`,
      "Payment Status: PAID",
      "",
      "நன்றி! ❤️"
    ].join("\n");

    const whatsappUrl = makeWhatsAppUrl(
      order.phone,
      message
    );

    if (waWindow) {
      waWindow.location.href = whatsappUrl;
    }

    alert("Payment Paid என பதிவு செய்யப்பட்டது.");

  } catch (error) {
    if (waWindow) waWindow.close();

    alert("Payment மாற்ற முடியவில்லை: " + error.message);
  }
}

// OWNER ORDERS DISPLAY
function watchOrders() {

  const q = query(
    collection(db, "orders"),
    orderBy("createdAt", "desc")
  );

  stopOrders = onSnapshot(q, snap => {

    $("orders").innerHTML = snap.empty
      ? "<p>இன்னும் ஆர்டர்கள் இல்லை.</p>"
      : snap.docs.map(d => {

          const o = d.data();
          const status = o.status || "New";
          const paymentStatus = o.paymentStatus || "Pending";

          const list = (o.items || []).map(item =>
            `<p>${safeText(item.productName)} ×
            ${safeText(item.quantity)} — ₹${money(item.subtotal)}</p>`
          ).join("");

          let nextButton = "";

          if (status === "New") {
            nextButton = `
              <button data-status="Confirmed"
                data-id="${safeText(d.id)}">
                Confirm Order
              </button>
            `;
          } else if (status === "Confirmed") {
            nextButton = `
              <button data-status="Ready"
                data-id="${safeText(d.id)}">
                Ready
              </button>
            `;
          } else if (status === "Ready") {
            nextButton = `
              <button data-status="Delivered"
                data-id="${safeText(d.id)}">
                Delivered
              </button>
            `;
          }

          const paymentButton =
            status === "Confirmed" && paymentStatus !== "Paid"
              ? `
                <button data-paid="${safeText(d.id)}">
                  Mark as Paid
                </button>
              `
              : "";

          return `
            <div class="order">

              <h3>${safeText(o.customerName)}</h3>

              <p>மொபைல்: ${safeText(o.phone)}</p>

              ${list}

              <h3>மொத்தம்: ₹${money(o.total)}</h3>

              <p>
                Order நிலை:
                <b>${safeText(status)}</b>
              </p>

              <p>
                Payment நிலை:
                <b>${safeText(paymentStatus)}</b>
              </p>

              ${paymentButton}
              ${nextButton}

            </div>
          `;

        }).join("");

    document.querySelectorAll("[data-status]").forEach(button => {

      button.onclick = async () => {

        const nextStatus = button.dataset.status;
        const orderId = button.dataset.id;

        const confirmMessage =
          nextStatus === "Confirmed"
            ? "Order Confirm செய்யவா? Stock குறைக்கப்படும். Payment Page Link அனுப்பப்படும்."
            : `${nextStatus} என மாற்றி WhatsApp தகவல் அனுப்பவா?`;

        if (!confirm(confirmMessage)) return;

        const waWindow = window.open("about:blank", "_blank");

        button.disabled = true;

        await updateOrderStatus(
          orderId,
          nextStatus,
          waWindow
        );
      };
    });

    document.querySelectorAll("[data-paid]").forEach(button => {

      button.onclick = async () => {

        const orderId = button.dataset.paid;

        if (!confirm(
          "PhonePe / Bank-ல் பணம் வந்ததை சரிபார்த்துவிட்டீர்களா? Paid என மாற்றவா?"
        )) return;

        const waWindow = window.open("about:blank", "_blank");

        button.disabled = true;

        await markPaymentPaid(orderId, waWindow);
      };
    });

  }, error => {

    $("orders").textContent =
      "Orders error: " + error.message;

  });
}

// START APPLICATION
loadProducts();
renderCart();
showLoginScreen();
