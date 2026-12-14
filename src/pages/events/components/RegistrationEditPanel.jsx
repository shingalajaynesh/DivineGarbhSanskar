import React, { useEffect, useState } from 'react';
import { Pencil, Upload, Save, X, ImageIcon, Ticket, Smartphone } from 'lucide-react';
import { API_BASE } from '../../../utils/apiConfig';
import {
  generateDigitalPassCanvas,
  generateInvitationCanvas,
  downloadCanvasImage
} from '../canvasPassGenerator';
import { Button, Field, inputCls } from '../admin/ui';

const PAYMENT_METHODS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CASH', label: 'કેશ / રોકડા' },
  { value: 'DIRECT_TRANSFER', label: 'બેંક ટ્રાન્સફર' },
  { value: 'VIP', label: 'VIP ગેસ્ટ' },
  { value: 'COMPLIMENTARY', label: 'ફ્રી (Complimentary)' }
];

const formFrom = (item) => ({
  husbandName: item?.husbandName || '',
  wifeName: item?.wifeName || '',
  surname: item?.surname || '',
  phoneNumber: item?.phoneNumber || '',
  utr: item?.utr || '',
  amount: item?.amount != null ? String(item.amount) : '',
  paymentMethod: item?.paymentMethod || 'UPI'
});

function ImagePicker({ label, current, preview, onPick, fit = 'cover', emptyText }) {
  const shown = preview || current;
  return (
    <div className="min-w-0 space-y-1.5">
      <span className="block text-xs font-semibold text-stone-600">{label}</span>
      <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-xl border border-[#DCD1BF] bg-[#F3EADB]">
        {shown ? (
          <img src={shown} alt="" className={`h-full w-full ${fit === 'cover' ? 'object-cover' : 'object-contain bg-white'}`} />
        ) : (
          <span className="px-2 text-center text-xs text-stone-500">{emptyText}</span>
        )}
        {preview && (
          <span className="absolute left-2 top-2 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white">નવો</span>
        )}
      </div>
      <label className="flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DCD1BF] bg-white px-2 text-xs font-semibold text-stone-800 hover:bg-stone-50">
        <Upload className="h-3.5 w-3.5" />
        <span>{shown ? 'બદલો' : 'અપલોડ કરો'}</span>
        <input type="file" accept="image/*" className="hidden" onChange={onPick} />
      </label>
    </div>
  );
}

/**
 * Edit everything about a registration: names, mobile, UTR, amount, payment mode,
 * couple photo and payment screenshot. Only changed fields are sent.
 */
export default function RegistrationEditPanel({ item, password, resolveUrl, onSaved, editing, onEditingChange }) {
  const [form, setForm] = useState(formFrom(item));
  const [photoFile, setPhotoFile] = useState(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setForm(formFrom(item));
    setPhotoFile(null);
    setReceiptFile(null);
    setError('');
  };

  // Reset when another couple is opened or the saved data changes
  useEffect(reset, [item?.inquiryId, item?.updatedAt]);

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

  const original = formFrom(item);
  const changedKeys = Object.keys(form).filter((k) => form[k] !== original[k]);
  const hasChanges = changedKeys.length > 0 || photoFile || receiptFile;

  const handleSave = async () => {
    if (!hasChanges) { onEditingChange?.(false); return; }
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      changedKeys.forEach((key) => body.append(key, form[key]));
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
      setPhotoFile(null);
      setReceiptFile(null);
      onEditingChange?.(false);
      onSaved?.({ message: json.message });
    } catch {
      setError('સર્વર સાથે જોડાણ ન થયું. ફરી પ્રયાસ કરો.');
    } finally {
      setSaving(false);
    }
  };

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  if (!editing) {
    return (
      <Button variant="outline" className="w-full" onClick={() => onEditingChange?.(true)}>
        <Pencil className="h-4 w-4" />
        <span>વિગતો, ફોટો અથવા સ્ક્રીનશોટ એડિટ કરો</span>
      </Button>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border-2 border-[#C99A2E]/60 bg-[#FFFCF5] p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
          <Pencil className="h-4 w-4 text-[#5D1A00]" />
          રજીસ્ટ્રેશન એડિટ કરો
        </h3>
        <span className="font-mono text-xs text-stone-500">{item.inquiryId}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <Field label="પતિનું નામ"><input className={inputCls} value={form.husbandName} onChange={set('husbandName')} /></Field>
        <Field label="પત્નીનું નામ"><input className={inputCls} value={form.wifeName} onChange={set('wifeName')} /></Field>
        <Field label="અટક"><input className={inputCls} value={form.surname} onChange={set('surname')} /></Field>
        <Field label="મોબાઇલ નંબર">
          <input className={`${inputCls} font-mono`} inputMode="numeric" maxLength={14} value={form.phoneNumber} onChange={set('phoneNumber')} />
        </Field>
        <Field label="રકમ (₹)">
          <input className={inputCls} type="number" inputMode="numeric" min="0" value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="પેમેન્ટ મોડ">
          <select className={inputCls} value={form.paymentMethod} onChange={set('paymentMethod')}>
            {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Field>
        <div className="min-[420px]:col-span-2">
          <Field label="UTR નંબર"><input className={`${inputCls} font-mono`} value={form.utr} onChange={set('utr')} placeholder="12 આંકડાનો UTR" /></Field>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <ImagePicker
          label="કપલ ફોટો"
          current={item.couplePhoto ? resolveUrl(item.couplePhoto) : ''}
          preview={photoPreview}
          onPick={pickImage(setPhotoFile)}
          emptyText="ફોટો નથી"
        />
        <ImagePicker
          label="પેમેન્ટ સ્ક્રીનશોટ"
          current={item.receiptUrl || item.paymentScreenshot ? resolveUrl(item.receiptUrl || item.paymentScreenshot) : ''}
          preview={receiptPreview}
          onPick={pickImage(setReceiptFile)}
          fit="contain"
          emptyText="સ્ક્રીનશોટ નથી"
        />
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}

      <div className="flex gap-2">
        <Button variant="success" className="flex-1" onClick={handleSave} disabled={saving}>
          <Save className="h-4 w-4" />
          <span>{saving ? 'સેવ થઈ રહ્યું છે...' : hasChanges ? 'સેવ કરો' : 'કોઈ ફેરફાર નથી'}</span>
        </Button>
        <Button variant="outline" onClick={() => { reset(); onEditingChange?.(false); }} disabled={saving}>
          <X className="h-4 w-4" />
          <span>રદ કરો</span>
        </Button>
      </div>
    </div>
  );
}

/** Download this couple's pass, story invitation and photo frame post. */
export function CoupleDownloads({ item, resolveUrl }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const runDownload = async (kind) => {
    setBusy(kind);
    setError('');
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

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {[
          { kind: 'pass', label: 'પાસ', icon: Ticket },
          { kind: 'story', label: 'ઇન્વિટેશન', icon: Smartphone },
          { kind: 'frame', label: 'ફોટો પોસ્ટ', icon: ImageIcon }
        ].map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => runDownload(kind)}
            disabled={Boolean(busy)}
            className="flex min-h-[64px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-[#E7DED0] bg-[#FBF6EC] px-1 text-xs font-semibold text-[#5D1A00] transition hover:border-[#C99A2E] hover:bg-[#F6ECD9] disabled:opacity-50"
          >
            <Icon className="h-5 w-5" />
            <span>{busy === kind ? 'બને છે...' : label}</span>
          </button>
        ))}
      </div>
      {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
