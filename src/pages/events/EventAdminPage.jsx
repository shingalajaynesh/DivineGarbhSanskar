import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import QRCode from 'qrcode';
import {
  Lock, Eye, EyeOff, RefreshCw, AlertCircle, Users, Camera, ScanLine, Settings,
  LogOut, Plus, Download, CheckCheck, MousePointerClick, CalendarDays
} from 'lucide-react';

import { API_BASE, fetchWithTimeout } from '../../utils/apiConfig';
import FrameReviewModal from './components/FrameReviewModal';
import RegistrationDetail from './admin/RegistrationDetail';
import RegistrationList, { ListToolbar } from './admin/RegistrationList';
import SettingsView from './admin/SettingsView';
import { ManualEntrySheet, FlagFakeSheet, ImageLightbox } from './admin/AdminDialogs';
import { Button, Sheet, useMedia, inputCls } from './admin/ui';
import { resolveApiUrl, setMessageSettings } from './admin/format';

const EMPTY_MANUAL = {
  husbandName: '', wifeName: '', surname: '', phoneNumber: '',
  tier: 1, amount: 600, paymentMethod: 'CASH', status: 'approved', adminNotes: '', utr: ''
};

const DEFAULT_FAKE_REASON = 'ખોટો / એડિટ કરેલ પેમેન્ટ સ્ક્રીનશોટ (Fake Receipt)';

function StatCard({ label, value, sub, tone = 'stone', active, onClick, progress, className = '' }) {
  const tones = {
    stone: 'text-stone-900',
    amber: 'text-amber-800',
    green: 'text-emerald-800',
    maroon: 'text-[#5D1A00]'
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`min-w-0 rounded-2xl border bg-white px-3 py-2.5 text-left transition sm:p-4 ${
        active ? 'border-[#5D1A00] ring-2 ring-[#5D1A00]/15' : 'border-[#E7DED0]'
      } ${onClick ? 'cursor-pointer hover:border-[#CDBFA8]' : ''} ${className}`}
    >
      <span className="block truncate text-xs font-semibold text-stone-500">{label}</span>
      <span className={`mt-0.5 block truncate text-xl font-bold tabular-nums sm:text-2xl ${tones[tone]}`}>{value}</span>
      {sub && <span className="block truncate text-[11px] text-stone-500">{sub}</span>}
      {progress != null && (
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-stone-100">
          <span className="block h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </span>
      )}
    </Tag>
  );
}

export default function EventAdminPage({ defaultRole }) {
  const location = useLocation();
  const isSuperAdminRoute = location.pathname.includes('superadmin') || defaultRole === 'superadmin';

  // Screen size: decides sidebar vs bottom bar, table vs cards, side panel vs full sheet
  const isMd = useMedia('(min-width: 768px)');
  const isXl = useMedia('(min-width: 1280px)');
  const is2xl = useMedia('(min-width: 1536px)');
  const listLayout = is2xl ? 'table' : 'card';
  const listColumns = isMd && !isXl ? 2 : 1;

  // Authentication
  const [password, setPassword] = useState(() => sessionStorage.getItem('divineAdminPassword') || '');
  const [showPassword, setShowPassword] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [role, setRole] = useState(null);
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Views
  const [activeTab, setActiveTab] = useState('registrations');
  const [sortBy, setSortBy] = useState('newest');

  // Data
  const [registrations, setRegistrations] = useState([]);
  const [stats, setStats] = useState(() => {
    try {
      const cached = sessionStorage.getItem('divineAdminStats');
      if (cached) return JSON.parse(cached);
    } catch { /* ignore */ }
    return { total: 0, approved: 0, pending: 0, rejected: 0, checkedIn: 0, flagged: 0, manual: 0, totalRevenue: 0 };
  });
  const [loadingList, setLoadingList] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  // Filters
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchTimer = useRef(null);

  // Detail, dialogs
  const [inspectItem, setInspectItem] = useState(null);
  const [inspectEdit, setInspectEdit] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showFrameReview, setShowFrameReview] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const toastTimer = useRef(null);

  const [showManualModal, setShowManualModal] = useState(false);
  const [manualForm, setManualForm] = useState(EMPTY_MANUAL);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  const [fakeTargetItem, setFakeTargetItem] = useState(null);
  const [fakeReasonText, setFakeReasonText] = useState(DEFAULT_FAKE_REASON);

  // Settings
  const [eventSettings, setEventSettings] = useState({
    upiId: 'jayneshshingala2005-2@okicici',
    payeeName: 'Shingala Jaynesh',
    totalCoupleCapacity: 500,
    isRegistrationOpen: true,
    supportWhatsapp: '919638484545',
    customQrImage: '',
    useCustomQr: false,
    originalPrice: 900,
    offerBadge: 'Limited Time Offer • 33% OFF',
    tiers: [{ tierNumber: 1, name: 'કપલ પ્રવેશ પાસ (Limited Time Offer)', price: 600, minCouple: 1, maxCouple: 500 }]
  });
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [previewQrUrl, setPreviewQrUrl] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(''), 3000);
  };

  const handleCopy = (text, label = 'Copied') => {
    if (!text) return;
    try { navigator.clipboard.writeText(text); } catch { /* old browsers */ }
    showToast(`${label} કૉપિ થયું: ${text}`);
  };

  const handleOpenCouplePhoto = (item) => {
    if (!item?.couplePhoto) return;
    setLightboxImage({
      url: resolveApiUrl(item.couplePhoto),
      title: `${item.husbandName} & ${item.wifeName} ${item.surname} · ${item.inquiryId}`,
      phone: item.phoneNumber
    });
  };

  // ---------- Auth ----------
  const handleLogin = async (passToTry = password) => {
    if (!passToTry) {
      setAuthError('કૃપા કરીને એડમિન પાસવર્ડ દાખલ કરો.');
      return;
    }
    setLoggingIn(true);
    setAuthError('');
    try {
      const authRes = await fetchWithTimeout(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passToTry })
      }, 45000);
      const authData = await authRes.json();
      if (authRes.ok && authData.success) {
        setIsAuthenticated(true);
        sessionStorage.setItem('divineAdminPassword', passToTry);
        setRole(authData.role || (isSuperAdminRoute ? 'superadmin' : 'admin'));
        fetchRegistrations(passToTry, activeFilter, searchQuery);
        fetchSettings(passToTry);
      } else {
        setAuthError(authData.error || 'ખોટો પાસવર્ડ. ફરી પ્રયાસ કરો.');
      }
    } catch (err) {
      setAuthError(err?.message || 'સર્વર સાથે જોડાણ થઈ શક્યું નથી. કૃપા કરીને બેકએન્ડ તપાસો.');
    } finally {
      setLoggingIn(false);
    }
  };

  useEffect(() => {
    const saved = sessionStorage.getItem('divineAdminPassword');
    if (saved) handleLogin(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem('divineAdminPassword');
    sessionStorage.removeItem('divineAdminStats');
    setIsAuthenticated(false);
    setPassword('');
    setInspectItem(null);
  };

  // ---------- Registrations ----------
  const fetchRegistrations = async (passVal = password, filterVal = activeFilter, queryVal = searchQuery) => {
    const activePass = passVal || password;
    if (!activePass) return null;
    setLoadingList(true);
    setFetchError('');
    let fetched = null;
    try {
      const params = new URLSearchParams();
      if (filterVal && filterVal !== 'all') params.append('status', filterVal);
      if (queryVal && queryVal.trim()) params.append('search', queryVal.trim());
      const res = await fetchWithTimeout(`${API_BASE}/admin/registrations?${params.toString()}`, {
        headers: { Authorization: activePass }
      }, 45000);
      const data = await res.json();
      if (res.ok && data.success) {
        fetched = data.registrations || [];
        setRegistrations(fetched);
        setLastUpdated(new Date());
        if (data.stats) {
          setStats(data.stats);
          try { sessionStorage.setItem('divineAdminStats', JSON.stringify(data.stats)); } catch { /* ignore */ }
        }
      } else {
        setFetchError(data.error || 'રજીસ્ટ્રેશન લિસ્ટ લાવવામાં ભૂલ આવી.');
      }
    } catch {
      setFetchError('સર્વર જોડાણ નિષ્ફળ ગયું.');
    } finally {
      setLoadingList(false);
    }
    return fetched;
  };

  const refresh = () => fetchRegistrations(password, activeFilter, searchQuery);

  const changeFilter = (key) => {
    setActiveFilter(key);
    fetchRegistrations(password, key, searchQuery);
  };

  const changeSearch = (value) => {
    setSearchQuery(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => fetchRegistrations(password, activeFilter, value), 300);
  };

  const handleOpenInspect = useCallback((item, edit = false) => {
    setInspectItem(item);
    setInspectEdit(Boolean(edit));
  }, []);

  const handleRegistrationEdited = async (result) => {
    showToast(result?.message || 'અપડેટ થઈ ગયું!');
    const targetId = inspectItem?.inquiryId;
    const list = await fetchRegistrations();
    const fresh = list?.find((r) => r.inquiryId === targetId);
    if (fresh) setInspectItem((prev) => (prev && prev.inquiryId === targetId ? { ...prev, ...fresh } : prev));
    setInspectEdit(false);
  };

  const handleApprove = async (inquiryId) => {
    const prevRegs = [...registrations];
    const prevStats = { ...stats };
    const targetItem = registrations.find((r) => r.inquiryId === inquiryId);
    const prevStatus = targetItem?.status;
    setActionLoading(true);

    setRegistrations((prev) => prev.map((r) => (r.inquiryId === inquiryId ? { ...r, status: 'approved', isFlaggedFake: false } : r)));
    if (prevStatus !== 'approved') {
      setStats((prev) => ({
        ...prev,
        approved: (prev.approved || 0) + 1,
        pending: prevStatus === 'pending' ? Math.max(0, (prev.pending || 0) - 1) : (prev.pending || 0),
        rejected: prevStatus === 'rejected' ? Math.max(0, (prev.rejected || 0) - 1) : (prev.rejected || 0),
        totalRevenue: (prev.totalRevenue || 0) + (targetItem?.amount || 0)
      }));
    }
    if (inspectItem?.inquiryId === inquiryId) setInspectItem((prev) => ({ ...prev, status: 'approved', isFlaggedFake: false }));

    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${inquiryId}/approve`, {
        method: 'POST',
        headers: { Authorization: password }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`${inquiryId} એપ્રુવ થયું. પાસ ઇસ્યુ થયો.`);
      } else {
        setRegistrations(prevRegs);
        setStats(prevStats);
        alert(data.error || 'એપ્રુવ કરવામાં ભૂલ આવી.');
      }
    } catch {
      setRegistrations(prevRegs);
      setStats(prevStats);
      alert('સર્વર સાથે જોડાણ થઈ શક્યું નથી.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (inquiryId, reasonArg) => {
    const reason = (reasonArg || '').trim() || 'પેમેન્ટ રસીદ અમાન્ય અથવા રકમ મેળ ખાતી નથી.';
    const prevStatus = registrations.find((r) => r.inquiryId === inquiryId)?.status;
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${inquiryId}/reject`, {
        method: 'POST',
        headers: { Authorization: password, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setRegistrations((prev) => prev.map((r) => (r.inquiryId === inquiryId ? { ...r, status: 'rejected', rejectionReason: reason } : r)));
        setStats((prev) => ({
          ...prev,
          rejected: (prev.rejected || 0) + 1,
          pending: prevStatus === 'pending' ? Math.max(0, (prev.pending || 0) - 1) : prev.pending,
          approved: prevStatus === 'approved' ? Math.max(0, (prev.approved || 0) - 1) : prev.approved
        }));
        if (inspectItem?.inquiryId === inquiryId) setInspectItem((prev) => ({ ...prev, status: 'rejected', rejectionReason: reason }));
        showToast(`${inquiryId} રિજેક્ટ થયું.`);
      } else {
        alert(data.error || 'રિજેક્ટ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર એરર.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmFlagFake = async () => {
    if (!fakeTargetItem) return;
    const { inquiryId } = fakeTargetItem;
    setActionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${inquiryId}/flag-fake`, {
        method: 'POST',
        headers: { Authorization: password, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: fakeReasonText, isFake: true })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const patch = { status: 'rejected', isFlaggedFake: true, fakeReason: fakeReasonText };
        setRegistrations((prev) => prev.map((r) => (r.inquiryId === inquiryId ? { ...r, ...patch } : r)));
        setStats((prev) => ({
          ...prev,
          flagged: (prev.flagged || 0) + 1,
          rejected: (prev.rejected || 0) + 1,
          pending: Math.max(0, (prev.pending || 0) - 1)
        }));
        if (inspectItem?.inquiryId === inquiryId) setInspectItem((prev) => ({ ...prev, ...patch }));
        setFakeTargetItem(null);
        showToast(`${inquiryId} ફેક તરીકે ફ્લેગ થયું.`);
      } else {
        alert('ફેક ફ્લેગ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર એરર.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveNote = async (inquiryId, notes) => {
    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${inquiryId}/notes`, {
        method: 'POST',
        headers: { Authorization: password, 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes })
      });
      if (res.ok) {
        setRegistrations((prev) => prev.map((r) => (r.inquiryId === inquiryId ? { ...r, adminNotes: notes } : r)));
        setInspectItem((prev) => (prev && prev.inquiryId === inquiryId ? { ...prev, adminNotes: notes } : prev));
        showToast('નોટ સેવ થઈ.');
      } else {
        alert('નોટ સેવ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('નોટ સેવ કરવામાં ભૂલ આવી.');
    }
  };

  const handleManualSubmit = async (e) => {
    e?.preventDefault?.();
    if (!manualForm.husbandName || !manualForm.wifeName || !manualForm.surname || manualForm.phoneNumber.length !== 10) {
      alert('કૃપા કરીને પતિનું નામ, પત્નીનું નામ, અટક અને ૧૦ આંકડાનો મોબાઇલ નંબર ભરો.');
      return;
    }
    setManualSubmitting(true);
    try {
      const formData = new FormData();
      Object.keys(manualForm).forEach((k) => formData.append(k, manualForm[k]));
      const res = await fetch(`${API_BASE}/admin/registrations/manual`, {
        method: 'POST',
        headers: { Authorization: password },
        body: formData
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`નવું રજીસ્ટ્રેશન ${data.data?.inquiryId || ''} સેવ થયું.`);
        setShowManualModal(false);
        setManualForm(EMPTY_MANUAL);
        refresh();
      } else {
        alert(data.error || 'મેન્યુઅલ એન્ટ્રી સેવ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર સાથે જોડાણ થઈ શક્યું નથી.');
    } finally {
      setManualSubmitting(false);
    }
  };

  const handleDelete = async (inquiryId) => {
    if (!window.confirm(`શું તમે ખરેખર ${inquiryId} કાયમ માટે ડિલીટ કરવા માંગો છો? આ પાછું નહીં આવે.`)) return;
    const prevRegs = [...registrations];
    setRegistrations((prev) => prev.filter((r) => r.inquiryId !== inquiryId));
    if (inspectItem?.inquiryId === inquiryId) setInspectItem(null);
    try {
      const res = await fetch(`${API_BASE}/admin/registrations/${inquiryId}`, {
        method: 'DELETE',
        headers: { Authorization: password }
      });
      if (res.ok) {
        showToast(`${inquiryId} ડિલીટ થયું.`);
        refresh();
      } else {
        setRegistrations(prevRegs);
        alert('ડિલીટ કરવામાં ભૂલ આવી.');
      }
    } catch {
      setRegistrations(prevRegs);
      alert('સર્વર એરર.');
    }
  };

  const handleExportCSV = () => {
    window.open(`${API_BASE}/admin/export/csv?auth=${encodeURIComponent(password)}`, '_blank');
  };

  // ---------- Settings ----------
  const fetchSettings = async (passVal = password) => {
    const activePass = passVal || password;
    if (!activePass) return;
    try {
      const res = await fetch(`${API_BASE}/admin/settings`, { headers: { Authorization: activePass } });
      const json = await res.json();
      if (res.ok && json.setting) setEventSettings((prev) => ({ ...prev, ...json.setting }));
    } catch (err) {
      console.error('Error loading settings:', err);
    }
  };

  const handleSaveSettings = async (e) => {
    e?.preventDefault?.();
    setSettingsSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/settings`, {
        method: 'POST',
        headers: { Authorization: password, 'Content-Type': 'application/json' },
        body: JSON.stringify(eventSettings)
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast('સેટિંગ્સ સેવ થયા.');
        if (json.setting) setEventSettings(json.setting);
      } else {
        alert(json.error || 'સેટિંગ્સ સેવ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર એરર.');
    } finally {
      setSettingsSaving(false);
    }
  };

  useEffect(() => {
    if (eventSettings.useCustomQr && eventSettings.customQrImage) {
      setPreviewQrUrl(eventSettings.customQrImage);
      return;
    }
    const testPrice = eventSettings.tiers?.[0]?.price ?? 600;
    const upiUri = `upi://pay?pa=${encodeURIComponent(eventSettings.upiId)}&pn=${encodeURIComponent(eventSettings.payeeName)}&am=${testPrice}&cu=INR&tn=Divya%20Garbh%20Yatra%20Pass`;
    QRCode.toDataURL(upiUri, { margin: 1, width: 260, color: { dark: '#2A1A12', light: '#FFFFFF' } })
      .then(setPreviewQrUrl)
      .catch(() => {});
  }, [eventSettings.upiId, eventSettings.payeeName, eventSettings.useCustomQr, eventSettings.customQrImage, eventSettings.tiers]);

  const handleQrUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const formData = new FormData();
    formData.append('qrImage', file);
    try {
      const res = await fetch(`${API_BASE}/admin/upload-qr`, {
        method: 'POST',
        headers: { Authorization: password },
        body: formData
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setEventSettings((prev) => ({ ...prev, customQrImage: json.customQrImage, useCustomQr: true }));
        showToast('QR કોડ અપલોડ થયો. સેટિંગ્સ સેવ કરવાનું ભૂલશો નહીં.');
      } else {
        alert(json.error || 'QR કોડ અપલોડ કરવામાં ભૂલ આવી.');
      }
    } catch {
      alert('સર્વર એરર.');
    }
  };

  // ---------- Derived ----------
  const sortedRegistrations = useMemo(() => {
    const list = [...registrations];
    if (sortBy === 'newest') list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    else if (sortBy === 'oldest') list.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    else if (sortBy === 'amount') list.sort((a, b) => (b.amount || 0) - (a.amount || 0));
    return list;
  }, [registrations, sortBy]);

  const filters = [
    { key: 'all', label: 'બધા', count: stats.total },
    { key: 'pending', label: 'બાકી', count: stats.pending },
    { key: 'no-receipt', label: 'સ્ક્રીનશોટ નથી', count: stats.noReceipt || 0 },
    { key: 'no-photo', label: 'ફોટો નથી', count: stats.noPhoto || 0 },
    { key: 'approved', label: 'એપ્રુવ્ડ', count: stats.approved },
    { key: 'rejected', label: 'રિજેક્ટ', count: stats.rejected }
  ];

  const capacity = Number(eventSettings.totalCoupleCapacity) || 0;
  setMessageSettings(eventSettings); // WhatsApp messages use the latest date, venue, map and Instagram pages

  // ==========================================
  // LOGIN
  // ==========================================
  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F3EC] p-4 font-sans text-stone-900">
        <Helmet><title>Admin Login - The Divine Garbh Sanskar</title></Helmet>
        <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-[#E7DED0] bg-white shadow-sm">
          <div className="bg-[#5D1A00] px-6 pb-6 pt-7 text-center text-white">
            <img src="/logo.jpg" alt="Divine Garbh Sanskar" className="mx-auto h-16 w-16 rounded-full border-2 border-[#C99A2E] bg-white object-contain p-0.5" />
            <h1 className="mt-3"><img src="/events/divy-garbhyatra/garbhyatra-logo-sm.png" alt="ગર્ભયાત્રા" className="mx-auto h-14 w-auto" /><span className="sr-only">ગર્ભયાત્રા</span></h1>
            <p className="text-xs text-white/70">The Divine Garbh Sanskar · એડમિન</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); handleLogin(); }} className="space-y-4 p-6">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-stone-700">એડમિન પાસવર્ડ</span>
              <span className="relative block">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="પાસવર્ડ લખો"
                  autoComplete="current-password"
                  className={`${inputCls} pr-12 font-mono`}
                  autoFocus
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center text-stone-400 hover:text-stone-700" title="પાસવર્ડ બતાવો">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
            {authError && (
              <p className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />{authError}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={loggingIn}>
              {loggingIn ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              {loggingIn ? 'ચકાસણી થઈ રહી છે...' : 'લૉગિન કરો'}
            </Button>
            <Link to="/" className="block text-center text-sm text-stone-500 hover:text-stone-800">&larr; મુખ્ય વેબસાઇટ</Link>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================
  // DASHBOARD
  // ==========================================
  const navItems = [
    { key: 'registrations', label: 'રજીસ્ટ્રેશન', short: 'એન્ટ્રી', icon: Users, badge: stats.pending, onClick: () => setActiveTab('registrations') },
    { key: 'frames', label: 'ફોટો ફ્રેમ', short: 'ફ્રેમ', icon: Camera, onClick: () => setShowFrameReview(true) },
    { key: 'scanner', label: 'ગેટ સ્કેનર', short: 'સ્કેનર', icon: ScanLine, to: '/scanner' },
    { key: 'settings', label: 'સેટિંગ્સ', short: 'સેટિંગ્સ', icon: Settings, onClick: () => setActiveTab('settings') }
  ];

  const detailProps = {
    item: inspectItem,
    password,
    resolveUrl: resolveApiUrl,
    actionLoading,
    startEditing: inspectEdit,
    onClose: () => setInspectItem(null),
    onApprove: handleApprove,
    onReject: handleReject,
    onFlagFake: (item) => { setFakeReasonText(DEFAULT_FAKE_REASON); setFakeTargetItem(item); },
    onDelete: handleDelete,
    onSaveNote: handleSaveNote,
    onEdited: handleRegistrationEdited,
    onCopy: handleCopy,
    onPhoto: handleOpenCouplePhoto,
    onFullscreen: setLightboxImage
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F7F3EC] font-sans text-stone-900">
      <Helmet><title>Admin - ગર્ભયાત્રા</title></Helmet>

      {/* Toast */}
      {toastMessage && (
        <div className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[110] flex justify-center lg:inset-x-auto lg:bottom-auto lg:right-5 lg:top-5">
          <div className="flex max-w-md items-center gap-2 rounded-xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white shadow-lg">
            <CheckCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="min-w-0">{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Sidebar: computers (1024px and wider) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-[#3F1100] text-white lg:flex">
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <img src="/logo.jpg" alt="" className="h-11 w-11 rounded-full border-2 border-[#C99A2E] bg-white object-contain p-0.5" />
          <div className="min-w-0">
            <p className="truncate text-base font-bold">ગર્ભયાત્રા</p>
            <p className="text-xs text-white/60">{role === 'superadmin' ? 'સુપર એડમિન' : 'એડમિન'}</p>
          </div>
        </div>
        <div className="px-4">
          <button type="button" onClick={() => setShowManualModal(true)} className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#C99A2E] text-sm font-bold text-[#2A1200] hover:bg-[#D9AB3F]">
            <Plus className="h-4 w-4" />નવી એન્ટ્રી
          </button>
        </div>
        <nav className="mt-5 flex-1 space-y-1 px-3">
          {navItems.map(({ key, label, icon: Icon, badge, onClick, to }) => {
            const active = key === activeTab;
            const cls = `flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
              active ? 'bg-white text-[#3F1100]' : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`;
            const inner = (
              <>
                <Icon className="h-[18px] w-[18px]" />
                <span className="flex-1 text-left">{label}</span>
                {badge > 0 && <span className={`rounded-full px-2 text-xs tabular-nums ${active ? 'bg-amber-100 text-amber-900' : 'bg-amber-400 text-[#2A1200]'}`}>{badge}</span>}
              </>
            );
            return to
              ? <Link key={key} to={to} className={cls}>{inner}</Link>
              : <button key={key} type="button" onClick={onClick} className={cls}>{inner}</button>;
          })}
          <button type="button" onClick={handleExportCSV} className="flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">
            <Download className="h-[18px] w-[18px]" />CSV ડાઉનલોડ
          </button>
        </nav>
        <div className="space-y-3 border-t border-white/10 p-4">
          <p className="flex items-start gap-2 text-xs leading-relaxed text-white/60">
            <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" />શનિવાર, 19 ડિસેમ્બર · જમના બા ભવન, સુરત
          </p>
          <button type="button" onClick={handleLogout} className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 text-sm font-semibold text-white/80 hover:bg-white/10">
            <LogOut className="h-4 w-4" />લૉગઆઉટ
          </button>
        </div>
      </aside>

      <div className="lg:pl-60">
        {/* Top bar: phones and tablets */}
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-[#E7DED0] bg-white/95 px-3 py-2 backdrop-blur lg:hidden" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
          <img src="/logo.jpg" alt="" className="h-9 w-9 shrink-0 rounded-full border border-[#E7DED0] bg-white object-contain p-0.5" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#5D1A00]">ગર્ભયાત્રા</p>
            <p className="truncate text-[11px] text-stone-500">{activeTab === 'settings' ? 'સેટિંગ્સ' : `એડમિન · ${stats.total} કપલ`}</p>
          </div>
          <button type="button" onClick={refresh} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100" title="રિફ્રેશ">
            <RefreshCw className={`h-5 w-5 ${loadingList ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={handleExportCSV} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100" title="CSV ડાઉનલોડ">
            <Download className="h-5 w-5" />
          </button>
          <button type="button" onClick={handleLogout} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100" title="લૉગઆઉટ">
            <LogOut className="h-5 w-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1800px] px-3 pb-28 pt-3 sm:px-5 sm:pt-5 lg:px-6 lg:pb-6">
          {activeTab === 'registrations' && (
            <div className="xl:flex xl:items-start xl:gap-5">
              <div className="min-w-0 flex-1 space-y-3 sm:space-y-4">
                <div className="hidden items-end justify-between gap-3 lg:flex">
                  <div>
                    <h1 className="text-2xl font-bold text-stone-900">રજીસ્ટ્રેશન</h1>
                    <p className="text-sm text-stone-500">
                      {lastUpdated ? `છેલ્લું અપડેટ ${lastUpdated.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'લોડ થઈ રહ્યું છે...'}
                    </p>
                  </div>
                  <Button variant="outline" onClick={refresh}>
                    <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />રિફ્રેશ
                  </Button>
                </div>

                <section className="grid grid-cols-6 gap-2 sm:grid-cols-5 sm:gap-3 xl:grid-cols-6 2xl:grid-cols-5">
                  <StatCard className="col-span-2 sm:col-span-1 xl:col-span-2 2xl:col-span-1" label="કુલ કપલ" value={stats.total} active={activeFilter === 'all'} onClick={() => changeFilter('all')} />
                  <StatCard className="col-span-2 sm:col-span-1 xl:col-span-2 2xl:col-span-1" label="બાકી" value={stats.pending} tone="amber" active={activeFilter === 'pending'} onClick={() => changeFilter('pending')} />
                  <StatCard
                    className="col-span-2 sm:col-span-1 xl:col-span-2 2xl:col-span-1"
                    label="એપ્રુવ્ડ"
                    value={stats.approved}
                    tone="green"
                    sub={capacity ? `${capacity} માંથી` : undefined}
                    progress={capacity ? (stats.approved / capacity) * 100 : undefined}
                    active={activeFilter === 'approved'}
                    onClick={() => changeFilter('approved')}
                  />
                  <StatCard className="col-span-3 sm:col-span-1 xl:col-span-3 2xl:col-span-1" label="ગેટ પર આવ્યા" value={stats.checkedIn} />
                  <StatCard label="જમા રકમ" value={`₹${(stats.totalRevenue || 0).toLocaleString('en-IN')}`} tone="maroon" className="col-span-3 sm:col-span-1 xl:col-span-3 2xl:col-span-1" />
                </section>

                <div className="sticky top-[57px] z-20 -mx-3 bg-[#F7F3EC]/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
                  <ListToolbar
                    filters={filters}
                    activeFilter={activeFilter}
                    onFilter={changeFilter}
                    searchQuery={searchQuery}
                    onSearch={changeSearch}
                    sortBy={sortBy}
                    onSort={setSortBy}
                  />
                </div>

                <RegistrationList
                  items={sortedRegistrations}
                  layout={listLayout}
                  columns={listColumns}
                  loading={loadingList}
                  error={fetchError}
                  selectedId={inspectItem?.inquiryId}
                  resolveUrl={resolveApiUrl}
                  actionLoading={actionLoading}
                  onOpen={handleOpenInspect}
                  onApprove={handleApprove}
                  onPhoto={handleOpenCouplePhoto}
                  onRetry={refresh}
                  onAdd={() => setShowManualModal(true)}
                />
              </div>

              {/* Big screens: details beside the list */}
              {isXl && (
                <aside className="sticky top-5 h-[calc(100vh-2.5rem)] w-[440px] shrink-0 overflow-hidden rounded-2xl border border-[#E7DED0] bg-white 2xl:w-[520px] min-[1800px]:w-[600px]">
                  {inspectItem ? (
                    <RegistrationDetail {...detailProps} />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3EADB] text-[#5D1A00]"><MousePointerClick className="h-6 w-6" /></span>
                      <p className="text-sm font-semibold text-stone-800">કોઈ કપલ પર ક્લિક કરો</p>
                      <p className="max-w-[16rem] text-xs text-stone-500">અહીં તેમનો ફોટો, પેમેન્ટ સ્ક્રીનશોટ, એડિટ, પાસ અને એપ્રુવ બટન દેખાશે.</p>
                    </div>
                  )}
                </aside>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={eventSettings}
              setSettings={setEventSettings}
              previewQrUrl={previewQrUrl}
              saving={settingsSaving}
              onSave={handleSaveSettings}
              onQrUpload={handleQrUpload}
            />
          )}
        </main>
      </div>

      {/* Bottom tab bar: phones and tablets */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E7DED0] bg-white lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto grid h-16 max-w-xl grid-cols-5">
          {[navItems[0], navItems[1], null, navItems[2], navItems[3]].map((nav) => {
            if (!nav) {
              return (
                <div key="add" className="flex items-center justify-center">
                  <button type="button" onClick={() => setShowManualModal(true)} className="-mt-6 flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-2xl border-4 border-[#F7F3EC] bg-[#5D1A00] text-white shadow-lg" title="નવી એન્ટ્રી">
                    <Plus className="h-6 w-6" />
                  </button>
                </div>
              );
            }
            const { key, short, icon: Icon, badge, onClick, to } = nav;
            const active = key === activeTab;
            const cls = `relative flex cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? 'text-[#5D1A00]' : 'text-stone-500'}`;
            const inner = (
              <>
                <Icon className="h-5 w-5" />
                <span>{short}</span>
                {badge > 0 && <span className="absolute left-1/2 top-1.5 ml-2 min-w-[18px] rounded-full bg-amber-500 px-1 text-center text-[10px] leading-[18px] text-white">{badge}</span>}
                {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-[#5D1A00]" />}
              </>
            );
            return to
              ? <Link key={key} to={to} className={cls}>{inner}</Link>
              : <button key={key} type="button" onClick={onClick} className={cls}>{inner}</button>;
          })}
        </div>
      </nav>

      {/* Phones, tablets, laptops: details as a full window */}
      {!isXl && (
        <Sheet open={Boolean(inspectItem)} onClose={() => setInspectItem(null)} size="full" hideHeader>
          {inspectItem && <RegistrationDetail {...detailProps} />}
        </Sheet>
      )}

      <FrameReviewModal open={showFrameReview} onClose={() => setShowFrameReview(false)} password={password} resolveUrl={resolveApiUrl} />

      <ManualEntrySheet
        open={showManualModal}
        onClose={() => setShowManualModal(false)}
        form={manualForm}
        setForm={setManualForm}
        submitting={manualSubmitting}
        onSubmit={handleManualSubmit}
      />

      <FlagFakeSheet
        item={fakeTargetItem}
        reason={fakeReasonText}
        setReason={setFakeReasonText}
        loading={actionLoading}
        onCancel={() => setFakeTargetItem(null)}
        onConfirm={handleConfirmFlagFake}
      />

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
