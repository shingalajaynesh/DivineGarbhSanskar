import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Phone, MessageCircle, Copy, Check, X, ExternalLink, ShieldAlert, Trash2,
  AlertTriangle, RotateCw, ZoomIn, ZoomOut, Maximize2, Download, RotateCcw, Clock, FileText,
  Link2, Share2, Lock, Crop
} from 'lucide-react';
import RegistrationEditPanel, { CoupleDownloads } from '../components/RegistrationEditPanel';
import { Button, Card, CoupleAvatar, Sheet, StatusBadge, Tag, inputCls } from './ui';
import InvitationEditor from '../components/InvitationEditor';
import { API_BASE } from '../../../utils/apiConfig';
import { formatISTDateTime, formatTimeAgo, whatsappLink, passUrl, invitationUrl } from './format';

const METHOD_LABEL = {
  UPI: 'UPI', CASH: 'કેશ', DIRECT_TRANSFER: 'બેંક ટ્રાન્સફર', VIP: 'VIP ગેસ્ટ', COMPLIMENTARY: 'ફ્રી'
};

function ReceiptViewer({ url, title, onFullscreen }) {
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  useEffect(() => { setZoom(1); setRotate(0); }, [url]);

  if (!url) {
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-red-200 bg-red-50/50 text-center text-sm text-red-700">
        <FileText className="h-6 w-6" />
        <span>પેમેન્ટ સ્ક્રીનશોટ અપલોડ થયેલ નથી</span>
        <span className="text-xs text-red-500">નીચે "એડિટ" થી અપલોડ કરી શકો છો</span>
      </div>
    );
  }

  const tool = 'flex h-9 min-w-[36px] cursor-pointer items-center justify-center gap-1 rounded-lg bg-stone-100 px-2 text-xs font-semibold text-stone-700 hover:bg-stone-200';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={tool} onClick={() => setRotate((r) => (r + 90) % 360)} title="ફેરવો">
          <RotateCw className="h-4 w-4" />{rotate ? `${rotate}°` : ''}
        </button>
        <button type="button" className={tool} onClick={() => setZoom((z) => Math.min(z + 0.25, 3))} title="મોટું"><ZoomIn className="h-4 w-4" /></button>
        <button type="button" className={tool} onClick={() => setZoom((z) => Math.max(z - 0.25, 0.75))} title="નાનું"><ZoomOut className="h-4 w-4" /></button>
        {(zoom !== 1 || rotate !== 0) && (
          <button type="button" className={tool} onClick={() => { setZoom(1); setRotate(0); }} title="રીસેટ"><RotateCcw className="h-4 w-4" /></button>
        )}
        <span className="flex-1" />
        <button type="button" className={tool} onClick={() => onFullscreen({ url, title })} title="ફુલ સ્ક્રીન"><Maximize2 className="h-4 w-4" /><span className="hidden min-[380px]:inline">ફુલ સ્ક્રીન</span></button>
        <a href={url} target="_blank" rel="noopener noreferrer" className={tool} title="ડાઉનલોડ"><Download className="h-4 w-4" /></a>
      </div>
      <div className="h-[340px] overflow-auto rounded-xl border border-[#E7DED0] bg-stone-100 p-2 sm:h-[420px]">
        <button type="button" onClick={() => onFullscreen({ url, title })} className="mx-auto block w-full max-w-[460px] cursor-zoom-in">
          <img
            src={url}
            alt="Payment receipt"
            className="block h-auto w-full rounded-lg bg-white shadow transition-transform duration-150"
            style={{ transform: `scale(${zoom}) rotate(${rotate}deg)`, transformOrigin: 'top center' }}
          />
        </button>
      </div>
    </div>
  );
}

/**
 * Everything about one couple: contact, payment proof, edit, downloads, notes and the
 * approve / reject actions. Used both as a side panel (big screens) and a full sheet (phones).
 */
export default function RegistrationDetail({
  item, password, resolveUrl, actionLoading,
  startEditing = false,
  onClose, onApprove, onReject, onFlagFake, onDelete, onSaveNote, onEdited, onCopy, onPhoto, onFullscreen
}) {
  const [editing, setEditing] = useState(startEditing);
  const [note, setNote] = useState(item?.adminNotes || '');
  const [savingNote, setSavingNote] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSaving, setInviteSaving] = useState(false);

  useEffect(() => {
    setEditing(startEditing);
    setRejectOpen(false);
    setRejectReason('');
  }, [item?.inquiryId, startEditing]);

  useEffect(() => { setNote(item?.adminNotes || ''); }, [item?.inquiryId, item?.adminNotes]);

  if (!item) return null;

  const name = `${item.husbandName} & ${item.wifeName} ${item.surname}`;
  const receipt = item.receiptUrl || item.paymentScreenshot ? resolveUrl(item.receiptUrl || item.paymentScreenshot) : '';
  const photo = item.couplePhoto ? resolveUrl(item.couplePhoto) : '';
  const noteChanged = note !== (item.adminNotes || '');

  const saveInvite = async (values) => {
    setInviteSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${encodeURIComponent(item.inquiryId)}/invite`, {
        method: 'PUT',
        headers: { Authorization: password, 'Content-Type': 'application/json' },
        body: JSON.stringify(values)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) { alert(json.error || 'સેવ કરવામાં ભૂલ આવી.'); return; }
      setInviteOpen(false);
      await onEdited?.({ message: json.message });
    } catch {
      alert('સર્વર સાથે જોડાણ ન થયું.');
    } finally {
      setInviteSaving(false);
    }
  };

  const share = async (url, title) => {
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; } catch { /* cancelled */ }
    }
    onCopy(url, title);
  };

  const invite = item.invite || {};
  const inviteState = invite.locked
    ? { label: 'ફાઇનલ સેટ', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
    : invite.adjusted
      ? { label: invite.updatedBy === 'couple' ? 'કપલે સેટ કર્યું' : 'સેટ કર્યું', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
      : { label: 'સેટ નથી', cls: 'bg-stone-100 text-stone-600 border-stone-200' };

  const saveNote = async () => {
    setSavingNote(true);
    try { await onSaveNote(item.inquiryId, note); } finally { setSavingNote(false); }
  };

  const contactBtn = 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#FBF8F3]">
      {/* Header */}
      <div className="flex shrink-0 items-start gap-3 border-b border-[#E7DED0] bg-white px-4 py-3">
        <CoupleAvatar item={item} src={photo} size={56} onClick={photo ? () => onPhoto(item) : undefined} />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold leading-snug text-stone-900 [overflow-wrap:anywhere]">{name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onCopy(item.inquiryId, 'ID')} className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-stone-800 hover:bg-stone-200">
              {item.inquiryId}<Copy className="h-3 w-3 text-stone-400" />
            </button>
            <StatusBadge status={item.status} />
            {item.isManualEntry && <Tag tone="indigo">Manual</Tag>}
            {item.isFlaggedFake && <Tag tone="red">Fake</Tag>}
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="-mr-1 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900" title="બંધ કરો">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4">
        {/* Contact */}
        <div className="flex flex-wrap items-center gap-2">
          <a href={`tel:+91${item.phoneNumber}`} className={`${contactBtn} border-[#E7DED0] bg-white font-mono text-stone-800 hover:bg-stone-50`}>
            <Phone className="h-4 w-4 text-stone-500" />+91 {item.phoneNumber}
          </a>
          <a href={whatsappLink(item)} target="_blank" rel="noopener noreferrer" className={`${contactBtn} border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}>
            <MessageCircle className="h-4 w-4" />WhatsApp
          </a>
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-stone-500">
            <Clock className="h-3.5 w-3.5" />{formatISTDateTime(item.createdAt)} · {formatTimeAgo(item.createdAt)}
          </span>
        </div>

        {/* Warnings */}
        {(item.isDuplicateUtr || item.ocrWarning || item.isFlaggedFake || item.status === 'rejected') && (
          <div className="space-y-2">
            {item.isDuplicateUtr && (
              <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />આ UTR નંબર બીજી એન્ટ્રીમાં પણ વપરાયો છે (Duplicate)
              </p>
            )}
            {item.ocrWarning && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{item.ocrWarning}
              </p>
            )}
            {item.isFlaggedFake && item.fakeReason && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">ફેક કારણ: {item.fakeReason}</p>
            )}
            {item.status === 'rejected' && item.rejectionReason && !item.isFlaggedFake && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">રિજેક્ટ કારણ: {item.rejectionReason}</p>
            )}
          </div>
        )}

        {/* Edit */}
        <RegistrationEditPanel
          item={item}
          password={password}
          resolveUrl={resolveUrl}
          onSaved={onEdited}
          editing={editing}
          onEditingChange={setEditing}
        />

        {/* Invitation card */}
        <Card
          title="ઇન્વિટેશન કાર્ડ"
          bodyClass="p-3 sm:p-4 space-y-3"
          action={<span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${inviteState.cls}`}>{invite.locked && <Lock className="mr-1 inline h-3 w-3" />}{inviteState.label}</span>}
        >
          <p className="text-xs text-stone-500">ગોળ ફ્રેમમાં ફોટો બરાબર ન હોય તો અહીંથી ઝૂમ / ખસેડીને ફાઇનલ સેવ કરો. કપલને એ જ ફોટો દેખાશે.</p>
          <Button variant="gold" className="w-full" disabled={!photo} onClick={() => setInviteOpen(true)}>
            <Crop className="h-4 w-4" />{photo ? 'ઇન્વિટેશન ફોટો સેટ કરો' : 'પહેલાં કપલ ફોટો અપલોડ કરો'}
          </Button>
        </Card>

        {/* Links to send */}
        <Card title="લિંક્સ" bodyClass="p-3 sm:p-4 space-y-2">
          {[
            { label: 'એન્ટ્રી પાસ', url: passUrl(item.inquiryId) },
            { label: 'ઇન્વિટેશન કાર્ડ', url: invitationUrl(item.inquiryId) }
          ].map(({ label, url }) => (
            <div key={label} className="flex items-center gap-2 rounded-xl border border-[#EFE7DA] bg-[#FBF8F3] p-2">
              <Link2 className="h-4 w-4 shrink-0 text-stone-400" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-stone-700">{label}</p>
                <p className="truncate font-mono text-[11px] text-stone-500">{url}</p>
              </div>
              <button type="button" onClick={() => onCopy(url, label)} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white" title="કૉપિ"><Copy className="h-4 w-4 text-stone-500" /></button>
              <button type="button" onClick={() => share(url, label)} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-white" title="શેર"><Share2 className="h-4 w-4 text-stone-500" /></button>
              <a href={url} target="_blank" rel="noopener noreferrer" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-white" title="ખોલો"><ExternalLink className="h-4 w-4 text-stone-500" /></a>
            </div>
          ))}
        </Card>

        {/* Payment */}
        <Card title="પેમેન્ટ" bodyClass="p-3 sm:p-4 space-y-3">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm min-[480px]:grid-cols-3">
            <div>
              <dt className="text-xs text-stone-500">રકમ</dt>
              <dd className="text-lg font-bold tabular-nums text-stone-900">₹{(item.amount || 0).toLocaleString('en-IN')}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">મોડ</dt>
              <dd className="font-semibold text-stone-800">{METHOD_LABEL[item.paymentMethod] || item.paymentMethod || 'UPI'}</dd>
            </div>
            <div className="col-span-2 min-w-0 min-[480px]:col-span-1">
              <dt className="text-xs text-stone-500">UTR</dt>
              <dd className="flex items-center gap-1">
                {item.utr ? (
                  <>
                    <span className={`truncate font-mono font-semibold ${item.isDuplicateUtr ? 'text-red-700' : 'text-stone-900'}`}>{item.utr}</span>
                    <button type="button" onClick={() => onCopy(item.utr, 'UTR')} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-stone-100" title="કૉપિ">
                      <Copy className="h-3.5 w-3.5 text-stone-400" />
                    </button>
                  </>
                ) : <span className="text-stone-400">—</span>}
              </dd>
            </div>
          </dl>
          <ReceiptViewer url={receipt} title={`Receipt · ${item.inquiryId}`} onFullscreen={onFullscreen} />
        </Card>

        {/* Downloads */}
        <Card title="ડાઉનલોડ" bodyClass="p-3 sm:p-4">
          <CoupleDownloads item={item} resolveUrl={resolveUrl} />
        </Card>

        {/* Notes */}
        <Card
          title="એડમિન નોટ"
          bodyClass="p-3 sm:p-4 space-y-2"
          action={noteChanged ? (
            <Button size="sm" onClick={saveNote} disabled={savingNote}>{savingNote ? 'સેવ...' : 'નોટ સેવ કરો'}</Button>
          ) : null}
        >
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="અહીં નોંધ લખો (ઉદા. બેંક સ્ટેટમેન્ટ ચેક કર્યું)"
            className={`${inputCls} resize-y font-sans`}
          />
        </Card>

        {/* Risky actions */}
        <div className="flex flex-wrap gap-2 pb-2">
          {!item.isFlaggedFake && (
            <Button variant="dangerSoft" size="sm" onClick={() => onFlagFake(item)}>
              <ShieldAlert className="h-4 w-4" />ફેક / ફ્રોડ ફ્લેગ
            </Button>
          )}
          <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={() => onDelete(item.inquiryId)}>
            <Trash2 className="h-4 w-4" />ડિલીટ
          </Button>
        </div>
      </div>

      {/* Footer actions */}
      <div className="shrink-0 space-y-2 border-t border-[#E7DED0] bg-white px-3 pt-3 sm:px-4" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        {rejectOpen && (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
            <span className="block text-xs font-semibold text-red-900">રિજેક્ટ કરવાનું કારણ</span>
            <input
              autoFocus
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="ઉદા. પેમેન્ટ મળેલ નથી / UTR ખોટો"
              className={inputCls}
            />
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => setRejectOpen(false)}>રદ કરો</Button>
              <Button variant="danger" size="sm" className="flex-1" disabled={actionLoading} onClick={async () => { await onReject(item.inquiryId, rejectReason); setRejectOpen(false); }}>
                રિજેક્ટ કન્ફર્મ
              </Button>
            </div>
          </div>
        )}
        {!rejectOpen && (
          <a
            href={whatsappLink(item)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-3 text-sm font-bold text-white hover:bg-[#1EBE5A]"
          >
            <MessageCircle className="h-5 w-5" />
            {item.status === 'approved' ? 'WhatsApp પર પાસ અને ઇન્વિટેશન મોકલો' : 'WhatsApp મેસેજ મોકલો'}
          </a>
        )}
        {!rejectOpen && (
          <div className="flex gap-2">
            {item.status !== 'rejected' && (
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setRejectOpen(true)}>
                <X className="h-4 w-4" />રિજેક્ટ
              </Button>
            )}
            {item.status !== 'approved' ? (
              <Button variant="success" className="flex-[2]" disabled={actionLoading} onClick={() => onApprove(item.inquiryId)}>
                <Check className="h-4 w-4" />એપ્રુવ કરો અને પાસ આપો
              </Button>
            ) : (
              <Link
                to={`/pass/${item.inquiryId}`}
                target="_blank"
                className="inline-flex min-h-[42px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-[#5D1A00] px-4 text-sm font-semibold text-white hover:bg-[#3F1100]"
              >
                <ExternalLink className="h-4 w-4" />ડિજિટલ પાસ જુઓ
              </Link>
            )}
          </div>
        )}
      </div>

      <Sheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        size="lg"
        zIndex={75}
        title="ઇન્વિટેશન ફોટો સેટ કરો"
        subtitle={`${name} · ${item.inquiryId}`}
      >
        <div className="p-3 sm:p-4">
          <InvitationEditor
            data={{ ...item, couplePhoto: photo }}
            mode="admin"
            onSave={saveInvite}
            saving={inviteSaving}
          />
        </div>
      </Sheet>
    </div>
  );
}
