import React, { useRef } from 'react';
import { Check, QrCode, RefreshCw, Upload } from 'lucide-react';
import { Button, Card, Field, inputCls } from './ui';

export default function SettingsView({ settings, setSettings, previewQrUrl, saving, onSave, onQrUpload }) {
  const fileRef = useRef(null);
  const set = (key, cast = (v) => v) => (e) => setSettings({ ...settings, [key]: cast(e.target.value) });
  const price = settings.tiers?.[0]?.price ?? 600;

  const setPrice = (e) => {
    const newPrice = Number(e.target.value);
    const tiers = settings.tiers && settings.tiers.length > 0
      ? settings.tiers.map((t, idx) => (idx === 0 ? { ...t, price: newPrice } : t))
      : [{ tierNumber: 1, name: 'કપલ પ્રવેશ પાસ (Limited Time Offer)', minCouple: 1, maxCouple: 500, price: newPrice }];
    setSettings({ ...settings, tiers });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-24 lg:pb-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-900">સેટિંગ્સ</h1>
          <p className="text-sm text-stone-500">UPI, કિંમત, ક્ષમતા અને રજીસ્ટ્રેશન ચાલુ / બંધ.</p>
        </div>
        <Button onClick={onSave} disabled={saving} className="hidden sm:inline-flex">
          {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? 'સેવ થઈ રહ્યું છે...' : 'સેટિંગ્સ સેવ કરો'}
        </Button>
      </div>

      <Card title="રજીસ્ટ્રેશન">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="રજીસ્ટ્રેશન સ્થિતિ">
            <button
              type="button"
              onClick={() => setSettings({ ...settings, isRegistrationOpen: !settings.isRegistrationOpen })}
              className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-lg border px-3 text-sm font-semibold ${
                settings.isRegistrationOpen ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-red-300 bg-red-50 text-red-800'
              }`}
            >
              <span>{settings.isRegistrationOpen ? 'ચાલુ છે (OPEN)' : 'બંધ છે (CLOSED)'}</span>
              <span className={`relative h-6 w-11 rounded-full transition ${settings.isRegistrationOpen ? 'bg-emerald-600' : 'bg-stone-300'}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${settings.isRegistrationOpen ? 'left-[22px]' : 'left-0.5'}`} />
              </span>
            </button>
          </Field>
          <Field label="કુલ કપલ લિમિટ">
            <input type="number" inputMode="numeric" className={inputCls} value={settings.totalCoupleCapacity} onChange={set('totalCoupleCapacity', Number)} />
          </Field>
          <Field label="સપોર્ટ WhatsApp નંબર">
            <input className={`${inputCls} font-mono`} inputMode="numeric" value={settings.supportWhatsapp} onChange={set('supportWhatsapp')} />
          </Field>
        </div>
      </Card>

      <Card title="ઇવેન્ટ વિગત (WhatsApp મેસેજ અને ઇન્વિટેશનમાં દેખાશે)">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="તારીખ"><input className={inputCls} value={settings.dateGujarati || ''} onChange={set('dateGujarati')} placeholder="19 December 2026, શનિવાર" /></Field>
          <Field label="સમય"><input className={inputCls} value={settings.time || ''} onChange={set('time')} placeholder="રાત્રે 8:30 PM" /></Field>
          <Field label="સ્થળ"><input className={inputCls} value={settings.venue || ''} onChange={set('venue')} placeholder="જમના બા ભવન, સુરત" /></Field>
          <Field label="Google Map લિંક" hint="Google Maps માં સ્થળ ખોલી Share → Copy link કરીને અહીં મૂકો.">
            <input className={`${inputCls} font-mono text-xs`} value={settings.venueMapUrl || ''} onChange={set('venueMapUrl')} placeholder="https://maps.app.goo.gl/..." />
          </Field>
          <Field label="હેલ્પલાઇન નંબર"><input className={`${inputCls} font-mono`} value={settings.supportPhone || ''} onChange={set('supportPhone')} placeholder="+91 96384 84545" /></Field>
          <div />
          <Field label="Instagram પેજ (Divine)" hint="ઉદા. @divinegarbhsanskar">
            <input className={`${inputCls} font-mono`} value={settings.instagramMain ?? '@divinegarbhsanskar'} onChange={set('instagramMain')} />
          </Field>
          <Field label="Instagram પેજ (Dr. Taruna Jiyani)" hint="ડૉ. તરુણા જીયાણીનું Instagram નામ લખો">
            <input className={`${inputCls} font-mono`} value={settings.instagramDoctor || ''} onChange={set('instagramDoctor')} placeholder="@..." />
          </Field>
        </div>
      </Card>

      <Card title="કિંમત અને ઓફર">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="મૂળ કિંમત (કાપેલી ₹)">
            <input type="number" inputMode="numeric" className={inputCls} value={settings.originalPrice ?? 900} onChange={set('originalPrice', Number)} />
          </Field>
          <Field label="ઓફર કિંમત (ભરવાની ₹)">
            <input type="number" inputMode="numeric" className={`${inputCls} font-bold text-[#5D1A00]`} value={price} onChange={setPrice} />
          </Field>
          <Field label="ઓફર બેજ લખાણ">
            <input className={inputCls} value={settings.offerBadge || ''} onChange={set('offerBadge')} placeholder="Limited Time Offer • 33% OFF" />
          </Field>
        </div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><QrCode className="h-4 w-4 text-[#5D1A00]" />UPI પેમેન્ટ</span>}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto]">
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="UPI ID" hint="કપલ આ UPI ID પર પેમેન્ટ કરશે.">
                <input className={`${inputCls} font-mono`} value={settings.upiId} onChange={set('upiId')} />
              </Field>
              <Field label="પેમેન્ટ મેળવનારનું નામ" hint="બેંક ખાતા મુજબ.">
                <input className={inputCls} value={settings.payeeName} onChange={set('payeeName')} />
              </Field>
            </div>
            <div className="space-y-2 rounded-xl border border-[#E7DED0] bg-[#FBF8F3] p-3">
              <p className="text-sm font-semibold text-stone-800">પોતાનો QR કોડ (PhonePe / GPay)</p>
              <input ref={fileRef} type="file" accept="image/*" onChange={onQrUpload} className="hidden" />
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" />QR ફોટો પસંદ કરો
              </Button>
              <label className="flex cursor-pointer items-start gap-2 text-sm text-stone-700">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-[#5D1A00]"
                  checked={Boolean(settings.useCustomQr)}
                  onChange={(e) => setSettings({ ...settings, useCustomQr: e.target.checked })}
                />
                <span>અપલોડ કરેલ QR વાપરો (બંધ હોય તો ₹{price} નો QR આપોઆપ બનશે)</span>
              </label>
            </div>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-xs font-semibold text-stone-500">લાઇવ QR</span>
            <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-[#E7DED0] bg-white p-2">
              {previewQrUrl ? <img src={previewQrUrl} alt="UPI QR" className="h-full w-full object-contain" /> : <QrCode className="h-10 w-10 text-stone-300" />}
            </div>
          </div>
        </div>
      </Card>

      {/* Save bar for phones, sits above the bottom tab bar */}
      <div className="fixed inset-x-0 z-30 border-t border-[#E7DED0] bg-white/95 px-3 py-2 backdrop-blur sm:hidden" style={{ bottom: 'calc(64px + env(safe-area-inset-bottom))' }}>
        <Button onClick={onSave} disabled={saving} className="w-full">
          {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? 'સેવ થઈ રહ્યું છે...' : 'સેટિંગ્સ સેવ કરો'}
        </Button>
      </div>
    </div>
  );
}
