/* global Buffer */
const crypto = require('crypto');

const FREE_DELIVERY_THRESHOLD_INR = 1999;
const STANDARD_DELIVERY_FEE_INR = 99;

function normalizeUpiId(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isValidUpiId(upiId) {
  return /^[a-z0-9._-]{2,}@[a-z0-9]{2,}$/i.test(normalizeUpiId(upiId));
}

function getPaymentConfig() {
  const razorpayKeyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const razorpayKeySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const merchantUpiId = normalizeUpiId(process.env.SHOP_MERCHANT_UPI_ID || '');
  const merchantName = String(process.env.SHOP_MERCHANT_NAME || 'Innings Cricket Store').trim();

  const razorpayEnabled = Boolean(razorpayKeyId && razorpayKeySecret);
  const upiDirectEnabled = isValidUpiId(merchantUpiId);

  return {
    razorpayEnabled,
    razorpayKeyId: razorpayEnabled ? razorpayKeyId : null,
    upiDirectEnabled,
    merchantUpiId: upiDirectEnabled ? merchantUpiId : null,
    merchantName,
    codEnabled: true,
    activeOnlineMode: razorpayEnabled
      ? 'razorpay'
      : upiDirectEnabled
        ? 'upi_direct'
        : 'none',
  };
}

function calculatePromoDiscountServer(subtotalInr, promoCode) {
  const code = String(promoCode || '').trim().toUpperCase();
  if (!code) return { appliedCode: null, discountInr: 0 };

  if (code === 'TEAM10') {
    if (subtotalInr < 3000) return { appliedCode: null, discountInr: 0 };
    return { appliedCode: 'TEAM10', discountInr: Math.min(1500, Math.round(subtotalInr * 0.1)) };
  }
  if (code === 'INNINGS150') {
    if (subtotalInr < 1000) return { appliedCode: null, discountInr: 0 };
    return { appliedCode: 'INNINGS150', discountInr: 150 };
  }
  return { appliedCode: null, discountInr: 0 };
}

function calculateServerOrderTotals(items, promoCode) {
  const safeItems = Array.isArray(items) ? items : [];
  let subtotalInr = 0;
  for (const item of safeItems) {
    const qty = Math.max(1, Math.min(99, Number(item.quantity) || 1));
    const unitPrice = Math.max(1, Math.round(Number(item.priceInr) || 0));
    subtotalInr += unitPrice * qty;
  }
  const promo = calculatePromoDiscountServer(subtotalInr, promoCode);
  const discountedSubtotal = Math.max(0, subtotalInr - promo.discountInr);
  const deliveryFeeInr =
    discountedSubtotal === 0 || subtotalInr >= FREE_DELIVERY_THRESHOLD_INR
      ? 0
      : STANDARD_DELIVERY_FEE_INR;
  const totalInr = discountedSubtotal + deliveryFeeInr;
  return {
    subtotalInr,
    discountInr: promo.discountInr,
    appliedCode: promo.appliedCode,
    deliveryFeeInr,
    totalInr,
  };
}

function buildUpiPaymentUri({ upiId, merchantName, orderId, amountInr, note, merchantCode }) {
  const cleanUpi = normalizeUpiId(upiId);
  const cleanName = String(merchantName || 'Innings Cricket Store').trim().slice(0, 50);
  const cleanOrderId = String(orderId || `ORD${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const amount = Math.max(1, Number(amountInr) || 0).toFixed(2);
  const cleanNote = String(note || `Order ${cleanOrderId}`).trim().slice(0, 60);
  const cleanMc = String(merchantCode || process.env.SHOP_MERCHANT_CODE || '').trim();

  const paramObj = {
    pa: cleanUpi,
    pn: cleanName,
    ...(cleanMc ? { mc: cleanMc, tr: cleanOrderId } : {}),
    tn: cleanNote,
    am: amount,
    cu: 'INR',
  };
  const params = new URLSearchParams(paramObj);
  return `upi://pay?${params.toString()}`;
}

function validateUpiUtr(utr) {
  const cleaned = String(utr || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10,22}$/.test(cleaned)) {
    return { valid: false, cleaned: '', error: 'Enter a valid 10 to 22 character UPI Reference / UTR number.' };
  }
  return { valid: true, cleaned };
}

async function createRazorpayGatewayOrder({ orderId, amountInr, receiptNote }) {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are not configured on the server.');
  }

  const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(amountInr * 100),
      currency: 'INR',
      receipt: String(orderId).slice(0, 40),
      notes: {
        app: 'Innings Cricket Shop',
        note: String(receiptNote || orderId).slice(0, 120),
      },
    }),
  });

  const data = await response.json();
  if (!response.ok || !data?.id) {
    throw new Error(data?.error?.description || 'Unable to create Razorpay payment order.');
  }

  return {
    razorpayOrderId: data.id,
    razorpayKeyId: keyId,
    amountPaise: data.amount,
    currency: data.currency || 'INR',
  };
}

function verifyRazorpaySignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keySecret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(String(razorpaySignature).trim(), 'utf8');
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function normalizePhoneDigits(raw) {
  return String(raw || '').replace(/\D/g, '').slice(-10);
}

function getAdminPhones() {
  return String(process.env.ADMIN_PHONES || '')
    .split(',')
    .map((entry) => normalizePhoneDigits(entry))
    .filter((digits) => digits.length >= 10);
}

function isAdminPhone(phone) {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 10) return false;
  return getAdminPhones().includes(digits);
}

function getAdminSecret() {
  return String(
    process.env.ADMIN_TOKEN_SECRET || process.env.OTP_HMAC_SECRET || 'innings-admin-dev-secret'
  );
}

function getUserTokenSecret() {
  return String(
    process.env.USER_TOKEN_SECRET ||
      process.env.OTP_HMAC_SECRET ||
      process.env.ADMIN_TOKEN_SECRET ||
      'innings-user-dev-secret'
  );
}

function signHmacToken(payloadObj, secret) {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyHmacToken(token, secret) {
  const raw = String(token || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(expectedSig, 'utf8');
  const b = Buffer.from(sigB64, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!decoded?.phone || Date.now() > Number(decoded.exp || 0)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function createAdminToken(phone, playerId) {
  const digits = normalizePhoneDigits(phone);
  if (!isAdminPhone(digits)) return null;
  return signHmacToken(
    {
      phone: digits,
      playerId: playerId || `p_${digits}`,
      role: 'admin',
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
    },
    getAdminSecret()
  );
}

function verifyAdminToken(token) {
  const decoded = verifyHmacToken(token, getAdminSecret());
  if (!decoded || !isAdminPhone(decoded.phone)) return null;
  return decoded;
}

function createUserToken(phone, playerId) {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 10) return null;
  return signHmacToken(
    {
      phone: digits,
      playerId: playerId || `p_${digits}`,
      role: isAdminPhone(digits) ? 'admin' : 'player',
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
    },
    getUserTokenSecret()
  );
}

function verifyUserToken(token) {
  const decoded = verifyHmacToken(token, getUserTokenSecret());
  if (!decoded || !decoded.playerId) return null;
  return decoded;
}

module.exports = {
  getPaymentConfig,
  isValidUpiId,
  normalizeUpiId,
  calculateServerOrderTotals,
  buildUpiPaymentUri,
  validateUpiUtr,
  createRazorpayGatewayOrder,
  verifyRazorpaySignature,
  isAdminPhone,
  createAdminToken,
  verifyAdminToken,
  createUserToken,
  verifyUserToken,
};
