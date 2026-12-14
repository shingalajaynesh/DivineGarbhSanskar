import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { CalendarDays, Clock, MapPin, Ticket, Instagram, Copy, MessageCircle, RefreshCw, AlertCircle } from 'lucide-react';
import { API_BASE } from '../../utils/apiConfig';
import InvitationEditor from './components/InvitationEditor';
import { SITE_URL, instagramTags } from './admin/format';

export default function InvitationPage() {
  const { inquiryId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/status/${encodeURIComponent(String(inquiryId || '').trim())}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || 'ઇન્વિટેશન મળ્યું નથી.');
      setData(json.data);
    } catch (err) {
      setError(err.message || 'સર્વર સાથે જોડાણ ન થયું.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [inquiryId]);

  const handleSave = async (values) => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch(`${API_BASE}/invitation/${encodeURIComponent(data.inquiryId)}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values)
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setData((prev) => ({ ...prev, invite: json.invite }));
        setMessage('✓ ફોટોની જગ્યા સેવ થઈ. હવે ડાઉનલોડ કરો.');
      } else {
        if (json.invite) setData((prev) => ({ ...prev, invite: json.invite }));
        setMessage('');
        alert(json.error || 'સેવ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર સાથે જોડાણ ન થયું.');
    } finally {
      setSaving(false);
    }
  };

  const copy = (text, key) => {
    try { navigator.clipboard.writeText(text); } catch { /* old browsers */ }
    setCopied(key);
    setTimeout(() => setCopied(''), 2000);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F3EC] font-sans text-stone-700">
        <RefreshCw className="mr-2 h-5 w-5 animate-spin text-[#5D1A00]" />ઇન્વિટેશન લોડ થઈ રહ્યું છે...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F3EC] p-4 font-sans">
        <div className="w-full max-w-sm space-y-3 rounded-3xl border border-[#E7DED0] bg-white p-6 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-red-600" />
          <p className="font-semibold text-stone-900">{error || 'ઇન્વિટેશન મળ્યું નથી.'}</p>
          <button type="button" onClick={load} className="min-h-[44px] w-full cursor-pointer rounded-xl bg-[#5D1A00] font-semibold text-white">ફરી પ્રયાસ કરો</button>
          <Link to="/divy-garbhyatra" className="block text-sm text-stone-500">ઇવેન્ટ પેજ પર જાઓ</Link>
        </div>
      </div>
    );
  }

  const ev = data.event || {};
  const name = `${data.husbandName} & ${data.wifeName} ${data.surname}`;
  const invitationUrl = `${SITE_URL}/invitation/${data.inquiryId}`;
  const tags = instagramTags(ev);
  const caption = `અમે આવી રહ્યા છીએ દિવ્ય ગર્ભયાત્રામાં 🙏✨\n${ev.dateGujarati || ''} · ${ev.venue || ''}\n${tags}`;
  const shareText = `અમે દિવ્ય ગર્ભયાત્રામાં આવી રહ્યા છીએ! 🙏\nઅમારું ઇન્વિટેશન કાર્ડ જુઓ:\n${invitationUrl}`;

  return (
    <div className="min-h-screen bg-[#F7F3EC] pb-10 font-sans text-stone-900">
      <Helmet><title>{`${data.husbandName} & ${data.wifeName} · Invitation · દિવ્ય ગર્ભયાત્રા`}</title></Helmet>

      <header className="bg-[#5D1A00] px-4 pb-5 pt-5 text-center text-white" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}>
        <img src="/logo.jpg" alt="" className="mx-auto h-12 w-12 rounded-full border-2 border-[#C99A2E] bg-white object-contain p-0.5" />
        <p className="mt-2 text-xs text-white/70">તમારું પર્સનલ ઇન્વિટેશન કાર્ડ</p>
        <h1 className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">{name}</h1>
        <p className="font-mono text-xs text-white/60">{data.inquiryId}</p>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-3 pt-4 sm:px-5">
        <section className="rounded-3xl border border-[#E7DED0] bg-white p-3 sm:p-5">
          <InvitationEditor data={data} mode="couple" onSave={handleSave} saving={saving} message={message} />
        </section>

        {/* Event details */}
        <section className="space-y-2 rounded-3xl border border-[#E7DED0] bg-white p-4">
          <h2 className="text-base font-bold">{ev.title || 'દિવ્ય ગર્ભયાત્રા'}</h2>
          <p className="flex items-center gap-2 text-sm text-stone-700"><CalendarDays className="h-4 w-4 text-[#5D1A00]" />{ev.dateGujarati}</p>
          <p className="flex items-center gap-2 text-sm text-stone-700"><Clock className="h-4 w-4 text-[#5D1A00]" />{ev.time}</p>
          <p className="flex items-center gap-2 text-sm text-stone-700"><MapPin className="h-4 w-4 text-[#5D1A00]" />{ev.venue}</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {ev.venueMapUrl && (
              <a href={ev.venueMapUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#DCD1BF] text-sm font-semibold text-stone-800">
                <MapPin className="h-4 w-4" />Google Map
              </a>
            )}
            <Link to={`/pass/${data.inquiryId}`} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#5D1A00] text-sm font-semibold text-white">
              <Ticket className="h-4 w-4" />એન્ટ્રી પાસ
            </Link>
          </div>
        </section>

        {/* Instagram request */}
        <section className="space-y-3 rounded-3xl border border-[#E7DED0] bg-gradient-to-br from-[#FFF4F0] to-white p-4">
          <h2 className="flex items-center gap-2 text-base font-bold"><Instagram className="h-5 w-5 text-[#C13584]" />Instagram પર શેર કરો</h2>
          <p className="text-sm leading-relaxed text-stone-700">
            કાર્ડ ડાઉનલોડ કરીને Instagram સ્ટોરી / પોસ્ટ મૂકો અને <strong>{tags}</strong> ને ટેગ, મેન્શન અને Collaboration કરો. અમે તમારી સ્ટોરી રી-શેર કરીશું! 📸
          </p>
          <div className="rounded-xl border border-[#E7DED0] bg-white p-3 text-sm whitespace-pre-line text-stone-700">{caption}</div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => copy(caption, 'caption')} className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DCD1BF] bg-white text-sm font-semibold text-stone-800">
              <Copy className="h-4 w-4" />{copied === 'caption' ? 'કૉપિ થયું ✓' : 'કેપ્શન કૉપિ'}
            </button>
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-semibold text-white">
              <MessageCircle className="h-4 w-4" />WhatsApp શેર
            </a>
          </div>
        </section>

        <p className="text-center text-xs text-stone-500">© The Divine Garbh Sanskar</p>
      </main>
    </div>
  );
}
