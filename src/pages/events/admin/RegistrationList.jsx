import React, { useState } from 'react';
import { Search, X, Phone, MessageCircle, Pencil, Check, ChevronRight, Users, AlertCircle, RefreshCw, Ticket } from 'lucide-react';
import { generateDigitalPassCanvas, downloadCanvasImage } from '../canvasPassGenerator';
import { CoupleAvatar, StatusBadge, Tag, Button } from './ui';
import { formatTimeAgo, whatsappLink } from './format';

const METHOD_SHORT = { UPI: 'UPI', CASH: 'કેશ', DIRECT_TRANSFER: 'બેંક', VIP: 'VIP', COMPLIMENTARY: 'ફ્રી' };

const stop = (fn) => (e) => { e.stopPropagation(); fn?.(e); };

function Flags({ item }) {
  return (
    <>
      {item.status === 'pending' && !item.hasReceipt && <Tag tone="red">No SS</Tag>}
      {item.isDuplicateUtr && <Tag tone="red">Dup UTR</Tag>}
      {item.isFlaggedFake && <Tag tone="red">Fake</Tag>}
      {item.isManualEntry && <Tag tone="indigo">Manual</Tag>}
      {item.status !== 'rejected' && !item.hasPhoto && !item.couplePhoto && <Tag tone="amber">No Photo</Tag>}
    </>
  );
}

const iconBtn = 'flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition';

// One-tap pass download (PNG) for approved couples
function PassButton({ item, resolveUrl }) {
  const [busy, setBusy] = useState(false);
  if (item.status !== 'approved') return null;
  const run = async (e) => {
    e.stopPropagation();
    setBusy(true);
    try {
      const data = { ...item, couplePhoto: item.couplePhoto ? resolveUrl(item.couplePhoto) : '' };
      await downloadCanvasImage(generateDigitalPassCanvas, data, `Pass_${item.inquiryId}_${item.surname || ''}.png`);
    } catch (err) {
      console.error(err);
      alert('પાસ બનાવવામાં ભૂલ આવી.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={run} disabled={busy} className={`${iconBtn} border-[#E9D9B5] bg-[#FBF3E1] text-[#5D1A00] hover:bg-[#F6E8C8] disabled:opacity-50`} title="પાસ ડાઉનલોડ">
      {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
    </button>
  );
}

function RowActions({ item, onOpen, onApprove, actionLoading, compact, resolveUrl }) {
  return (
    <>
      <PassButton item={item} resolveUrl={resolveUrl} />
      <button type="button" onClick={stop(() => onOpen(item, true))} className={`${iconBtn} border-[#E7DED0] bg-white text-stone-600 hover:bg-stone-50`} title="એડિટ કરો">
        <Pencil className="h-4 w-4" />
      </button>
      {item.status !== 'approved' ? (
        <Button variant="success" size="md" className={compact ? 'px-3' : 'flex-1'} disabled={actionLoading} onClick={stop(() => onApprove(item.inquiryId))}>
          <Check className="h-4 w-4" />એપ્રુવ
        </Button>
      ) : (
        <Button variant="outline" size="md" className={compact ? 'px-3' : 'flex-1'} onClick={stop(() => onOpen(item))}>
          વિગતો<ChevronRight className="h-4 w-4" />
        </Button>
      )}
    </>
  );
}

function RegistrationRow({ item, layout, selected, resolveUrl, onOpen, onApprove, onPhoto, actionLoading }) {
  const photo = item.couplePhoto ? resolveUrl(item.couplePhoto) : '';
  const name = `${item.husbandName} & ${item.wifeName} ${item.surname}`;
  const ring = selected ? 'border-[#5D1A00] ring-2 ring-[#5D1A00]/20' : 'border-[#E7DED0] hover:border-[#CDBFA8]';

  if (layout === 'table') {
    return (
      <article
        onClick={() => onOpen(item)}
        className={`grid cursor-pointer grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_6.5rem_15.5rem] items-center gap-3 rounded-xl border bg-white px-3 py-2.5 transition ${ring}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <CoupleAvatar item={item} src={photo} size={44} onClick={photo ? stop(() => onPhoto(item)) : undefined} />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-semibold text-stone-900 [overflow-wrap:anywhere]" title={name}>{name}</p>
            <a href={`tel:+91${item.phoneNumber}`} onClick={(e) => e.stopPropagation()} className="font-mono text-xs text-stone-500 hover:text-stone-900">+91 {item.phoneNumber}</a>
          </div>
        </div>
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-stone-800">{item.inquiryId}</p>
          <p className="truncate text-xs text-stone-500">{formatTimeAgo(item.createdAt)}</p>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tabular-nums text-stone-900">₹{(item.amount || 0).toLocaleString('en-IN')} <span className="text-xs font-normal text-stone-500">{METHOD_SHORT[item.paymentMethod] || item.paymentMethod || 'UPI'}</span></p>
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {item.utr && <span className={`truncate font-mono text-xs ${item.isDuplicateUtr ? 'text-red-700' : 'text-stone-500'}`}>{item.utr}</span>}
            <Flags item={item} />
          </div>
        </div>
        <div><StatusBadge status={item.status} /></div>
        <div className="flex items-center justify-end gap-2">
          <a href={whatsappLink(item)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={`${iconBtn} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`} title="WhatsApp">
            <MessageCircle className="h-4 w-4" />
          </a>
          <RowActions item={item} onOpen={onOpen} onApprove={onApprove} actionLoading={actionLoading} resolveUrl={resolveUrl} compact />
        </div>
      </article>
    );
  }

  // Card layout: phones, tablets and the narrow list beside the detail panel
  return (
    <article onClick={() => onOpen(item)} className={`flex cursor-pointer flex-col rounded-2xl border bg-white p-3 transition ${ring}`}>
      <div className="flex items-start gap-3">
        <CoupleAvatar item={item} src={photo} size={52} onClick={photo ? stop(() => onPhoto(item)) : undefined} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold leading-snug text-stone-900 [overflow-wrap:anywhere]">{name}</p>
          <p className="mt-0.5 text-xs text-stone-500">
            <span className="font-mono font-semibold text-stone-700">{item.inquiryId}</span> · {formatTimeAgo(item.createdAt)}
          </p>
        </div>
        <StatusBadge status={item.status} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-semibold tabular-nums text-stone-900">₹{(item.amount || 0).toLocaleString('en-IN')}</span>
        <span className="text-xs text-stone-500">{METHOD_SHORT[item.paymentMethod] || item.paymentMethod || 'UPI'}</span>
        {item.utr && <span className={`max-w-full truncate font-mono text-xs ${item.isDuplicateUtr ? 'text-red-700' : 'text-stone-500'}`}>UTR {item.utr}</span>}
        <Flags item={item} />
      </div>
      <div className="mt-auto flex items-center gap-2 pt-3">
        <a href={`tel:+91${item.phoneNumber}`} onClick={(e) => e.stopPropagation()} className={`${iconBtn} border-[#E7DED0] bg-white text-stone-600 hover:bg-stone-50`} title={`+91 ${item.phoneNumber}`}>
          <Phone className="h-4 w-4" />
        </a>
        <a href={whatsappLink(item)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={`${iconBtn} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`} title="WhatsApp">
          <MessageCircle className="h-4 w-4" />
        </a>
        <RowActions item={item} onOpen={onOpen} onApprove={onApprove} actionLoading={actionLoading} resolveUrl={resolveUrl} />
      </div>
    </article>
  );
}

export function ListToolbar({ filters, activeFilter, onFilter, searchQuery, onSearch, sortBy, onSort }) {
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="નામ, મોબાઇલ, CPL ID, UTR શોધો"
            className="w-full rounded-xl border border-[#DCD1BF] bg-white py-2.5 pl-9 pr-10 text-sm text-stone-900 placeholder-stone-400 focus:border-[#5D1A00] focus:outline-none focus:ring-2 focus:ring-[#5D1A00]/15"
          />
          {searchQuery && (
            <button type="button" onClick={() => onSearch('')} className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:text-stone-800" title="સાફ કરો">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={sortBy}
          onChange={(e) => onSort(e.target.value)}
          className="w-[7.5rem] shrink-0 cursor-pointer rounded-xl border border-[#DCD1BF] bg-white px-2 text-sm text-stone-800 focus:outline-none"
          title="ક્રમ"
        >
          <option value="newest">નવી પહેલાં</option>
          <option value="oldest">જૂની પહેલાં</option>
          <option value="amount">રકમ મુજબ</option>
        </select>
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {filters.map((f) => {
          const active = activeFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => onFilter(f.key)}
              className={`flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition ${
                active ? 'border-[#5D1A00] bg-[#5D1A00] text-white' : 'border-[#DCD1BF] bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {f.label}
              <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-white/20' : 'bg-stone-100 text-stone-600'}`}>{f.count ?? 0}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function RegistrationList({
  items, layout, columns = 1, loading, error, selectedId, resolveUrl, actionLoading,
  onOpen, onApprove, onPhoto, onRetry, onAdd
}) {
  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <span className="flex items-center gap-2"><AlertCircle className="h-5 w-5" />{error}</span>
        <Button variant="danger" size="sm" onClick={onRetry}><RefreshCw className="h-4 w-4" />ફરી પ્રયાસ</Button>
      </div>
    );
  }
  if (loading && items.length === 0) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-[#EFE7DA]" />)}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#DCD1BF] bg-white p-8 text-center">
        <Users className="mx-auto h-10 w-10 text-stone-300" />
        <p className="mt-2 text-sm font-semibold text-stone-800">કોઈ રજીસ્ટ્રેશન મળ્યું નથી</p>
        <p className="mt-1 text-xs text-stone-500">ફિલ્ટર અથવા શોધ બદલીને જુઓ.</p>
        <Button size="sm" className="mt-4" onClick={onAdd}>+ નવી એન્ટ્રી</Button>
      </div>
    );
  }
  return (
    <div className={`grid gap-2 transition-opacity ${layout !== 'table' && columns === 2 ? 'grid-cols-2' : 'grid-cols-1'} ${loading ? 'opacity-60' : ''}`}>
      {layout === 'table' && (
        <div className="grid grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_6.5rem_15.5rem] gap-3 px-3 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
          <span>કપલ</span><span>ID / સમય</span><span>પેમેન્ટ</span><span>સ્ટેટસ</span><span />
        </div>
      )}
      {items.map((item) => (
        <RegistrationRow
          key={item.inquiryId}
          item={item}
          layout={layout}
          selected={selectedId === item.inquiryId}
          resolveUrl={resolveUrl}
          onOpen={onOpen}
          onApprove={onApprove}
          onPhoto={onPhoto}
          actionLoading={actionLoading}
        />
      ))}
    </div>
  );
}
