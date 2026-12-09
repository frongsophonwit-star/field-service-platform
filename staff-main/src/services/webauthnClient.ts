import { DEFAULT_COMPANY_BRANDING, type CompanyBranding } from '../types';

export function isBiometricSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials !== 'undefined'
  );
}

export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (!isBiometricSupported()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function slugifyBrandHost(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  return cleaned || 'service';
}

export async function registerDeviceBiometric(
  authToken: string,
  label = 'ลายนิ้วมือ / สแกนใบหน้า',
  branding?: Pick<CompanyBranding, 'companyName'>
): Promise<{ ok: boolean; biometricCount: number }> {
  if (!isBiometricSupported()) {
    throw new Error('อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการปลดล็อกด้วย Biometric (WebAuthn)');
  }

  const companyName = (branding?.companyName || DEFAULT_COMPANY_BRANDING.companyName).trim();
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: companyName,
        id: window.location.hostname,
      },
      user: {
        id: userId,
        name: `staff@${slugifyBrandHost(companyName)}.local`,
        displayName: `เจ้าหน้าที่ ${companyName}`,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('ยกเลิกการลงทะเบียนลายนิ้วมือ/ใบหน้า');
  }

  const credentialId = bufferToBase64Url(credential.rawId);

  const res = await fetch('/api/auth/webauthn/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ credentialId, label }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'ลงทะเบียน Biometric ไม่สำเร็จ');
  }

  return (await res.json()) as { ok: boolean; biometricCount: number };
}

export async function unlockWithDeviceBiometric(): Promise<{
  token: string;
  user?: import('../types').AppUser;
  attendance?: {
    activeLog?: import('../types').AttendanceLog | null;
    autoClosedLogs?: import('../types').AttendanceLog[];
    reusedExisting?: boolean;
  };
}> {
  if (!isBiometricSupported()) {
    throw new Error('อุปกรณ์นี้ไม่รองรับ WebAuthn Biometric');
  }

  const challengeRes = await fetch('/api/auth/webauthn/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!challengeRes.ok) {
    const err = (await challengeRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'ยังไม่ได้ลงทะเบียนลายนิ้วมือหรือ Face ID');
  }

  const { challengeId, challenge, credentialIds } = (await challengeRes.json()) as {
    challengeId: string;
    challenge: string;
    credentialIds: string[];
  };

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(challenge) as BufferSource,
      rpId: window.location.hostname,
      allowCredentials: credentialIds.map((id) => ({
        type: 'public-key' as const,
        id: base64UrlToUint8Array(id) as BufferSource,
      })),
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('ยกเลิกการสแกนลายนิ้วมือ/ใบหน้า');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  const verifyRes = await fetch('/api/auth/webauthn/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeId,
      credentialId: bufferToBase64Url(assertion.rawId),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    }),
  });

  if (!verifyRes.ok) {
    const err = (await verifyRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'ยืนยันตัวตนด้วย Biometric ไม่สำเร็จ');
  }

  const data = (await verifyRes.json()) as {
    token: string;
    user?: import('../types').AppUser;
    attendance?: {
      activeLog?: import('../types').AttendanceLog | null;
      autoClosedLogs?: import('../types').AttendanceLog[];
      reusedExisting?: boolean;
    };
  };
  return { token: data.token, user: data.user, attendance: data.attendance };
}
