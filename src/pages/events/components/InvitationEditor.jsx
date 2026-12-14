import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ZoomIn, ZoomOut, RotateCcw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Download, Save, Lock, Hand, Smartphone, ImageIcon
} from 'lucide-react';
import {
  generateInvitationCanvas,
  downloadCanvasImage,
  getInvitationPhotoBox,
  loadCachedImage
} from '../canvasPassGenerator';

export const DEFAULT_INVITE = { zoom: 1, offsetX: 0, offsetY: 0, adjusted: false, locked: false };

export const normaliseInvite = (invite) => ({
  zoom: Math.min(3, Math.max(1, Number(invite?.zoom) || 1)),
  offsetX: Math.min(1, Math.max(-1, Number(invite?.offsetX) || 0)),
  offsetY: Math.min(1, Math.max(-1, Number(invite?.offsetY) || 0)),
  adjusted: Boolean(invite?.adjusted),
  locked: Boolean(invite?.locked)
});

// How far the photo can move before an empty gap shows, as a fraction of the window
const limitsFor = (img, box, zoom) => {
  if (!img) return { x: 1, y: 1 };
  const scale = Math.max(box.w / img.width, box.h / img.height) * zoom;
  return {
    x: Math.max(0, (img.width * scale - box.w) / 2 / box.w),
    y: Math.max(0, (img.height * scale - box.h) / 2 / box.h)
  };
};

/**
 * Live invitation card with drag / pinch / slider controls for the couple photo.
 * Used by the couple's own invitation page and by the admin panel.
 *
 * mode 'couple': one Save button, disabled when the admin locked the photo.
 * mode 'admin': "Save as final" (locks it for the couple) and "Save, couple can still change".
 */
export default function InvitationEditor({ data, mode = 'couple', onSave, saving = false, message = '', compact = false }) {
  const canvasRef = useRef(null);
  const [variant, setVariant] = useState('story');
  const [values, setValues] = useState(() => normaliseInvite(data?.invite));
  const [dirty, setDirty] = useState(false);
  const [img, setImg] = useState(null);
  const [busy, setBusy] = useState('');
  const pointers = useRef(new Map());
  const pinchStart = useRef(null);
  const renderState = useRef({ running: false, queued: false });
  const latest = useRef({ values, variant, data });

  const locked = mode === 'couple' && Boolean(data?.invite?.locked);
  const canEdit = Boolean(data?.couplePhoto) && !locked;
  const box = getInvitationPhotoBox(variant);

  useEffect(() => {
    setValues(normaliseInvite(data?.invite));
    setDirty(false);
  }, [data?.inquiryId, data?.invite?.zoom, data?.invite?.offsetX, data?.invite?.offsetY, data?.invite?.locked]);

  useEffect(() => {
    let alive = true;
    setImg(null);
    if (data?.couplePhoto) loadCachedImage(data.couplePhoto).then((i) => alive && setImg(i)).catch(() => {});
    return () => { alive = false; };
  }, [data?.couplePhoto]);

  latest.current = { values, variant, data };

  // Re-draw at most one frame at a time; the newest values always win
  const draw = useCallback(async () => {
    const state = renderState.current;
    if (state.running) { state.queued = true; return; }
    state.running = true;
    try {
      do {
        state.queued = false;
        const { values: v, variant: vt, data: d } = latest.current;
        if (canvasRef.current && d) {
          await generateInvitationCanvas(canvasRef.current, { ...d, invite: v }, vt);
        }
      } while (state.queued);
    } catch (err) {
      console.warn('Invitation preview failed', err);
    } finally {
      state.running = false;
    }
  }, []);

  useEffect(() => { draw(); }, [values, variant, data, draw]);

  const update = (patch) => {
    if (!canEdit) return;
    setValues((prev0) => {
      // First change: switch from the default "face focus" to centre-based offsets without a jump
      const prev = prev0.adjusted ? prev0 : { ...prev0, adjusted: true, offsetY: prev0.offsetY + 0.3 * limitsFor(img, box, prev0.zoom).y };
      const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
      next.zoom = Math.min(3, Math.max(1, Number(next.zoom.toFixed(3))));
      const lim = limitsFor(img, box, next.zoom);
      next.offsetX = Math.min(lim.x, Math.max(-lim.x, next.offsetX));
      next.offsetY = Math.min(lim.y, Math.max(-lim.y, next.offsetY));
      return next;
    });
    setDirty(true);
  };

  // ----- Drag and pinch on the card -----
  const toCanvasScale = () => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect && rect.width ? box.width / rect.width : 1;
  };

  const onPointerDown = (e) => {
    if (!canEdit) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: values.zoom };
    }
  };

  const onPointerMove = (e) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !canEdit) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size >= 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchStart.current.dist > 0) update({ zoom: pinchStart.current.zoom * (dist / pinchStart.current.dist) });
      return;
    }
    const s = toCanvasScale();
    const dx = ((next.x - prev.x) * s) / box.w;
    const dy = ((next.y - prev.y) * s) / box.h;
    update((v) => ({ offsetX: v.offsetX + dx, offsetY: v.offsetY + dy }));
  };

  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
  };

  const onWheel = (e) => {
    if (!canEdit) return;
    e.preventDefault();
    update((v) => ({ zoom: v.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06) }));
  };

  // React's onWheel is passive, so attach a real listener to block page scroll while zooming
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const handler = (e) => onWheel(e);
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  });

  const nudge = (dx, dy) => update((v) => ({ offsetX: v.offsetX + dx, offsetY: v.offsetY + dy }));

  const download = async (kind) => {
    setBusy(kind);
    try {
      const names = { story: 'Invitation_Story', frame: 'Invitation_Post' };
      await downloadCanvasImage(
        (canvas, d) => generateInvitationCanvas(canvas, d, kind),
        { ...data, invite: values },
        `${names[kind]}_${data.inquiryId}.png`
      );
    } catch (err) {
      console.error(err);
    } finally {
      setBusy('');
    }
  };

  const save = (lock) => {
    // The server always stores centre-based offsets; convert the untouched "face focus" default
    const offsetY = values.adjusted ? values.offsetY : values.offsetY + 0.3 * limitsFor(img, box, values.zoom).y;
    onSave?.({ zoom: values.zoom, offsetX: values.offsetX, offsetY, locked: lock });
  };

  const tool = 'flex h-11 min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[#E7DED0] bg-white text-stone-700 transition hover:bg-stone-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className={`grid gap-4 ${compact ? '' : 'lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start'}`}>
      {/* Card preview */}
      <div className="space-y-2">
        <div className="mx-auto flex w-full max-w-[220px] rounded-xl border border-[#E7DED0] bg-white p-1 text-sm font-semibold">
          {[
            { key: 'story', label: 'સ્ટોરી', icon: Smartphone },
            { key: 'frame', label: 'પોસ્ટ', icon: ImageIcon }
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setVariant(key)}
              className={`flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg ${variant === key ? 'bg-[#5D1A00] text-white' : 'text-stone-600'}`}
            >
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
        <div className={`relative mx-auto overflow-hidden rounded-2xl border border-[#E7DED0] bg-[#F3EADB] shadow-sm ${variant === 'story' ? 'max-w-[340px]' : 'max-w-[420px]'}`}>
          <canvas
            ref={canvasRef}
            width={box.width}
            height={box.height}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={`block h-auto w-full select-none ${canEdit ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
            aria-label="Invitation card preview"
          />
        </div>
        {canEdit && (
          <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-stone-500">
            <Hand className="h-4 w-4 text-[#5D1A00]" />કાર્ડ પર ફોટો આંગળીથી ખેંચો · બે આંગળીથી ઝૂમ કરો
          </p>
        )}
      </div>

      {/* Controls */}
      <div className="space-y-3">
        {!data?.couplePhoto && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            કપલ ફોટો હજુ નથી. ફોટો આવ્યા પછી અહીં સેટ કરી શકાશે.
          </p>
        )}
        {locked && (
          <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />ટીમે તમારો ફોટો પરફેક્ટ સેટ કરી દીધો છે. તમે સીધું ડાઉનલોડ કરી શકો છો.
          </p>
        )}
        {mode === 'admin' && data?.invite?.adjusted && (
          <p className="text-xs text-stone-500">
            છેલ્લે સેટ કર્યું: {data.invite.updatedBy === 'couple' ? 'કપલે' : 'એડમિને'}{data.invite.locked ? ' · ફાઇનલ (કપલ બદલી શકશે નહીં)' : ''}
          </p>
        )}

        {canEdit && (
          <div className="space-y-3 rounded-2xl border border-[#E7DED0] bg-white p-3">
            <div className="flex items-center gap-2">
              <button type="button" className={tool} onClick={() => update((v) => ({ zoom: v.zoom - 0.1 }))} disabled={values.zoom <= 1} title="નાનું"><ZoomOut className="h-5 w-5" /></button>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={values.zoom}
                onChange={(e) => update({ zoom: Number(e.target.value) })}
                className="h-11 min-w-0 flex-1 cursor-pointer accent-[#5D1A00]"
                aria-label="Zoom"
              />
              <button type="button" className={tool} onClick={() => update((v) => ({ zoom: v.zoom + 0.1 }))} disabled={values.zoom >= 3} title="મોટું"><ZoomIn className="h-5 w-5" /></button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button type="button" className={tool} onClick={() => nudge(-0.02, 0)} title="ડાબે"><ArrowLeft className="h-5 w-5" /></button>
                <button type="button" className={tool} onClick={() => nudge(0, -0.02)} title="ઉપર"><ArrowUp className="h-5 w-5" /></button>
                <button type="button" className={tool} onClick={() => nudge(0, 0.02)} title="નીચે"><ArrowDown className="h-5 w-5" /></button>
                <button type="button" className={tool} onClick={() => nudge(0.02, 0)} title="જમણે"><ArrowRight className="h-5 w-5" /></button>
              </div>
              <button type="button" className={`${tool} gap-1.5 px-3 text-sm font-semibold`} onClick={() => { setValues({ ...DEFAULT_INVITE }); setDirty(true); }} title="રીસેટ">
                <RotateCcw className="h-4 w-4" />રીસેટ
              </button>
            </div>

            {mode === 'admin' ? (
              <div className="grid gap-2 min-[420px]:grid-cols-2">
                <button type="button" disabled={saving} onClick={() => save(true)} className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#5D1A00] px-3 text-sm font-bold text-white hover:bg-[#3F1100] disabled:opacity-50">
                  <Lock className="h-4 w-4" />{saving ? 'સેવ...' : 'ફાઇનલ સેવ કરો'}
                </button>
                <button type="button" disabled={saving} onClick={() => save(false)} className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#DCD1BF] bg-white px-3 text-sm font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50">
                  <Save className="h-4 w-4" />સેવ (કપલ બદલી શકે)
                </button>
              </div>
            ) : (
              <button type="button" disabled={saving || !dirty} onClick={() => save(false)} className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#5D1A00] text-sm font-bold text-white hover:bg-[#3F1100] disabled:opacity-50">
                <Save className="h-4 w-4" />{saving ? 'સેવ થઈ રહ્યું છે...' : dirty ? 'ફોટોની જગ્યા સેવ કરો' : 'સેવ થયેલ છે'}
              </button>
            )}
          </div>
        )}

        {message && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{message}</p>}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => download('story')} disabled={Boolean(busy)} className="flex min-h-[52px] cursor-pointer flex-col items-center justify-center rounded-xl bg-[#C99A2E] px-2 text-sm font-bold text-[#2A1200] hover:bg-[#B8892A] disabled:opacity-50">
            <span className="flex items-center gap-1.5"><Download className="h-4 w-4" />{busy === 'story' ? 'બને છે...' : 'સ્ટોરી ડાઉનલોડ'}</span>
            <span className="text-[10px] font-semibold opacity-75">WhatsApp / Instagram સ્ટેટસ</span>
          </button>
          <button type="button" onClick={() => download('frame')} disabled={Boolean(busy)} className="flex min-h-[52px] cursor-pointer flex-col items-center justify-center rounded-xl border border-[#C99A2E] bg-white px-2 text-sm font-bold text-[#5D1A00] hover:bg-[#FBF6EC] disabled:opacity-50">
            <span className="flex items-center gap-1.5"><Download className="h-4 w-4" />{busy === 'frame' ? 'બને છે...' : 'પોસ્ટ ડાઉનલોડ'}</span>
            <span className="text-[10px] font-semibold opacity-75">Instagram પોસ્ટ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
