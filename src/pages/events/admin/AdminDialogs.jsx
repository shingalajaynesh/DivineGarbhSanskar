import React, { useEffect, useState } from 'react';
import { ShieldAlert, UserPlus, RotateCw, ZoomIn, ZoomOut, RotateCcw, Download, X, Phone } from 'lucide-react';
import { Button, Field, Sheet, inputCls, useBodyLock, useEscape } from './ui';

export function ManualEntrySheet({ open, onClose, form, setForm, submitting, onSubmit }) {
  const set = (key, cast = (v) => v) => (e) => setForm({ ...form, [key]: cast(e.target.value) });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="નવી એન્ટ્રી (કેશ / ઓફલાઇન)"
      icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><UserPlus className="h-5 w-5" /></span>}
      footer={(
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>રદ કરો</Button>
          <Button variant="success" className="flex-[2]" disabled={submitting} onClick={onSubmit}>
            {submitting ? 'સેવ થઈ રહ્યું છે...' : 'રજીસ્ટ્રેશન સેવ કરો'}
          </Button>
        </div>
      )}
    >
      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 p-4 min-[420px]:grid-cols-2">
        <Field label="પતિનું નામ *"><input required className={inputCls} value={form.husbandName} onChange={set('husbandName')} /></Field>
        <Field label="પત્નીનું નામ *"><input required className={inputCls} value={form.wifeName} onChange={set('wifeName')} /></Field>
        <Field label="અટક *"><input required className={inputCls} value={form.surname} onChange={set('surname')} /></Field>
        <Field label="મોબાઇલ (10 આંકડા) *">
          <input
            required
            type="tel"
            inputMode="numeric"
            maxLength={10}
            className={`${inputCls} font-mono`}
            value={form.phoneNumber}
            onChange={(e) => setForm({ ...form, phoneNumber: e.target.value.replace(/[^0-9]/g, '') })}
          />
        </Field>
        <Field label="રકમ (₹)"><input type="number" inputMode="numeric" className={inputCls} value={form.amount} onChange={set('amount', Number)} /></Field>
        <Field label="પેમેન્ટ મોડ">
          <select className={inputCls} value={form.paymentMethod} onChange={set('paymentMethod')}>
            <option value="CASH">કેશ / રોકડા</option>
            <option value="UPI">UPI</option>
            <option value="VIP">VIP ગેસ્ટ</option>
          </select>
        </Field>
        <Field label="UTR નંબર"><input className={`${inputCls} font-mono`} value={form.utr} onChange={set('utr')} placeholder="જરૂરી નથી" /></Field>
        <Field label="સ્ટેટસ">
          <select className={inputCls} value={form.status} onChange={set('status')}>
            <option value="approved">Approved (પાસ મળશે)</option>
            <option value="pending">Pending (બાકી)</option>
          </select>
        </Field>
        <div className="min-[420px]:col-span-2">
          <Field label="એડમિન નોટ"><input className={inputCls} value={form.adminNotes} onChange={set('adminNotes')} placeholder="ઉદા. હોલ પર કેશ મળ્યા" /></Field>
        </div>
        <button type="submit" className="hidden" aria-hidden="true" />
      </form>
    </Sheet>
  );
}

const FAKE_REASONS = [
  'ખોટો / એડિટ કરેલ પેમેન્ટ સ્ક્રીનશોટ (Fake Receipt)',
  'ડુપ્લિકેટ UTR નંબર (પહેલેથી વપરાયેલ)',
  'બેંક ખાતામાં રકમ જમા થયેલ નથી',
  'રસીદમાં રકમ મેળ ખાતી નથી'
];

export function FlagFakeSheet({ item, reason, setReason, loading, onCancel, onConfirm }) {
  return (
    <Sheet
      open={Boolean(item)}
      onClose={onCancel}
      size="sm"
      zIndex={70}
      title="ફેક / ફ્રોડ ફ્લેગ કરો"
      subtitle={item ? `${item.inquiryId} રિજેક્ટ થશે અને પાસ બ્લોક થશે` : ''}
      icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-700"><ShieldAlert className="h-5 w-5" /></span>}
      footer={(
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onCancel}>રદ કરો</Button>
          <Button variant="danger" className="flex-1" disabled={loading} onClick={onConfirm}>{loading ? 'પ્રોસેસિંગ...' : 'ફ્લેગ અને રિજેક્ટ'}</Button>
        </div>
      )}
    >
      <div className="space-y-2 p-4">
        <span className="block text-xs font-semibold text-stone-600">કારણ</span>
        {FAKE_REASONS.map((r) => (
          <label key={r} className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm ${reason === r ? 'border-red-300 bg-red-50 text-red-900' : 'border-[#E7DED0] bg-white text-stone-800'}`}>
            <input type="radio" name="fake-reason" className="h-4 w-4 accent-red-700" checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </div>
    </Sheet>
  );
}

/** Full-screen image view for the couple photo and the payment receipt */
export function ImageLightbox({ image, onClose }) {
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  useEffect(() => { setZoom(1); setRotate(0); }, [image?.url]);
  useBodyLock(Boolean(image));
  useEscape(Boolean(image), onClose);
  if (!image) return null;
  const tool = 'flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25';
  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black/95" onClick={onClose} role="dialog" aria-modal="true">
      <div className="flex shrink-0 items-center gap-2 px-3 py-2 text-white" onClick={(e) => e.stopPropagation()} style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{image.title}</p>
          {image.phone && (
            <a href={`tel:+91${image.phone}`} className="inline-flex items-center gap-1 text-xs text-white/70"><Phone className="h-3 w-3" />+91 {image.phone}</a>
          )}
        </div>
        <button type="button" className={tool} onClick={() => setRotate((r) => (r + 90) % 360)} title="ફેરવો"><RotateCw className="h-5 w-5" /></button>
        <button type="button" className={`${tool} hidden min-[400px]:flex`} onClick={() => setZoom((z) => Math.min(z + 0.35, 4))} title="મોટું"><ZoomIn className="h-5 w-5" /></button>
        <button type="button" className={`${tool} hidden min-[400px]:flex`} onClick={() => setZoom((z) => Math.max(z - 0.35, 0.5))} title="નાનું"><ZoomOut className="h-5 w-5" /></button>
        {(zoom !== 1 || rotate !== 0) && (
          <button type="button" className={tool} onClick={() => { setZoom(1); setRotate(0); }} title="રીસેટ"><RotateCcw className="h-5 w-5" /></button>
        )}
        <a href={image.url} target="_blank" rel="noopener noreferrer" className={tool} title="ડાઉનલોડ"><Download className="h-5 w-5" /></a>
        <button type="button" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-white text-stone-900" onClick={onClose} title="બંધ કરો"><X className="h-5 w-5" /></button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2">
        <img
          src={image.url}
          alt={image.title}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
          className="max-h-full max-w-full object-contain transition-transform duration-150"
          style={{ transform: `scale(${zoom}) rotate(${rotate}deg)` }}
        />
      </div>
    </div>
  );
}
