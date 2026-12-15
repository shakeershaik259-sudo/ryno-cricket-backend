// ============================================================
// INNINGS REAL-TIME SMS OTP PROVIDER ADAPTER
// Supports: Twilio Verify, Twilio SMS, Fast2SMS (India), MSG91, Supabase Phone Auth
// ============================================================

const crypto = require('crypto');
const { Buffer } = require('buffer');

function normalizeCountryCode(raw) {
  const digits = String(raw || '91').replace(/\D/g, '') || '91';
  return `+${digits}`;
}

function normalizeLocalPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

function buildE164Phone(countryCode, rawPhone) {
  const trimmed = String(rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+') && digits.length >= 11) {
    return `+${digits}`;
  }
  const code = normalizeCountryCode(countryCode);
  const local = normalizeLocalPhone(digits);
  return `${code}${local}`;
}

function getOtpSecret() {
  return (
    process.env.OTP_HMAC_SECRET ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    'innings-otp-hmac-key-2026'
  );
}

function generateSecureOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(fullPhone, otpCode) {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${String(fullPhone).trim()}:${String(otpCode).trim()}`)
    .digest('hex');
}

function verifyOtpHash(fullPhone, otpCode, storedHash) {
  if (!storedHash || !otpCode) return false;
  const candidate = hashOtp(fullPhone, otpCode);
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(String(storedHash), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getConfiguredSmsProvider() {
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_VERIFY_SERVICE_SID
  ) {
    return 'twilio_verify';
  }
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  ) {
    return 'twilio_sms';
  }
  if (process.env.FAST2SMS_API_KEY) {
    return 'fast2sms';
  }
  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    return 'msg91';
  }
  if (
    process.env.SUPABASE_PHONE_AUTH === 'true' &&
    process.env.SUPABASE_URL &&
    (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY)
  ) {
    return 'supabase_auth';
  }
  return 'dev_fallback';
}

function getSupabaseKey() {
  return (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_KEY ||
    ''
  );
}

async function sendViaTwilioVerify(fullPhone) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;

  const body = new URLSearchParams({
    To: fullPhone,
    Channel: 'sms',
  });

  const res = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Twilio Verify error (${res.status})`);
  }
  return { smsSent: true, provider: 'twilio_verify', usesProviderCheck: true };
}

async function checkTwilioVerify(fullPhone, otpCode) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;

  const body = new URLSearchParams({
    To: fullPhone,
    Code: String(otpCode).trim(),
  });

  const res = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { valid: false, reason: data.message || 'PROVIDER_REJECTED' };
  }
  return {
    valid: data.status === 'approved' || Boolean(data.valid),
    reason: data.status === 'approved' ? undefined : 'INVALID_CODE',
  };
}

async function sendViaTwilioSms(fullPhone, otpCode) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;

  const body = new URLSearchParams({
    To: fullPhone,
    From: from,
    Body: `Your Innings Cricket verification code is ${otpCode}. Valid for 10 minutes. Do not share this OTP.`,
  });

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Twilio SMS error (${res.status})`);
  }
  return { smsSent: true, provider: 'twilio_sms', usesProviderCheck: false };
}

async function sendViaFast2Sms(localPhone, otpCode) {
  const apiKey = process.env.FAST2SMS_API_KEY;
  const route = process.env.FAST2SMS_ROUTE || 'otp';
  const payload =
    route === 'dlt'
      ? {
          route: 'dlt',
          sender_id: process.env.FAST2SMS_SENDER_ID || 'INNING',
          message: process.env.FAST2SMS_MESSAGE_ID || '',
          variables_values: otpCode,
          flash: 0,
          numbers: localPhone,
        }
      : route === 'q'
        ? {
            route: 'q',
            message: `Your Innings Cricket OTP is ${otpCode}. Valid for 10 minutes.`,
            language: 'english',
            flash: 0,
            numbers: localPhone,
          }
        : {
            route: 'otp',
            variables_values: otpCode,
            flash: 0,
            numbers: localPhone,
          };

  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.return === false) {
    throw new Error(
      Array.isArray(data.message)
        ? data.message.join(', ')
        : data.message || `Fast2SMS error (${res.status})`
    );
  }
  return { smsSent: true, provider: 'fast2sms', usesProviderCheck: false };
}

async function sendViaMsg91(fullPhone, otpCode) {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_TEMPLATE_ID;
  const mobile = fullPhone.replace(/\D/g, '');
  const params = new URLSearchParams({
    template_id: templateId,
    mobile,
    authkey: authKey,
    otp: otpCode,
  });

  const res = await fetch(`https://control.msg91.com/api/v5/otp?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.type === 'error') {
    throw new Error(data.message || `MSG91 error (${res.status})`);
  }
  return { smsSent: true, provider: 'msg91', usesProviderCheck: false };
}

async function sendViaSupabasePhoneAuth(fullPhone) {
  const supabaseUrl = process.env.SUPABASE_URL.replace(/\/$/, '');
  const supabaseKey = getSupabaseKey();
  const headers = {
    'Content-Type': 'application/json',
    apikey: supabaseKey,
  };
  if (supabaseKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${supabaseKey}`;
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/otp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      phone: fullPhone,
      create_user: true,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.msg || data.error_description || data.message || `Supabase Phone OTP error (${res.status})`);
  }
  return { smsSent: true, provider: 'supabase_auth', usesProviderCheck: true };
}

async function checkSupabasePhoneAuth(fullPhone, otpCode) {
  const supabaseUrl = process.env.SUPABASE_URL.replace(/\/$/, '');
  const supabaseKey = getSupabaseKey();
  const headers = {
    'Content-Type': 'application/json',
    apikey: supabaseKey,
  };
  if (supabaseKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${supabaseKey}`;
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/verify`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      phone: fullPhone,
      token: String(otpCode).trim(),
      type: 'sms',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      valid: false,
      reason: data.msg || data.error_description || 'INVALID_CODE',
    };
  }
  return { valid: true };
}

async function sendOtpSms({ localPhone, fullPhone, otpCode }) {
  const provider = getConfiguredSmsProvider();

  switch (provider) {
    case 'twilio_verify':
      return sendViaTwilioVerify(fullPhone);
    case 'twilio_sms':
      return sendViaTwilioSms(fullPhone, otpCode);
    case 'fast2sms':
      return sendViaFast2Sms(localPhone, otpCode);
    case 'msg91':
      return sendViaMsg91(fullPhone, otpCode);
    case 'supabase_auth':
      return sendViaSupabasePhoneAuth(fullPhone);
    default:
      if (process.env.REQUIRE_REAL_SMS === 'true') {
        throw new Error(
          'Live SMS provider is not configured on the server. Add Fast2SMS, Twilio, MSG91, or Supabase Phone Auth credentials in server/.env.'
        );
      }
      return {
        smsSent: false,
        provider: 'dev_fallback',
        usesProviderCheck: false,
      };
  }
}

async function verifyProviderOtp({ provider, fullPhone, otpCode }) {
  if (provider === 'twilio_verify') {
    return checkTwilioVerify(fullPhone, otpCode);
  }
  if (provider === 'supabase_auth') {
    return checkSupabasePhoneAuth(fullPhone, otpCode);
  }
  return { valid: false, reason: 'UNSUPPORTED_PROVIDER_CHECK' };
}

module.exports = {
  buildE164Phone,
  generateSecureOtp,
  getConfiguredSmsProvider,
  hashOtp,
  normalizeCountryCode,
  normalizeLocalPhone,
  sendOtpSms,
  verifyOtpHash,
  verifyProviderOtp,
};
