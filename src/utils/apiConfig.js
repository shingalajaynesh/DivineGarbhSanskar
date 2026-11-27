/**
 * API Base URL Configuration
 * Supports:
 * 1. Local Development (proxied via Vite or localhost:4100)
 * 2. Vercel Frontend + Render Backend via VITE_API_URL environment variable
 *    (e.g., VITE_API_URL=https://thedivinegarbhsanskar-backend.onrender.com)
 * 3. Fallback to same-origin /api
 */

const rawApiUrl = import.meta.env.VITE_API_URL || '';

export const API_BASE = rawApiUrl
  ? `${rawApiUrl.replace(/\/+$/, '')}/api`
  : '/api';

/**
 * Fetch wrapper with AbortController timeout so slow Render cold-starts
 * or dropped mobile connections never hang indefinitely.
 */
export const fetchWithTimeout = async (url, options = {}, timeoutMs = 45000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('સર્વર જવાબ આપવામાં વધુ સમય લઈ રહ્યું છે (Timeout). કૃપા કરીને થોડી ક્ષણ પછી ફરી પ્રયાસ કરો.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

export default API_BASE;
