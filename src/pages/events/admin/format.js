import { API_BASE } from '../../../utils/apiConfig';

// Resolve backend asset and API URLs
export const resolveApiUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/api')) {
    if (API_BASE.startsWith('http')) return `${API_BASE}${url.replace(/^\/api/, '')}`;
    return url;
  }
  return `${API_BASE}/${url.replace(/^\/+/, '')}`;
};

// Indian Standard Time, readable
export const formatISTDateTime = (dateStr) => {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'N/A';
  try {
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
    });
  } catch {
    return d.toLocaleString();
  }
};

export const formatTimeAgo = (dateStr) => {
  if (!dateStr) return '';
  const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (!Number.isFinite(diffSec)) return '';
  if (diffSec < 60) return 'હમણાં જ';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} મિનિટ પહેલાં`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} કલાક પહેલાં`;
  const days = Math.floor(hr / 24);
  return days === 1 ? 'ગઈકાલે' : `${days} દિવસ પહેલાં`;
};

export const whatsappLink = (item) =>
  `https://wa.me/91${item.phoneNumber}?text=${encodeURIComponent(
    `નમસ્તે ${item.husbandName}જી, The Divine Garbh Sanskar દ્વારા આયોજિત દિવ્ય ગર્ભયાત્રા સેમિનાર માટે તમારી ઇન્ક્વાયરી ID: ${item.inquiryId} બાબતે...`
  )}`;
