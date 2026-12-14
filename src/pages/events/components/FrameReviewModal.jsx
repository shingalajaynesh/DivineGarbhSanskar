import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInView } from 'react-intersection-observer';
import {
  X, Download, RotateCw, RotateCcw, ZoomIn, ZoomOut, Search, RefreshCw,
  CheckCheck, Printer, ImageOff, Archive
} from 'lucide-react';
import { API_BASE } from '../../../utils/apiConfig';
import {
  PRINT_FRAME_URL,
  drawFramedPhoto,
  loadImageCached,
  normaliseFrame,
  renderFramedPhotoBlob,
  triggerDownload
} from '../printFrame';

const PREVIEW_W = 300;
const PREVIEW_H = 400;
const MOVE_STEP = 10;

const isPrinted = (item) => Boolean(item.frame?.exportedAt);
const isAdjusted = (item) => Boolean(item.frame?.adjusted);
const hasPhoto = (item) => Boolean(item.couplePhoto);

const fileNameFor = (item, ext) =>
  `${item.inquiryId}_${(item.surname || 'Couple').replace(/[^\w઀-૿-]+/g, '_')}.${ext}`;

/* ---------- One couple: live preview + adjust controls ---------- */
const FrameCard = React.memo(function FrameCard({
  item, photoUrl, selected, onToggle, onFrameChange, onDownload, downloading
}) {
  const { ref, inView } = useInView({ triggerOnce: true, rootMargin: '400px' });
  const canvasRef = useRef(null);
  const [images, setImages] = useState({ frame: null, photo: null, failed: false });
  const frame = normaliseFrame(item.frame);

  useEffect(() => {
    if (!inView) return undefined;
    let alive = true;
    Promise.all([
      loadImageCached(PRINT_FRAME_URL),
      photoUrl ? loadImageCached(photoUrl).catch(() => null) : Promise.resolve(null)
    ]).then(([frameImg, photoImg]) => {
      if (alive) setImages({ frame: frameImg, photo: photoImg, failed: Boolean(photoUrl) && !photoImg });
    });
    return () => { alive = false; };
  }, [inView, photoUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !images.frame) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = PREVIEW_W * dpr;
    canvas.height = PREVIEW_H * dpr;
    drawFramedPhoto(canvas.getContext('2d'), canvas.width, canvas.height, images.photo, images.frame, {
      ...frame, inquiryId: item.inquiryId
    });
  }, [images, frame.zoom, frame.offsetX, frame.offsetY, frame.rotate, item.inquiryId]);

  // Patches are functions of the latest frame, so quick repeated clicks never use stale values
  const change = (patch) => onFrameChange(item.inquiryId, patch);

  return (
    <div ref={ref} className={`rounded-2xl border bg-white p-3 space-y-2.5 transition-shadow ${selected ? 'border-amber-500 ring-2 ring-amber-300' : 'border-slate-200'}`}>
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
          <input type="checkbox" checked={selected} onChange={() => onToggle(item.inquiryId)} className="w-4 h-4 accent-amber-600" />
          <span className="font-mono text-[11px] font-bold bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded">{item.inquiryId}</span>
          <span className="text-xs font-semibold text-slate-900 truncate">{item.husbandName} &amp; {item.wifeName} {item.surname}</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-1">
        {isPrinted(item) ? (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">પ્રિન્ટ થયેલ ×{item.frame?.exportCount || 1}</span>
        ) : (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">પ્રિન્ટ બાકી</span>
        )}
        {isAdjusted(item) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">એડજસ્ટ કરેલ</span>}
        {(!hasPhoto(item) || images.failed) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">ફોટો નથી</span>}
      </div>

      <div className="relative mx-auto rounded-lg overflow-hidden bg-slate-100" style={{ width: '100%', maxWidth: PREVIEW_W, aspectRatio: '3 / 4' }}>
        {inView ? (
          <canvas ref={canvasRef} className="w-full h-full block" />
        ) : (
          <div className="w-full h-full" />
        )}
      </div>

      {/* Adjust controls */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <ZoomOut className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="range" min="0.5" max="3" step="0.05" value={frame.zoom}
            onChange={(e) => change({ zoom: Number(e.target.value) })}
            className="flex-1 accent-amber-600" aria-label={`Zoom ${item.inquiryId}`}
          />
          <ZoomIn className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="w-10 text-right font-mono text-[11px] text-slate-600">{frame.zoom.toFixed(2)}x</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {[
            { label: '←', title: 'Move left', patch: (f) => ({ offsetX: f.offsetX - MOVE_STEP }) },
            { label: '→', title: 'Move right', patch: (f) => ({ offsetX: f.offsetX + MOVE_STEP }) },
            { label: '↑', title: 'Move up', patch: (f) => ({ offsetY: f.offsetY - MOVE_STEP }) },
            { label: '↓', title: 'Move down', patch: (f) => ({ offsetY: f.offsetY + MOVE_STEP }) }
          ].map((b) => (
            <button
              key={b.title} type="button" title={b.title} onClick={() => change(b.patch)}
              className="h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-800 cursor-pointer active:scale-95"
            >
              {b.label}
            </button>
          ))}
          <button
            type="button" title="Rotate 90°" onClick={() => change((f) => ({ rotate: (f.rotate + 90) % 360 }))}
            className="h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer active:scale-95"
          >
            <RotateCw className="w-3.5 h-3.5 text-slate-700" />
          </button>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button" onClick={() => change({ zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 })}
            className="flex-1 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> રીસેટ
          </button>
          <button
            type="button" onClick={() => onDownload(item)} disabled={downloading || !hasPhoto(item)}
            className="flex-1 h-8 rounded-lg bg-[#5D1A00] hover:bg-[#4A1208] text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3 h-3" /> {downloading ? '...' : 'ડાઉનલોડ'}
          </button>
        </div>
      </div>
    </div>
  );
});

/* ---------- Modal ---------- */
export default function FrameReviewModal({ open, onClose, password, resolveUrl }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusScope, setStatusScope] = useState('approved');
  const [printFilter, setPrintFilter] = useState('unprinted');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [busyId, setBusyId] = useState('');
  const [zipState, setZipState] = useState(null); // { done, total }
  const [message, setMessage] = useState('');
  const saveTimers = useRef(new Map());

  const authHeaders = useMemo(() => ({ Authorization: password }), [password]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusScope !== 'all') params.append('status', statusScope);
      const res = await fetch(`${API_BASE}/admin/registrations?${params.toString()}`, { headers: authHeaders });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'લિસ્ટ લાવવામાં ભૂલ.');
      setItems((json.registrations || []).filter((r) => r.status !== 'rejected'));
      setSelected(new Set());
    } catch (err) {
      setError(err.message || 'સર્વર જોડાણ નિષ્ફળ.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, statusScope]);

  useEffect(() => { if (open) load(); }, [open, load]);

  // Flush pending saves when closing
  useEffect(() => () => saveTimers.current.forEach((t) => clearTimeout(t)), []);

  const counts = useMemo(() => ({
    all: items.length,
    unprinted: items.filter((i) => !isPrinted(i)).length,
    printed: items.filter(isPrinted).length,
    adjusted: items.filter(isAdjusted).length,
    nophoto: items.filter((i) => !hasPhoto(i)).length
  }), [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (printFilter === 'unprinted' && isPrinted(i)) return false;
      if (printFilter === 'printed' && !isPrinted(i)) return false;
      if (printFilter === 'adjusted' && !isAdjusted(i)) return false;
      if (printFilter === 'nophoto' && hasPhoto(i)) return false;
      if (!q) return true;
      return [i.inquiryId, i.husbandName, i.wifeName, i.surname, i.phoneNumber]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [items, printFilter, query]);

  const latestFrames = useRef(new Map());

  const handleFrameChange = useCallback((inquiryId, patch) => {
    setItems((prev) => prev.map((i) => {
      if (i.inquiryId !== inquiryId) return i;
      const current = normaliseFrame(i.frame);
      const merged = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
      merged.adjusted = merged.zoom !== 1 || merged.offsetX !== 0 || merged.offsetY !== 0 || merged.rotate !== 0;
      latestFrames.current.set(inquiryId, merged);
      return { ...i, frame: { ...i.frame, ...merged } };
    }));
    const timers = saveTimers.current;
    clearTimeout(timers.get(inquiryId));
    timers.set(inquiryId, setTimeout(async () => {
      timers.delete(inquiryId);
      const next = latestFrames.current.get(inquiryId);
      if (!next) return;
      try {
        const res = await fetch(`${API_BASE}/admin/registrations/${encodeURIComponent(inquiryId)}/frame`, {
          method: 'PUT',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ zoom: next.zoom, offsetX: next.offsetX, offsetY: next.offsetY, rotate: next.rotate })
        });
        if (!res.ok) throw new Error();
      } catch {
        setMessage(`${inquiryId}: ફ્રેમ સેટિંગ સેવ ન થઈ. ફરી પ્રયાસ કરો.`);
      }
    }, 600));
  }, [authHeaders]);

  const toggle = useCallback((id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const markExported = async (ids, exported = true) => {
    if (ids.length === 0) return;
    const res = await fetch(`${API_BASE}/admin/frames/mark-exported`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, exported })
    });
    if (!res.ok) throw new Error('mark failed');
    const now = new Date().toISOString();
    setItems((prev) => prev.map((i) => {
      if (!ids.includes(i.inquiryId)) return i;
      const frame = { ...i.frame };
      if (exported) { frame.exportedAt = now; frame.exportCount = (frame.exportCount || 0) + 1; } else { frame.exportedAt = null; }
      return { ...i, frame };
    }));
  };

  const confirmReprint = (list) => {
    const already = list.filter(isPrinted);
    if (already.length === 0) return true;
    return window.confirm(`${already.length} ફોટો પહેલેથી પ્રિન્ટ થયેલ છે (${already.slice(0, 5).map((i) => i.inquiryId).join(', ')}${already.length > 5 ? '...' : ''}). ફરીથી પ્રિન્ટ કરવા છે?`);
  };

  const handleSingleDownload = useCallback(async (item) => {
    if (!confirmReprint([item])) return;
    setBusyId(item.inquiryId);
    try {
      const { blob } = await renderFramedPhotoBlob(resolveUrl(item.couplePhoto), { ...normaliseFrame(item.frame), inquiryId: item.inquiryId });
      triggerDownload(blob, fileNameFor(item, 'jpg'));
      await markExported([item.inquiryId]);
      setMessage(`${item.inquiryId} ડાઉનલોડ થયું અને પ્રિન્ટ થયેલ તરીકે માર્ક થયું.`);
    } catch {
      setMessage(`${item.inquiryId}: ફ્રેમ બનાવવામાં ભૂલ.`);
    } finally {
      setBusyId('');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolveUrl, authHeaders]);

  const handleZip = async () => {
    const base = selected.size > 0 ? visible.filter((i) => selected.has(i.inquiryId)) : visible;
    const list = base.filter(hasPhoto);
    if (list.length === 0) { setMessage('ZIP માટે ફોટો વાળી કોઈ એન્ટ્રી નથી.'); return; }
    if (!confirmReprint(list)) return;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const ok = [];
    const failed = [];
    setZipState({ done: 0, total: list.length });
    for (let n = 0; n < list.length; n += 1) {
      const item = list[n];
      try {
        const { blob, hadPhoto } = await renderFramedPhotoBlob(resolveUrl(item.couplePhoto), { ...normaliseFrame(item.frame), inquiryId: item.inquiryId });
        if (!hadPhoto) throw new Error('no photo');
        zip.file(fileNameFor(item, 'jpg'), blob);
        ok.push(item.inquiryId);
      } catch {
        failed.push(item.inquiryId);
      }
      setZipState({ done: n + 1, total: list.length });
    }
    try {
      if (ok.length > 0) {
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
        triggerDownload(zipBlob, `DivyGarbhyatra_Frames_${ok.length}_${stamp}.zip`);
        await markExported(ok);
      }
      const skipped = base.length - list.length;
      setMessage(`${ok.length} ફ્રેમ ZIP માં ડાઉનલોડ થઈ અને પ્રિન્ટ થયેલ માર્ક થઈ.${failed.length ? ` નિષ્ફળ: ${failed.join(', ')}.` : ''}${skipped ? ` ${skipped} એન્ટ્રીમાં ફોટો નથી.` : ''}`);
      setSelected(new Set());
    } catch {
      setMessage('ZIP બનાવવામાં અથવા સ્ટેટસ સેવ કરવામાં ભૂલ.');
    } finally {
      setZipState(null);
    }
  };

  const handleMarkUnprinted = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (!window.confirm(`${ids.length} એન્ટ્રી ફરી "પ્રિન્ટ બાકી" માં મૂકવી છે?`)) return;
    try {
      await markExported(ids, false);
      setMessage(`${ids.length} એન્ટ્રી પ્રિન્ટ બાકીમાં મૂકી.`);
      setSelected(new Set());
    } catch {
      setMessage('સ્ટેટસ બદલવામાં ભૂલ.');
    }
  };

  if (!open) return null;

  const allVisibleSelected = visible.length > 0 && visible.every((i) => selected.has(i.inquiryId));
  const zipCount = selected.size > 0 ? visible.filter((i) => selected.has(i.inquiryId) && hasPhoto(i)).length : visible.filter(hasPhoto).length;

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/60 flex items-stretch sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-slate-50 w-full sm:max-w-7xl sm:rounded-2xl shadow-2xl flex flex-col max-h-screen sm:max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <Printer className="w-4 h-4 text-amber-700" /> ફોટો ફ્રેમ રિવ્યુ અને પ્રિન્ટ
            </h3>
            <p className="text-[11px] text-slate-500">ફોટો ઝૂમ / ખસેડો, પ્રિવ્યુ જુઓ, પછી એક-એક અથવા ZIP માં ડાઉનલોડ કરો. ફેરફાર આપમેળે સેવ થાય છે.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 py-3 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusScope} onChange={(e) => setStatusScope(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
            >
              <option value="approved">ફક્ત એપ્રુવ્ડ</option>
              <option value="all">એપ્રુવ્ડ + બાકી</option>
            </select>
            {[
              ['unprinted', `પ્રિન્ટ બાકી (${counts.unprinted})`],
              ['printed', `પ્રિન્ટ થયેલ (${counts.printed})`],
              ['adjusted', `એડજસ્ટ કરેલ (${counts.adjusted})`],
              ['nophoto', `ફોટો નથી (${counts.nophoto})`],
              ['all', `બધા (${counts.all})`]
            ].map(([key, label]) => (
              <button
                key={key} type="button" onClick={() => setPrintFilter(key)}
                className={`h-9 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${printFilter === key ? 'bg-[#5D1A00] text-white border-[#5D1A00]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
              >
                {label}
              </button>
            ))}
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={query} onChange={(e) => setQuery(e.target.value)} placeholder="નામ, ફોન, CPL ID..."
                className="w-full h-9 rounded-lg border border-slate-300 bg-white pl-8 pr-2 text-xs"
              />
            </div>
            <button type="button" onClick={load} className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> રિફ્રેશ
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelected(allVisibleSelected ? new Set() : new Set(visible.map((i) => i.inquiryId)))}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" /> {allVisibleSelected ? 'પસંદગી હટાવો' : 'બધા પસંદ કરો'}
            </button>
            <span className="text-xs text-slate-600">{selected.size} પસંદ</span>
            <div className="flex-1" />
            {selected.size > 0 && (
              <button type="button" onClick={handleMarkUnprinted} className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer">
                પ્રિન્ટ બાકી કરો
              </button>
            )}
            <button
              type="button" onClick={handleZip} disabled={Boolean(zipState) || zipCount === 0}
              className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-600 text-[#3A0D05] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              {zipState ? `ZIP બને છે ${zipState.done}/${zipState.total}` : `ZIP ડાઉનલોડ (${zipCount})`}
            </button>
          </div>
          {message && (
            <div className="text-xs font-medium text-slate-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start justify-between gap-2">
              <span>{message}</span>
              <button type="button" onClick={() => setMessage('')} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {error && <p className="text-sm font-semibold text-red-700 mb-3">{error}</p>}
          {loading && items.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-16">લોડ થઈ રહ્યું છે...</p>
          ) : visible.length === 0 ? (
            <div className="text-center py-16 text-slate-500 text-sm flex flex-col items-center gap-2">
              <ImageOff className="w-8 h-8 text-slate-300" />
              <span>આ ફિલ્ટરમાં કોઈ એન્ટ્રી નથી.</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[520px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {visible.map((item) => (
                <FrameCard
                  key={item.inquiryId}
                  item={item}
                  photoUrl={item.couplePhoto ? resolveUrl(item.couplePhoto) : ''}
                  selected={selected.has(item.inquiryId)}
                  onToggle={toggle}
                  onFrameChange={handleFrameChange}
                  onDownload={handleSingleDownload}
                  downloading={busyId === item.inquiryId}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
