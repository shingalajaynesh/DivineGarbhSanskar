import React, { useEffect, useState } from 'react';
import { Pencil, Upload, Save, X, Download, ImageIcon, Ticket } from 'lucide-react';
import { API_BASE } from '../../../utils/apiConfig';
import {
  generateDigitalPassCanvas,
  generateInvitationCanvas,
  downloadCanvasImage
} from '../canvasPassGenerator';

const emptyForm = (item) => ({
  husbandName: item?.husbandName || '',
  wifeName: item?.wifeName || '',
  surname: item?.surname || '',
  phoneNumber: item?.phoneNumber || '',
  utr: item?.utr || ''
});

/**
 * Admin panel block: edit couple details, replace couple photo / payment screenshot,
 * and download the couple's pass, invitation story and photo frame.
 */
export default function RegistrationEditPanel({ item, password, resolveUrl, onSaved }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm(item));
  const [photoFile, setPhotoFile] = useState(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  // Reset when another couple is opened
  useEffect(() => {
    setForm(emptyForm(item));
    setPhotoFile(null);
    setReceiptFile(null);
    setError('');
    setOpen(false);
  }, [item?.inquiryId]);

  useEffect(() => {
    if (!photoFile) { setPhotoPreview(''); return undefined; }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (!receiptFile) { setReceiptPreview(''); return undefined; }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptFile]);

  if (!item) return null;

  const pickImage = (setter) => (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('ફક્ત ફોટો (JPG / PNG) ફાઇલ પસંદ કરો.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('ફોટો ૧૫ MB થી નાનો હોવો જોઈએ.');
      return;
    }
    setError('');
    setter(file);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => {
        if ((item[key] || '') !== value) body.append(key, value);
      });
      if (photoFile) body.append('couplePhoto', photoFile);
      if (receiptFile) body.append('paymentScreenshot', receiptFile);

      const res = await fetch(`${API_BASE}/admin/registrations/${encodeURIComponent(item.inquiryId)}`, {
        method: 'PUT',
        headers: { Authorization: password },
        body
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || 'સેવ કરવામાં ભૂલ આવી.');
        return;
      }
      onSaved?.({ message: json.message });
      setPhotoFile(null);
      setReceiptFile(null);
      setOpen(false);
    } catch {
      setError('સર્વર સાથે જોડાણ ન થયું. ફરી પ્રયાસ કરો.');
    } finally {
      setSaving(false);
    }
  };

  // Download pass / invitation for this couple. The admin photo URL needs the password,
  // which the list URL already carries.
  const runDownload = async (kind) => {
    setBusy(kind);
    try {
      const data = { ...item, couplePhoto: item.couplePhoto ? resolveUrl(item.couplePhoto) : '' };
      const renderers = {
        pass: generateDigitalPassCanvas,
        story: (canvas, d) => generateInvitationCanvas(canvas, d, 'story'),
        frame: (canvas, d) => generateInvitationCanvas(canvas, d, 'frame')
      };
      const names = { pass: 'Pass', story: 'Invitation_Story', frame: 'Couple_Frame' };
      await downloadCanvasImage(renderers[kind], data, `${names[kind]}_${item.inquiryId}_${item.surname || ''}.png`);
    } catch (err) {
      console.error(err);
      setError('ઇમેજ બનાવવામાં ભૂલ આવી.');
    } finally {
      setBusy('');
    }
  };

  const field = (key, label, props = {}) => (
    <label className="block">
      <span className="text-[11px] font-semibold text-slate-500">{label}</span>
      <input
        value={form[key]}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
        className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
        {...props}
      />
    </label>
  );

  return (
    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-700 text-[11px] uppercase tracking-wide">ફોટો, પાસ અને ઇન્વિટેશન</span>
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
            <span>એડિટ કરો</span>
          </button>
        )}
      </div>

      {/* Downloads */}
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { kind: 'pass', label: 'પાસ', icon: Ticket },
          { kind: 'story', label: 'ઇન્વિટેશન', icon: Download },
          { kind: 'frame', label: 'ફોટો ફ્રેમ', icon: ImageIcon }
        ].map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => runDownload(kind)}
            disabled={Boolean(busy)}
            className="py-1.5 px-2 rounded-lg bg-[#5D1A00] hover:bg-[#4A1208] text-white font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Icon className="w-3 h-3" />
            <span>{busy === kind ? '...' : label}</span>
          </button>
        ))}
      </div>

      {open && (
        <div className="space-y-2.5 pt-1 border-t border-amber-200">
          <div className="grid grid-cols-2 gap-2">
            {field('husbandName', 'પતિનું નામ')}
            {field('wifeName', 'પત્નીનું નામ')}
            {field('surname', 'અટક')}
            {field('phoneNumber', 'મોબાઇલ', { inputMode: 'numeric', maxLength: 14 })}
          </div>
          {field('utr', 'UTR નંબર')}

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-500 block">કપલ ફોટો</span>
              <div className="w-full aspect-square rounded-lg overflow-hidden bg-white border border-slate-200 flex items-center justify-center">
                {photoPreview || item.couplePhoto ? (
                  <img src={photoPreview || resolveUrl(item.couplePhoto)} alt="Couple" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[11px] text-slate-400">ફોટો નથી</span>
                )}
              </div>
              <label className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{item.couplePhoto || photoFile ? 'ફોટો બદલો' : 'ફોટો અપલોડ'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={pickImage(setPhotoFile)} />
              </label>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-slate-500 block">પેમેન્ટ સ્ક્રીનશોટ</span>
              <div className="w-full aspect-square rounded-lg overflow-hidden bg-white border border-slate-200 flex items-center justify-center">
                {receiptPreview || item.receiptUrl || item.paymentScreenshot ? (
                  <img src={receiptPreview || resolveUrl(item.receiptUrl || item.paymentScreenshot)} alt="Receipt" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-[11px] text-slate-400">સ્ક્રીનશોટ નથી</span>
                )}
              </div>
              <label className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-white border border-slate-300 font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{item.receiptUrl || item.paymentScreenshot || receiptFile ? 'સ્ક્રીનશોટ બદલો' : 'સ્ક્રીનશોટ અપલોડ'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={pickImage(setReceiptFile)} />
              </label>
            </div>
          </div>

          {error && <p className="text-[11px] font-semibold text-red-700">{error}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'સેવ થઈ રહ્યું છે...' : 'સેવ કરો'}</span>
            </button>
            <button
              type="button"
              onClick={() => { setOpen(false); setForm(emptyForm(item)); setPhotoFile(null); setReceiptFile(null); setError(''); }}
              className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>રદ કરો</span>
            </button>
          </div>
        </div>
      )}
      {!open && error && <p className="text-[11px] font-semibold text-red-700">{error}</p>}
    </div>
  );
}
