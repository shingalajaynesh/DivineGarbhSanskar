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

export const SITE_URL = 'https://www.thedivinegarbhsanskar.com';
export const DEFAULT_MAP_URL = 'https://www.google.com/maps/search/?api=1&query=Jamna+Baa+Bhavan+Surat';

export const passUrl = (id) => `${SITE_URL}/pass/${id}`;
export const invitationUrl = (id) => `${SITE_URL}/invitation/${id}`;

const handle = (h) => {
  const v = String(h || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
  if (!v) return '';
  return v.startsWith('@') ? v : `@${v}`;
};

export const instagramTags = (s = {}) =>
  [handle(s.instagramMain || '@divinegarbhsanskar'), handle(s.instagramDoctor)].filter(Boolean).join(' ');

// Event settings used in WhatsApp messages; the admin page keeps this up to date
let messageSettings = {};
export const setMessageSettings = (settings) => { messageSettings = settings || {}; };

const formatPhone = (raw) => {
  const d = String(raw || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : '+91 96384 84545';
};

export const buildWhatsappMessage = (item, settings = messageSettings) => {
  const s = settings || {};
  const names = `${item.husbandName || ''} & ${item.wifeName || ''}`.trim();
  const date = s.dateGujarati || '19 December 2026, શનિવાર';
  const time = s.time || 'રાત્રે 8:30 PM';
  const venue = s.venue || 'જમના બા ભવન, સુરત';
  const map = !s.venueMapUrl || s.venueMapUrl === 'https://maps.google.com' ? DEFAULT_MAP_URL : s.venueMapUrl;
  const helpline = formatPhone(s.supportPhone || s.supportWhatsapp);
  const tags = instagramTags(s);
  const details = `📅 તારીખ: ${date}\n⏰ સમય: ${time}\n📍 સ્થળ: ${venue}\n🗺️ Google Map: ${map}`;

  if (item.status === 'approved') {
    return `નમસ્તે ${names} 🙏

*દિવ્ય ગર્ભયાત્રા* માટે તમારું કપલ રજીસ્ટ્રેશન કન્ફર્મ થયું છે. 🎉
રજીસ્ટ્રેશન ID: *${item.inquiryId}*

🎫 *તમારો ડિજિટલ એન્ટ્રી પાસ:*
${passUrl(item.inquiryId)}
(ઇવેન્ટના દિવસે ગેટ પર આ પાસનો QR કોડ બતાવવો.)

💌 *તમારું પર્સનલ ઇન્વિટેશન કાર્ડ:*
${invitationUrl(item.inquiryId)}
(લિંક ખોલીને ફોટો સેટ કરો અને કાર્ડ ડાઉનલોડ કરો.)

${details}

📲 *ખાસ વિનંતી:*
ઇન્વિટેશન કાર્ડ ડાઉનલોડ કરીને તમારા Instagram પર સ્ટોરી / પોસ્ટ મૂકો અને ${tags} ને *ટેગ, મેન્શન અને Collaboration* કરો, જેથી અમે તમારી સ્ટોરી રી-શેર કરી શકીએ! 📸✨

📞 મદદ માટે: ${helpline}

— ટીમ The Divine Garbh Sanskar`;
  }

  if (item.status === 'rejected') {
    return `નમસ્તે ${names} 🙏

દિવ્ય ગર્ભયાત્રા રજીસ્ટ્રેશન (${item.inquiryId}) બાબતે તમારો સંપર્ક કરીએ છીએ.${item.rejectionReason ? `\nકારણ: ${item.rejectionReason}` : ''}

વધુ માહિતી માટે આ નંબર પર સંપર્ક કરો: ${helpline}

— ટીમ The Divine Garbh Sanskar`;
  }

  return `નમસ્તે ${names} 🙏

*દિવ્ય ગર્ભયાત્રા* માટે તમારું રજીસ્ટ્રેશન મળી ગયું છે.
રજીસ્ટ્રેશન ID: *${item.inquiryId}*
પેમેન્ટ ચકાસણી પછી તમારો પાસ અહીં મળશે:
${passUrl(item.inquiryId)}

${details}

📞 મદદ માટે: ${helpline}

— ટીમ The Divine Garbh Sanskar`;
};

export const whatsappLink = (item, settings) =>
  `https://wa.me/91${String(item.phoneNumber || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(buildWhatsappMessage(item, settings))}`;
