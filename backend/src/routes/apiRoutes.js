import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import dotenv from 'dotenv';
import { Registration } from '../models/Registration.js';
import { EventSetting, getOrCreateEventSetting } from '../models/EventSetting.js';
import { Counter, getNextInquiryNumber } from '../models/Counter.js';
import { checkQrCodeOnly, validatePaymentScreenshot } from '../services/ocrService.js';

dotenv.config();

const router = express.Router();

// Multer memory storage (files kept in memory for instant processing)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 } // 15MB limit
});

// Authentication middleware
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SUPER_ADMIN_PASSWORD = process.env.SUPER_ADMIN_PASSWORD;

const verifyAuth = (req) => {
  const authHeader = req.headers['authorization'] || req.headers['x-admin-password'];
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (token === SUPER_ADMIN_PASSWORD) {
    return 'superadmin';
  }
  if (token === ADMIN_PASSWORD) {
    return 'admin';
  }
  return null;
};

const requireAdmin = (req, res, next) => {
  const role = verifyAuth(req);
  if (!role) {
    return res.status(401).json({ error: 'અનધિકૃત ઍક્સેસ. કૃપા કરીને સાચો પાસવર્ડ નાખો.' });
  }
  req.userRole = role;
  next();
};

const requireSuperAdmin = (req, res, next) => {
  const role = verifyAuth(req);
  if (role !== 'superadmin') {
    return res.status(403).json({ error: 'સુપર એડમિન પાસવર્ડ જરૂરી છે.' });
  }
  req.userRole = role;
  next();
};

// ==========================================
// IN-MEMORY HIGH-SPEED IMAGE CACHE (Sub-2ms)
// ==========================================
const imageCache = new Map();
const MAX_IMAGE_CACHE_ENTRIES = 500;

export const setCachedImage = (key, buffer, contentType = 'image/jpeg') => {
  if (imageCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
    const firstKey = imageCache.keys().next().value;
    if (firstKey) imageCache.delete(firstKey);
  }
  const etag = `"${Buffer.from(key).toString('hex').slice(0, 16)}_${buffer.length}"`;
  imageCache.set(key, { buffer, etag, contentType, timestamp: Date.now() });
  return etag;
};

export const getCachedImage = (key) => imageCache.get(key);
export const invalidateImageCache = (inquiryId) => {
  imageCache.delete(`photo_${inquiryId}`);
  imageCache.delete(`receipt_${inquiryId}`);
};

// Helper: Normalize Indian 10-digit mobile numbers (handles +91, 91, leading 0, spaces)
const normalizeIndianPhone = (rawPhone = '') => {
  const digits = String(rawPhone).replace(/[^0-9]/g, '');
  if (digits.length === 10) return digits;
  if (digits.length > 10 && (digits.startsWith('91') || digits.startsWith('0'))) {
    return digits.slice(-10);
  }
  return digits;
};

// Helper: Escape RegExp special characters in user search queries
const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Helper: Determine dynamic 50-couple tier
const calculateActiveTier = (registeredCount, tiers) => {
  // registeredCount: number of valid couples registered so far
  // Tier 1: 1-50, Tier 2: 51-100, Tier 3: 101-150, Tier 4: 151-200, Tier 5: 201-250
  const currentSlot = registeredCount + 1;
  for (const tier of tiers) {
    if (currentSlot >= tier.minCouple && currentSlot <= tier.maxCouple) {
      const slotsLeft = tier.maxCouple - registeredCount;
      return { activeTier: tier, slotsLeft };
    }
  }
  // If exceeded 250, return last tier with 0 slots
  const lastTier = tiers[tiers.length - 1];
  return { activeTier: lastTier, slotsLeft: 0 };
};

// Helper: Resolve Active UPI Account with Auto-Rolling every 50 couples
const resolveActiveUpi = (setting, registeredCount) => {
  const accounts = Array.isArray(setting.upiAccounts) && setting.upiAccounts.length > 0
    ? setting.upiAccounts.filter(a => a.isActive !== false)
    : [];

  const threshold = setting.upiRollingThreshold || 5;

  if (accounts.length === 0) {
    const bookingsInWindow = registeredCount % threshold;
    return {
      upiId: setting.upiId || 'jayneshshingala2005-2@okicici',
      payeeName: setting.payeeName || 'Shingala Jaynesh',
      customQrImage: setting.customQrImage || '/events/divy-garbhyatra/primary-upi-qr.jpg',
      useCustomQr: setting.useCustomQr !== false,
      accountIndex: 0,
      rollingThreshold: threshold,
      bookingsInCurrentWindow: bookingsInWindow,
      slotsLeftOnCurrentUpi: Math.max(0, threshold - bookingsInWindow),
      totalAccountsInPool: 1
    };
  }

  let activeIndex = setting.activeUpiIndex || 0;
  if (setting.autoRotateUpi !== false) {
    const windowIndex = Math.floor(registeredCount / threshold);
    activeIndex = windowIndex % accounts.length;
  }

  const activeAccount = accounts[activeIndex] || accounts[0];
  const bookingsInWindow = registeredCount % threshold;
  const slotsLeftOnUpi = Math.max(0, threshold - bookingsInWindow);

  return {
    upiId: activeAccount.upiId,
    payeeName: activeAccount.payeeName,
    customQrImage: activeAccount.customQrImage || setting.customQrImage || '/events/divy-garbhyatra/primary-upi-qr.jpg',
    useCustomQr: activeAccount.customQrImage ? true : Boolean(setting.useCustomQr),
    accountIndex: activeIndex,
    rollingThreshold: threshold,
    bookingsInCurrentWindow: bookingsInWindow,
    slotsLeftOnCurrentUpi: slotsLeftOnUpi,
    totalAccountsInPool: accounts.length
  };
};

// ==========================================
// PUBLIC ENDPOINTS
// ==========================================

// 1. GET /api/event - Get event details and live 50-couple rate status
router.get('/event', async (req, res) => {
  try {
    const setting = await getOrCreateEventSetting();
    const registeredCount = await Registration.countDocuments({ status: { $ne: 'rejected' } });
    const { activeTier, slotsLeft } = calculateActiveTier(registeredCount, setting.tiers);
    const activePayment = resolveActiveUpi(setting, registeredCount);

    const totalCapacity = setting.totalCoupleCapacity || 500;
    const isSoldOut = registeredCount >= totalCapacity;

    res.json({
      success: true,
      event: {
        title: setting.title,
        subtitle: setting.subtitle,
        dateGujarati: setting.dateGujarati,
        dateIso: setting.dateIso,
        time: setting.time,
        venue: setting.venue,
        venueAddress: setting.venueAddress,
        speaker: setting.speaker,
        speakerTitle: setting.speakerTitle,
        speakerBio: setting.speakerBio || 'Vedic Prenatal Science Guide & Inspirational Speaker',
        speakerPhoto: setting.speakerPhoto || '',
        supportPhone: setting.supportPhone || '+91 96384 84545',
        supportWhatsapp: setting.supportWhatsapp || '919638484545',
        venueMapUrl: mapUrlFor(setting),
        instagramMain: setting.instagramMain || '@divinegarbhsanskar',
        instagramDoctor: setting.instagramDoctor || '',
        isRegistrationOpen: setting.isRegistrationOpen !== false,
        registrationClosedNotice: setting.registrationClosedNotice || 'દિલગીર છીએ, રજીસ્ટ્રેશન હાલ પૂર્ણ થયેલ છે.',
        passNotice: setting.passNotice || 'કૃપા કરીને સમયસર પહોંચવું. ગેટ પર ડિજિટલ પાસ QR કોડ બતાવવો ફરજિયાત છે.',
        totalCapacity
      },
      payment: {
        upiId: activePayment.upiId,
        payeeName: activePayment.payeeName,
        customQrImage: activePayment.customQrImage || '',
        useCustomQr: Boolean(activePayment.useCustomQr),
        autoRotate: setting.autoRotateUpi !== false,
        accountIndex: activePayment.accountIndex,
        slotsLeftOnCurrentUpi: activePayment.slotsLeftOnCurrentUpi,
        bookingsInCurrentWindow: activePayment.bookingsInCurrentWindow,
        rollingThreshold: activePayment.rollingThreshold,
        totalAccountsInPool: activePayment.totalAccountsInPool
      },
      liveRates: {
        registeredCount,
        totalCapacity,
        isSoldOut,
        activeTier,
        currentPrice: activeTier.price,
        originalPrice: setting.originalPrice ?? 900,
        offerBadge: setting.offerBadge || 'Limited Time Offer • 33% OFF',
        slotsLeftInTier: Math.max(0, slotsLeft),
        totalSpotsRemaining: Math.max(0, totalCapacity - registeredCount),
        tiers: setting.tiers.map(t => ({
          ...t.toObject(),
          isCurrent: t.tierNumber === activeTier.tierNumber,
          isCompleted: registeredCount >= t.maxCouple
        }))
      }
    });
  } catch (err) {
    console.error('[API /event] Error:', err);
    res.status(500).json({ error: 'ઇવેન્ટ વિગતો લાવવામાં ભૂલ આવી.' });
  }
});

// 2a. POST /api/register-draft - Save couple details at Step 1 (or resume existing no-screenshot draft by phone)
router.post('/register-draft', upload.fields([
  { name: 'couplePhoto', maxCount: 1 }
]), async (req, res) => {
  try {
    const { husbandName, wifeName, surname, phoneNumber } = req.body;

    if (!husbandName || !wifeName || !surname || !phoneNumber) {
      return res.status(400).json({ error: 'પતિનું નામ, પત્નીનું નામ, અટક અને મોબાઇલ નંબર જરૂરી છે.' });
    }

    const cleanPhone = normalizeIndianPhone(phoneNumber);
    if (cleanPhone.length !== 10) {
      return res.status(400).json({ error: 'કૃપા કરીને માન્ય ૧૦ આંકડાનો મોબાઇલ નંબર દાખલ કરો.' });
    }

    const couplePhotoFile = req.files && req.files['couplePhoto'] ? req.files['couplePhoto'][0] : null;
    const setting = await getOrCreateEventSetting();

    // Check if phone already has an active registration
    const existingByPhone = await Registration.findOne({
      phoneNumber: cleanPhone,
      status: { $ne: 'rejected' }
    });

    if (existingByPhone) {
      const hasScreenshot = Boolean(existingByPhone.paymentScreenshot && existingByPhone.paymentScreenshot.trim().length > 0);
      if (hasScreenshot) {
        return res.status(409).json({
          error: `આ મોબાઇલ નંબર (${cleanPhone}) પર પહેલેથી જ રજીસ્ટ્રેશન અને પેમેન્ટ (${existingByPhone.inquiryId}) સબમિટ થયેલ છે. કૃપા કરીને ઉપર "સ્ટેટસ" બટનથી તમારો પાસ તપાસો.`,
          duplicateInquiryId: existingByPhone.inquiryId
        });
      }

      // Resume existing draft that has NO payment screenshot yet
      existingByPhone.husbandName = husbandName.trim();
      existingByPhone.wifeName = wifeName.trim();
      existingByPhone.surname = surname.trim();

      if (couplePhotoFile) {
        try {
          const compressedCouplePhotoBuffer = await sharp(couplePhotoFile.buffer, { failOn: 'none' })
            .rotate()
            .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();
          existingByPhone.couplePhoto = `data:image/jpeg;base64,${compressedCouplePhotoBuffer.toString('base64')}`;
          setCachedImage(`photo_${existingByPhone.inquiryId}`, compressedCouplePhotoBuffer);
        } catch (imgErr) {
          console.warn('[Register-Draft] Photo update warning:', imgErr.message);
        }
      }

      await existingByPhone.save();
      console.log(`[Register-Draft] Resumed no-screenshot entry: ${existingByPhone.inquiryId} (${cleanPhone})`);

      return res.status(200).json({
        success: true,
        resumed: true,
        data: {
          inquiryId: existingByPhone.inquiryId,
          tier: existingByPhone.tier,
          amount: existingByPhone.amount,
          status: existingByPhone.status
        }
      });
    }

    if (!couplePhotoFile) {
      return res.status(400).json({ error: 'કપલ ફોટો (Couple Photo) અપલોડ કરવો ફરજિયાત છે.' });
    }

    const registeredCount = await Registration.countDocuments({ status: { $ne: 'rejected' } });
    if (registeredCount >= setting.totalCoupleCapacity) {
      return res.status(400).json({ error: 'દિલગીર છીએ, આ ઇવેન્ટના તમામ કપલ સ્લોટ બુક થઈ ચૂક્યા છે!' });
    }

    let compressedCouplePhotoBuffer;
    try {
      compressedCouplePhotoBuffer = await sharp(couplePhotoFile.buffer, { failOn: 'none' })
        .rotate()
        .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
    } catch (imgErr) {
      console.warn('[Register-Draft] Couple photo sharp fallback:', imgErr.message);
      compressedCouplePhotoBuffer = couplePhotoFile.buffer;
    }
    const coupleMime = compressedCouplePhotoBuffer === couplePhotoFile.buffer ? (couplePhotoFile.mimetype || 'image/jpeg') : 'image/jpeg';
    const couplePhotoBase64 = `data:${coupleMime};base64,${compressedCouplePhotoBuffer.toString('base64')}`;

    const { activeTier } = calculateActiveTier(registeredCount, setting.tiers);
    const nextSeq = await getNextInquiryNumber();
    const inquiryId = `CPL-${nextSeq}`;

    setCachedImage(`photo_${inquiryId}`, compressedCouplePhotoBuffer);

    const registration = await Registration.create({
      inquiryId,
      husbandName: husbandName.trim(),
      wifeName: wifeName.trim(),
      surname: surname.trim(),
      phoneNumber: cleanPhone,
      couplePhoto: couplePhotoBase64,
      paymentScreenshot: '',
      utr: '',
      payeeNameFromReceipt: 'No Screenshot Uploaded',
      tier: activeTier.tierNumber,
      tierName: activeTier.name,
      amount: activeTier.price,
      status: 'pending',
      ocrWarning: 'પેમેન્ટ સ્ક્રીનશોટ અપલોડ થયેલ નથી (Payment Pending)'
    });

    console.log(`[Register-Draft] Saved Step 1 pending entry: ${inquiryId} - ${husbandName} & ${wifeName} ${surname} (${cleanPhone})`);

    res.status(201).json({
      success: true,
      resumed: false,
      data: {
        inquiryId: registration.inquiryId,
        tier: registration.tier,
        amount: registration.amount,
        status: registration.status
      }
    });
  } catch (err) {
    console.error('[API /register-draft] Error:', err);
    res.status(500).json({ error: 'વિગતો સેવ કરવામાં સર્વર એરર આવી: ' + err.message });
  }
});

// 2b. POST /api/register - Attach payment screenshot to draft or create complete registration
router.post('/register', upload.fields([
  { name: 'couplePhoto', maxCount: 1 },
  { name: 'paymentScreenshot', maxCount: 1 }
]), async (req, res) => {
  try {
    const { husbandName, wifeName, surname, phoneNumber } = req.body;

    if (!husbandName || !wifeName || !surname || !phoneNumber) {
      return res.status(400).json({ error: 'પતિનું નામ, પત્નીનું નામ, અટક અને મોબાઇલ નંબર જરૂરી છે.' });
    }

    const cleanPhone = normalizeIndianPhone(phoneNumber);
    if (cleanPhone.length !== 10) {
      return res.status(400).json({ error: 'કૃપા કરીને માન્ય ૧૦ આંકડાનો મોબાઇલ નંબર દાખલ કરો.' });
    }

    // Check existing active registration for the same mobile number
    const existingByPhone = await Registration.findOne({
      phoneNumber: cleanPhone,
      status: { $ne: 'rejected' }
    });

    const hasExistingScreenshot = Boolean(existingByPhone?.paymentScreenshot && existingByPhone.paymentScreenshot.trim().length > 0);
    if (existingByPhone && hasExistingScreenshot) {
      return res.status(409).json({
        error: `આ મોબાઇલ નંબર (${cleanPhone}) પર પહેલેથી જ રજીસ્ટ્રેશન (${existingByPhone.inquiryId}) થયેલ છે. કૃપા કરીને ઉપર "સ્ટેટસ" બટનથી તમારો પાસ તપાસો.`,
        duplicateInquiryId: existingByPhone.inquiryId
      });
    }

    // Check files
    const couplePhotoFile = req.files && req.files['couplePhoto'] ? req.files['couplePhoto'][0] : null;
    const paymentFile = req.files && req.files['paymentScreenshot'] ? req.files['paymentScreenshot'][0] : null;

    if (!couplePhotoFile && !existingByPhone?.couplePhoto) {
      return res.status(400).json({ error: 'કપલ ફોટો (Couple Photo) અપલોડ કરવો ફરજિયાત છે.' });
    }
    if (!paymentFile) {
      return res.status(400).json({ error: 'પેમેન્ટનો સક્સેસ સ્ક્રીનશોટ (Receipt) અપલોડ કરવો ફરજિયાત છે.' });
    }

    // Check capacity (only if creating a brand new record)
    const setting = await getOrCreateEventSetting();
    const registeredCount = await Registration.countDocuments({ status: { $ne: 'rejected' } });
    if (!existingByPhone && registeredCount >= setting.totalCoupleCapacity) {
      return res.status(400).json({ error: 'દિલગીર છીએ, આ ઇવેન્ટના તમામ ૨૫૦ કપલના સ્લોટ બુક થઈ ચૂક્યા છે!' });
    }

    // 1. Fast QR-only check on payment screenshot (flags for admin instead of blocking paying users)
    const qrCheck = await checkQrCodeOnly(paymentFile.buffer);

    // 2. Compress and prepare images for direct reliable storage in MongoDB
    let couplePhotoBase64 = existingByPhone?.couplePhoto || '';
    let compressedCouplePhotoBuffer = null;
    if (couplePhotoFile) {
      try {
        compressedCouplePhotoBuffer = await sharp(couplePhotoFile.buffer, { failOn: 'none' })
          .rotate()
          .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();
        couplePhotoBase64 = `data:image/jpeg;base64,${compressedCouplePhotoBuffer.toString('base64')}`;
      } catch (imgErr) {
        console.warn('[Register] Couple photo sharp fallback:', imgErr.message);
        if (!couplePhotoBase64) {
          compressedCouplePhotoBuffer = couplePhotoFile.buffer;
          couplePhotoBase64 = `data:${couplePhotoFile.mimetype || 'image/jpeg'};base64,${couplePhotoFile.buffer.toString('base64')}`;
        }
      }
    }

    let compressedPaymentBuffer;
    let paymentMime = 'image/jpeg';
    try {
      compressedPaymentBuffer = await sharp(paymentFile.buffer, { failOn: 'none' })
        .rotate()
        .resize({ width: 1000, height: 1400, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
    } catch (payImgErr) {
      console.warn('[Register] Payment screenshot sharp fallback (storing raw):', payImgErr.message);
      compressedPaymentBuffer = paymentFile.buffer;
      paymentMime = paymentFile.mimetype || 'image/jpeg';
    }
    const paymentScreenshotBase64 = `data:${paymentMime};base64,${compressedPaymentBuffer.toString('base64')}`;

    let registration;
    let inquiryId;

    if (existingByPhone) {
      // Attach payment screenshot to the existing Step 1 draft
      inquiryId = existingByPhone.inquiryId;
      existingByPhone.husbandName = husbandName.trim();
      existingByPhone.wifeName = wifeName.trim();
      existingByPhone.surname = surname.trim();
      existingByPhone.couplePhoto = couplePhotoBase64;
      existingByPhone.paymentScreenshot = paymentScreenshotBase64;
      existingByPhone.payeeNameFromReceipt = 'Checking...';
      existingByPhone.ocrWarning = qrCheck.hasUpiQr ? qrCheck.warning : '';
      existingByPhone.status = 'pending';
      registration = await existingByPhone.save();
    } else {
      const { activeTier } = calculateActiveTier(registeredCount, setting.tiers);
      const nextSeq = await getNextInquiryNumber();
      inquiryId = `CPL-${nextSeq}`;

      registration = await Registration.create({
        inquiryId,
        husbandName: husbandName.trim(),
        wifeName: wifeName.trim(),
        surname: surname.trim(),
        phoneNumber: cleanPhone,
        couplePhoto: couplePhotoBase64,
        paymentScreenshot: paymentScreenshotBase64,
        utr: '',
        payeeNameFromReceipt: 'Checking...',
        tier: activeTier.tierNumber,
        tierName: activeTier.name,
        amount: activeTier.price,
        status: 'pending',
        ocrWarning: qrCheck.hasUpiQr ? qrCheck.warning : ''
      });
    }

    if (compressedCouplePhotoBuffer) {
      setCachedImage(`photo_${inquiryId}`, compressedCouplePhotoBuffer);
    }
    setCachedImage(`receipt_${inquiryId}`, compressedPaymentBuffer);

    // 6. Run Tesseract OCR in background so user never gets timeout errors
    setImmediate(async () => {
      try {
        const ocrResult = await validatePaymentScreenshot(compressedPaymentBuffer);
        let warning = ocrResult.ocrWarning || '';
        if (ocrResult.utr) {
          const dup = await Registration.findOne({
            utr: ocrResult.utr,
            inquiryId: { $ne: inquiryId },
            status: { $ne: 'rejected' }
          }).select('inquiryId').lean();
          if (dup) {
            warning = `⚠️ સમાન UTR (${ocrResult.utr}) અગાઉ ${dup.inquiryId} માં જોવા મળેલ છે — કૃપા કરીને મેન્યુઅલી તપાસો.`;
          }
        }
        await Registration.updateOne(
          { inquiryId },
          {
            $set: {
              utr: ocrResult.utr || '',
              payeeNameFromReceipt: ocrResult.payeeName || 'Not detected',
              ocrWarning: warning
            }
          }
        );
      } catch (bgErr) {
        console.warn(`[Register] Background OCR failed for ${inquiryId}:`, bgErr.message);
      }
    });

    console.log(`[Register] Successfully registered couple: ${inquiryId} - ${husbandName} & ${wifeName} ${surname} at ₹${registration.amount}`);

    res.status(201).json({
      success: true,
      message: 'તમારું રજીસ્ટ્રેશન સફળતાપૂર્વક સબમિટ થઈ ગયું છે. વેરિફિકેશન પછી પાસ ઉપલબ્ધ થશે.',
      data: {
        inquiryId: registration.inquiryId,
        husbandName: registration.husbandName,
        wifeName: registration.wifeName,
        surname: registration.surname,
        tier: registration.tier,
        amount: registration.amount,
        status: registration.status,
        createdAt: registration.createdAt
      }
    });

  } catch (err) {
    console.error('[API /register] Error:', err);
    res.status(500).json({ error: 'રજીસ્ટ્રેશન કરવામાં સર્વર એરર આવી: ' + err.message });
  }
});

// 3. GET /api/status/:inquiryId - Public Status Check & Digital Pass Lookup
const DEFAULT_MAP_URL = 'https://www.google.com/maps/search/?api=1&query=Jamna+Baa+Bhavan+Surat';
const mapUrlFor = (setting) => {
  const url = String(setting?.venueMapUrl || '').trim();
  return !url || url === 'https://maps.google.com' ? DEFAULT_MAP_URL : url;
};

// Clean invitation photo position values sent by the couple or the admin
const cleanInvite = (body = {}) => {
  const num = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    zoom: Math.round(num(body.zoom, 1, 3, 1) * 1000) / 1000,
    offsetX: Math.round(num(body.offsetX, -1, 1, 0) * 1000) / 1000,
    offsetY: Math.round(num(body.offsetY, -1, 1, 0) * 1000) / 1000
  };
};

// POST /api/invitation/:inquiryId/adjust - The couple saves their own photo position
router.post('/invitation/:inquiryId/adjust', async (req, res) => {
  try {
    const cleanId = String(req.params.inquiryId || '').trim().toUpperCase();
    const registration = await Registration.findOne({ inquiryId: cleanId }).select('inquiryId status invite couplePhoto');
    if (!registration) return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    if (registration.status === 'rejected') return res.status(403).json({ error: 'આ રજીસ્ટ્રેશન માન્ય નથી.' });
    if (!registration.couplePhoto) return res.status(400).json({ error: 'પહેલાં કપલ ફોટો અપલોડ કરો.' });
    if (registration.invite?.locked) {
      return res.status(409).json({ error: 'ટીમે તમારો ફોટો ફાઇનલ સેટ કરી દીધો છે. ફેરફાર માટે ટીમનો સંપર્ક કરો.', invite: registration.invite });
    }
    const values = cleanInvite(req.body);
    await Registration.updateOne(
      { inquiryId: cleanId },
      { $set: { 'invite.zoom': values.zoom, 'invite.offsetX': values.offsetX, 'invite.offsetY': values.offsetY, 'invite.adjusted': true, 'invite.updatedBy': 'couple', 'invite.updatedAt': new Date() } },
      { timestamps: false }
    );
    res.json({ success: true, message: 'ફોટોની જગ્યા સેવ થઈ ગઈ.', invite: { ...values, adjusted: true, locked: false, updatedBy: 'couple' } });
  } catch (err) {
    console.error('[API POST /invitation/adjust] Error:', err);
    res.status(500).json({ error: 'સેવ કરવામાં ભૂલ આવી.' });
  }
});

router.get('/status/:inquiryId', async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const query = inquiryId.trim();
    const safeQuery = escapeRegex(query);
    const normalizedPhone = normalizeIndianPhone(query);

    const orConditions = [{ inquiryId: new RegExp(`^${safeQuery}$`, 'i') }, { phoneNumber: query }];
    if (normalizedPhone && normalizedPhone.length === 10) {
      orConditions.push({ phoneNumber: normalizedPhone });
    }

    const registration = await Registration.findOne({ $or: orConditions });

    if (!registration) {
      return res.status(404).json({ error: 'ઇન્ક્વાયરી આઈડી અથવા મોબાઇલ નંબર મળ્યો નથી.' });
    }

    const setting = await getOrCreateEventSetting();

    res.json({
      success: true,
      data: {
        inquiryId: registration.inquiryId,
        husbandName: registration.husbandName,
        wifeName: registration.wifeName,
        surname: registration.surname,
        phoneNumber: registration.phoneNumber,
        couplePhoto: registration.couplePhoto,
        status: registration.status,
        rejectionReason: registration.rejectionReason,
        tier: registration.tier,
        tierName: registration.tierName,
        amount: registration.amount,
        attendance: registration.attendance,
        createdAt: registration.createdAt,
        invite: registration.invite || {},
        event: {
          title: setting.title,
          subtitle: setting.subtitle,
          dateGujarati: setting.dateGujarati,
          time: setting.time,
          venue: setting.venue,
          venueMapUrl: mapUrlFor(setting),
          speaker: setting.speaker,
          instagramMain: setting.instagramMain || '@divinegarbhsanskar',
          instagramDoctor: setting.instagramDoctor || ''
        }
      }
    });
  } catch (err) {
    console.error('[API /status] Error:', err);
    res.status(500).json({ error: 'સ્ટેટસ તપાસવામાં ભૂલ આવી.' });
  }
});

// ==========================================
// ADMIN & GATE SCANNER ENDPOINTS
// ==========================================

router.post('/auth/login', (req, res) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ error: 'પાસવર્ડ જરૂરી છે.' });
  }
  const cleanPass = password.trim();

  if (cleanPass === SUPER_ADMIN_PASSWORD) {
    return res.json({ success: true, role: 'superadmin', message: 'સુપર એડમિન લૉગિન સફળ.' });
  }
  if (cleanPass === ADMIN_PASSWORD) {
    return res.json({ success: true, role: 'admin', message: 'એડમિન લૉગિન સફળ.' });
  }
  return res.status(401).json({ error: 'ખોટો પાસવર્ડ! કૃપા કરીને સાચો પાસવર્ડ નાખો.' });
});

// 5. GET /api/admin/registrations - List all registrations with ultra-fast facet stats & projection
router.get('/admin/registrations', requireAdmin, async (req, res) => {
  try {
    const { status, search, includeImages } = req.query;
    const filter = {};

    if (status && status !== 'all') {
      if (status === 'flagged') {
        filter.isFlaggedFake = true;
      } else if (status === 'manual') {
        filter.isManualEntry = true;
      } else if (status === 'no-photo') {
        filter.status = { $ne: 'rejected' };
        filter.$or = [{ couplePhoto: '' }, { couplePhoto: { $exists: false } }, { couplePhoto: null }];
      } else if (status === 'no-receipt') {
        filter.status = 'pending';
        filter.$and = [
          {
            $or: [
              { paymentScreenshot: '' },
              { paymentScreenshot: { $exists: false } },
              { paymentScreenshot: null }
            ]
          }
        ];
      } else {
        filter.status = status;
      }
    }

    if (search) {
      const q = escapeRegex(search.trim());
      filter.$or = [
        { inquiryId: new RegExp(q, 'i') },
        { husbandName: new RegExp(q, 'i') },
        { wifeName: new RegExp(q, 'i') },
        { surname: new RegExp(q, 'i') },
        { phoneNumber: new RegExp(q, 'i') },
        { utr: new RegExp(q, 'i') },
        { adminNotes: new RegExp(q, 'i') }
      ];
    }

    // High performance projection:
    // Compute accurate hasPhoto/hasReceipt booleans in DB while excluding heavy base64 strings
    const listPipeline = [
      { $match: filter },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          hasPhoto: { $gt: [{ $strLenCP: { $ifNull: ['$couplePhoto', ''] } }, 0] },
          hasReceipt: { $gt: [{ $strLenCP: { $ifNull: ['$paymentScreenshot', ''] } }, 0] }
        }
      }
    ];
    if (includeImages !== 'true') {
      listPipeline.push({ $project: { paymentScreenshot: 0, couplePhoto: 0 } });
    }

    // Run registrations query, stats aggregation, and duplicate detection in PARALLEL
    const [rawRegistrations, [statsAgg], duplicateUtrsAgg, duplicatePhonesAgg] = await Promise.all([
      Registration.aggregate(listPipeline),
      Registration.aggregate([
        {
          $facet: {
            counts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            checkedIn: [{ $match: { 'attendance.checkedIn': true } }, { $count: 'count' }],
            revenue: [{ $match: { status: 'approved' } }, { $group: { _id: null, totalRevenue: { $sum: '$amount' } } }],
            flaggedFake: [{ $match: { isFlaggedFake: true } }, { $count: 'count' }],
            manualEntries: [{ $match: { isManualEntry: true } }, { $count: 'count' }],
            noReceipt: [
              {
                $match: {
                  status: 'pending',
                  $or: [
                    { paymentScreenshot: '' },
                    { paymentScreenshot: { $exists: false } },
                    { paymentScreenshot: null }
                  ]
                }
              },
              { $count: 'count' }
            ],
            noPhoto: [
              { $match: { status: { $ne: 'rejected' }, $or: [{ couplePhoto: '' }, { couplePhoto: { $exists: false } }, { couplePhoto: null }] } },
              { $count: 'count' }
            ],
            total: [{ $count: 'count' }]
          }
        }
      ]),
      Registration.aggregate([
        { $match: { utr: { $exists: true, $ne: '' } } },
        { $group: { _id: '$utr', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } }
      ]),
      Registration.aggregate([
        { $group: { _id: '$phoneNumber', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } }
      ])
    ]);

    const duplicateUtrSet = new Set(duplicateUtrsAgg.map(d => d._id));
    const duplicatePhoneSet = new Set(duplicatePhonesAgg.map(d => d._id));
    const activeAuth = (req.headers['authorization'] || req.headers['x-admin-password'] || '').replace(/^Bearer\s+/i, '').trim();

    const registrations = rawRegistrations.map((r) => ({
      ...r,
      couplePhoto: r.couplePhoto || (r.hasPhoto ? `/api/admin/registrations/${r.inquiryId}/photo?auth=${encodeURIComponent(activeAuth)}&v=${new Date(r.updatedAt || 0).getTime()}` : ''),
      receiptUrl: r.hasReceipt ? `/api/admin/registrations/${r.inquiryId}/receipt?auth=${encodeURIComponent(activeAuth)}&v=${new Date(r.updatedAt || 0).getTime()}` : '',
      hasReceipt: Boolean(r.hasReceipt),
      hasPhoto: Boolean(r.hasPhoto),
      isDuplicateUtr: Boolean(r.utr && duplicateUtrSet.has(r.utr)),
      isDuplicatePhone: Boolean(r.phoneNumber && duplicatePhoneSet.has(r.phoneNumber))
    }));

    // Parse stats
    let totalCount = 0;
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;

    if (statsAgg?.counts) {
      for (const item of statsAgg.counts) {
        if (item._id === 'approved') approvedCount = item.count;
        else if (item._id === 'pending') pendingCount = item.count;
        else if (item._id === 'rejected') rejectedCount = item.count;
      }
    }
    totalCount = statsAgg?.total?.[0]?.count || (approvedCount + pendingCount + rejectedCount);
    const checkedInCount = statsAgg?.checkedIn?.[0]?.count || 0;
    const totalRevenue = statsAgg?.revenue?.[0]?.totalRevenue || 0;
    const flaggedCount = statsAgg?.flaggedFake?.[0]?.count || 0;
    const manualCount = statsAgg?.manualEntries?.[0]?.count || 0;
    const noReceiptCount = statsAgg?.noReceipt?.[0]?.count || 0;
    const noPhotoCount = statsAgg?.noPhoto?.[0]?.count || 0;

    res.json({
      success: true,
      stats: {
        total: totalCount,
        approved: approvedCount,
        pending: pendingCount,
        noReceipt: noReceiptCount,
        noPhoto: noPhotoCount,
        rejected: rejectedCount,
        checkedIn: checkedInCount,
        flagged: flaggedCount,
        manual: manualCount,
        totalRevenue
      },
      registrations
    });
  } catch (err) {
    console.error('[API /admin/registrations] Error:', err);
    res.status(500).json({ error: 'રજીસ્ટ્રેશન લિસ્ટ લાવવામાં ભૂલ આવી.' });
  }
});

// 5b. GET /api/admin/registrations/:inquiryId - On-Demand Single Registration Inspection (Full Details & Receipt)
router.get('/admin/registrations/:inquiryId', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const cleanId = inquiryId.trim();
    const registration = await Registration.findOne({
      $or: [
        { inquiryId: cleanId },
        { inquiryId: cleanId.toUpperCase() }
      ]
    }).lean();

    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }

    // Check duplicates
    let isDuplicateUtr = false;
    let isDuplicatePhone = false;
    if (registration.utr) {
      const uCount = await Registration.countDocuments({ utr: registration.utr });
      isDuplicateUtr = uCount > 1;
    }
    if (registration.phoneNumber) {
      const pCount = await Registration.countDocuments({ phoneNumber: registration.phoneNumber });
      isDuplicatePhone = pCount > 1;
    }

    const activeAuth = (req.headers['authorization'] || req.headers['x-admin-password'] || '').replace(/^Bearer\s+/i, '').trim();

    res.json({
      success: true,
      registration: {
        ...registration,
        isDuplicateUtr,
        isDuplicatePhone,
        receiptUrl: `/api/admin/registrations/${registration.inquiryId}/receipt?auth=${encodeURIComponent(activeAuth)}&v=${new Date(registration.updatedAt || 0).getTime()}`,
        photoUrl: `/api/admin/registrations/${registration.inquiryId}/photo?auth=${encodeURIComponent(activeAuth)}&v=${new Date(registration.updatedAt || 0).getTime()}`
      }
    });
  } catch (err) {
    console.error('[API /admin/registrations/:inquiryId] Error:', err);
    res.status(500).json({ error: 'વિગતો લાવવામાં ભૂલ આવી.' });
  }
});

// 5c. GET /api/admin/registrations/:inquiryId/photo - Dedicated Cached Binary Image Stream
router.get('/admin/registrations/:inquiryId/photo', async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const cleanId = inquiryId.trim().toUpperCase();
    const authHeader = (req.headers['authorization'] || req.query.auth || '').replace(/^Bearer\s+/i, '').trim();
    if (authHeader !== ADMIN_PASSWORD && authHeader !== SUPER_ADMIN_PASSWORD) {
      return res.status(401).send('Unauthorized');
    }

    const cacheKey = `photo_${cleanId}`;
    const cached = getCachedImage(cacheKey);
    if (cached) {
      if (req.headers['if-none-match'] === cached.etag) {
        return res.status(304).end();
      }
      res.set('Content-Type', cached.contentType);
      res.set('ETag', cached.etag);
      res.set('Cache-Control', 'private, max-age=604800, stale-while-revalidate=86400');
      return res.send(cached.buffer);
    }

    const reg = await Registration.findOne({ inquiryId: cleanId }).select('couplePhoto').lean();
    if (!reg || !reg.couplePhoto) {
      return res.status(404).send('Not found');
    }

    const base64Data = reg.couplePhoto.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const etag = setCachedImage(cacheKey, buffer, 'image/jpeg');

    res.set('Content-Type', 'image/jpeg');
    res.set('ETag', etag);
    res.set('Cache-Control', 'private, max-age=604800, stale-while-revalidate=86400');
    res.send(buffer);
  } catch {
    res.status(500).send('Error');
  }
});

// 5d. GET /api/admin/registrations/:inquiryId/receipt - Dedicated Cached Receipt Stream
router.get('/admin/registrations/:inquiryId/receipt', async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const cleanId = inquiryId.trim().toUpperCase();
    const authHeader = (req.headers['authorization'] || req.query.auth || '').replace(/^Bearer\s+/i, '').trim();
    if (authHeader !== ADMIN_PASSWORD && authHeader !== SUPER_ADMIN_PASSWORD) {
      return res.status(401).send('Unauthorized');
    }

    const cacheKey = `receipt_${cleanId}`;
    const cached = getCachedImage(cacheKey);
    if (cached) {
      if (req.headers['if-none-match'] === cached.etag) {
        return res.status(304).end();
      }
      res.set('Content-Type', cached.contentType);
      res.set('ETag', cached.etag);
      res.set('Cache-Control', 'private, max-age=604800, stale-while-revalidate=86400');
      return res.send(cached.buffer);
    }

    const reg = await Registration.findOne({ inquiryId: cleanId }).select('paymentScreenshot').lean();
    if (!reg || !reg.paymentScreenshot) {
      return res.status(404).send('Not found');
    }

    const base64Data = reg.paymentScreenshot.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const etag = setCachedImage(cacheKey, buffer, 'image/jpeg');

    res.set('Content-Type', 'image/jpeg');
    res.set('ETag', etag);
    res.set('Cache-Control', 'private, max-age=604800, stale-while-revalidate=86400');
    res.send(buffer);
  } catch {
    res.status(500).send('Error');
  }
});

// 5e. POST /api/admin/registrations/manual - Add Manual / Offline / VIP / Test Entry
router.post('/admin/registrations/manual', requireAdmin, upload.fields([
  { name: 'couplePhoto', maxCount: 1 },
  { name: 'paymentScreenshot', maxCount: 1 }
]), async (req, res) => {
  try {
    const {
      husbandName, wifeName, surname, phoneNumber,
      tier, amount, paymentMethod, status, adminNotes, utr, isFlaggedFake
    } = req.body;

    if (!husbandName || !wifeName || !surname || !phoneNumber) {
      return res.status(400).json({ error: 'પતિનું નામ, પત્નીનું નામ, અટક અને મોબાઇલ નંબર જરૂરી છે.' });
    }

    const cleanPhone = normalizeIndianPhone(phoneNumber);
    if (cleanPhone.length !== 10) {
      return res.status(400).json({ error: 'માન્ય ૧૦ આંકડાનો મોબાઇલ નંબર જરૂરી છે.' });
    }

    const nextSeq = await getNextInquiryNumber();
    const inquiryId = `CPL-${nextSeq}`;

    let couplePhotoBase64 = '';
    let paymentScreenshotBase64 = '';

    const couplePhotoFile = req.files && req.files['couplePhoto'] ? req.files['couplePhoto'][0] : null;
    const paymentFile = req.files && req.files['paymentScreenshot'] ? req.files['paymentScreenshot'][0] : null;

    if (couplePhotoFile) {
      const compressedCouple = await sharp(couplePhotoFile.buffer)
        .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      couplePhotoBase64 = `data:image/jpeg;base64,${compressedCouple.toString('base64')}`;
      setCachedImage(`photo_${inquiryId}`, compressedCouple);
    }

    if (paymentFile) {
      const compressedPayment = await sharp(paymentFile.buffer)
        .resize({ width: 1000, height: 1400, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      paymentScreenshotBase64 = `data:image/jpeg;base64,${compressedPayment.toString('base64')}`;
      setCachedImage(`receipt_${inquiryId}`, compressedPayment);
    }

    const setting = await getOrCreateEventSetting();
    const activeTierNumber = Number(tier) || 1;
    const tierConfig = setting.tiers?.find(t => t.tierNumber === activeTierNumber) || setting.tiers?.[0];

    const isFake = isFlaggedFake === 'true' || isFlaggedFake === true;
    const entryStatus = isFake ? 'rejected' : (status || 'approved');

    const registration = await Registration.create({
      inquiryId,
      husbandName: husbandName.trim(),
      wifeName: wifeName.trim(),
      surname: surname.trim(),
      phoneNumber: cleanPhone,
      couplePhoto: couplePhotoBase64,
      paymentScreenshot: paymentScreenshotBase64,
      utr: utr ? utr.trim() : '',
      payeeNameFromReceipt: paymentMethod || 'Manual Admin Entry',
      tier: tierConfig?.tierNumber || 1,
      tierName: tierConfig?.name || 'Manual Registration',
      amount: amount !== undefined ? Number(amount) : (tierConfig?.price || 600),
      paymentMethod: paymentMethod || 'CASH',
      isManualEntry: true,
      isFlaggedFake: isFake,
      fakeReason: isFake ? 'મેન્યુઅલ ટેસ્ટ / ફેક એન્ટ્રી તરીકે માર્ક કરેલ' : '',
      status: entryStatus,
      adminNotes: adminNotes ? adminNotes.trim() : 'Manual entry created by Admin'
    });

    res.status(201).json({
      success: true,
      message: `નવું રજીસ્ટ્રેશન ${inquiryId} સફળતાપૂર્વક ઉમેરાયું!`,
      data: registration
    });
  } catch (err) {
    console.error('[API /manual] Error:', err);
    res.status(500).json({ error: 'મેન્યુઅલ એન્ટ્રી ઉમેરવામાં ભૂલ આવી: ' + err.message });
  }
});

// 5f. POST /api/admin/registrations/:inquiryId/flag-fake - Flag as Fake / Fraud
router.post('/admin/registrations/:inquiryId/flag-fake', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const { reason, isFake } = req.body;
    const flagVal = isFake !== undefined ? Boolean(isFake) : true;

    const registration = await Registration.findOneAndUpdate(
      { inquiryId },
      { 
        isFlaggedFake: flagVal,
        fakeReason: flagVal ? (reason || 'શંકાસ્પદ / ફેક એન્ટ્રી ફ્લેગ થયેલ છે.') : '',
        status: flagVal ? 'rejected' : 'pending',
        rejectionReason: flagVal ? (reason || 'શંકાસ્પદ / ફેક એન્ટ્રી ફ્લેગ થયેલ છે.') : ''
      },
      { new: true }
    );

    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }

    res.json({
      success: true,
      message: flagVal ? `ઇન્ક્વાયરી ${inquiryId} ફેક/ફ્રોડ તરીકે ફ્લેગ કરી રિજેક્ટ કરવામાં આવી.` : `ઇન્ક્વાયરી ${inquiryId} અન-ફ્લેગ કરવામાં આવી.`,
      data: registration
    });
  } catch (err) {
    console.error('[API /flag-fake] Error:', err);
    res.status(500).json({ error: 'ફેક ફ્લેગ કરવામાં ભૂલ આવી.' });
  }
});

// 5g. POST /api/admin/registrations/:inquiryId/notes - Update Admin Audit Notes
router.post('/admin/registrations/:inquiryId/notes', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const { notes } = req.body;
    const registration = await Registration.findOneAndUpdate(
      { inquiryId },
      { adminNotes: notes || '' },
      { new: true }
    );
    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }
    res.json({ success: true, message: 'નોટ્સ સાચવવામાં આવી.', data: registration });
  } catch (err) {
    res.status(500).json({ error: 'નોટ્સ અપડેટ કરવામાં ભૂલ આવી.' });
  }
});

// 5h. PUT /api/admin/registrations/:inquiryId - Edit details, replace couple photo / payment screenshot
router.put('/admin/registrations/:inquiryId', requireAdmin, upload.fields([
  { name: 'couplePhoto', maxCount: 1 },
  { name: 'paymentScreenshot', maxCount: 1 }
]), async (req, res) => {
  try {
    const cleanId = String(req.params.inquiryId || '').trim().toUpperCase();
    const registration = await Registration.findOne({ inquiryId: cleanId });
    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }

    const { husbandName, wifeName, surname, phoneNumber, utr, removeCouplePhoto } = req.body || {};
    const changes = [];

    const setText = (field, value, label) => {
      if (value === undefined) return null;
      const trimmed = String(value).trim();
      if (trimmed === (registration[field] || '')) return null;
      if (!trimmed && field !== 'utr') return `${label} ખાલી ન હોઈ શકે.`;
      registration[field] = trimmed;
      changes.push(label);
      return null;
    };

    const textError =
      setText('husbandName', husbandName, 'પતિનું નામ') ||
      setText('wifeName', wifeName, 'પત્નીનું નામ') ||
      setText('surname', surname, 'અટક') ||
      setText('utr', utr, 'UTR');
    if (textError) return res.status(400).json({ error: textError });

    if (phoneNumber !== undefined) {
      const cleanPhone = normalizeIndianPhone(phoneNumber);
      if (cleanPhone.length !== 10) {
        return res.status(400).json({ error: 'માન્ય ૧૦ આંકડાનો મોબાઇલ નંબર જરૂરી છે.' });
      }
      if (cleanPhone !== registration.phoneNumber) {
        registration.phoneNumber = cleanPhone;
        changes.push('મોબાઇલ');
      }
    }

    if (req.body?.amount !== undefined && req.body.amount !== '') {
      const amt = Number(req.body.amount);
      if (!Number.isFinite(amt) || amt < 0 || amt > 100000) {
        return res.status(400).json({ error: 'રકમ ૦ થી ૧,૦૦,૦૦૦ વચ્ચે હોવી જોઈએ.' });
      }
      const rounded = Math.round(amt);
      if (rounded !== registration.amount) {
        changes.push(`રકમ ₹${registration.amount} → ₹${rounded}`);
        registration.amount = rounded;
      }
    }

    if (req.body?.paymentMethod !== undefined && req.body.paymentMethod !== '') {
      const method = String(req.body.paymentMethod).trim().toUpperCase();
      const allowed = ['UPI', 'CASH', 'DIRECT_TRANSFER', 'VIP', 'COMPLIMENTARY'];
      if (!allowed.includes(method)) {
        return res.status(400).json({ error: 'પેમેન્ટ મોડ માન્ય નથી.' });
      }
      if (method !== registration.paymentMethod) {
        changes.push(`પેમેન્ટ મોડ ${registration.paymentMethod || '-'} → ${method}`);
        registration.paymentMethod = method;
      }
    }

    const couplePhotoFile = req.files?.couplePhoto?.[0] || null;
    const paymentFile = req.files?.paymentScreenshot?.[0] || null;

    const toJpeg = async (file, width, height) => {
      if (!file.mimetype || !file.mimetype.startsWith('image/')) {
        throw Object.assign(new Error('ફક્ત ફોટો (image) ફાઇલ જ અપલોડ કરો.'), { status: 400 });
      }
      try {
        return await sharp(file.buffer, { failOn: 'none' })
          .rotate()
          .resize({ width, height, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 82 })
          .toBuffer();
      } catch {
        throw Object.assign(new Error('આ ફોટો વાંચી શકાયો નહીં. JPG અથવા PNG ફોટો અપલોડ કરો.'), { status: 400 });
      }
    };

    if (couplePhotoFile) {
      const buf = await toJpeg(couplePhotoFile, 1200, 1200);
      registration.couplePhoto = `data:image/jpeg;base64,${buf.toString('base64')}`;
      changes.push('કપલ ફોટો');
      // New photo: the old invitation position no longer fits it
      registration.invite = { zoom: 1, offsetX: 0, offsetY: 0, adjusted: false, locked: false, updatedBy: '', updatedAt: null };
    } else if (removeCouplePhoto === 'true' && registration.couplePhoto) {
      registration.couplePhoto = '';
      changes.push('કપલ ફોટો દૂર કર્યો');
    }

    if (paymentFile) {
      const buf = await toJpeg(paymentFile, 1000, 1400);
      registration.paymentScreenshot = `data:image/jpeg;base64,${buf.toString('base64')}`;
      changes.push('પેમેન્ટ સ્ક્રીનશોટ');
    }

    if (changes.length === 0) {
      return res.json({ success: true, message: 'કોઈ ફેરફાર નથી.', data: { inquiryId: registration.inquiryId } });
    }

    const stamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const auditLine = `[${stamp}] ${req.userRole} edit: ${changes.join(', ')}`;
    registration.adminNotes = registration.adminNotes ? `${registration.adminNotes}\n${auditLine}` : auditLine;

    await registration.save();
    invalidateImageCache(registration.inquiryId);

    res.json({
      success: true,
      message: `ઇન્ક્વાયરી ${registration.inquiryId} અપડેટ થઈ: ${changes.join(', ')}`,
      data: { inquiryId: registration.inquiryId, changes }
    });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    console.error('[API PUT /admin/registrations] Error:', err);
    res.status(500).json({ error: 'અપડેટ કરવામાં ભૂલ આવી.' });
  }
});

// 5h2. PUT /api/admin/registrations/:inquiryId/invite - Admin sets the invitation photo position (final = locked)
router.put('/admin/registrations/:inquiryId/invite', requireAdmin, async (req, res) => {
  try {
    const cleanId = String(req.params.inquiryId || '').trim().toUpperCase();
    const values = cleanInvite(req.body);
    const locked = req.body?.locked === undefined ? true : Boolean(req.body.locked);
    const result = await Registration.updateOne(
      { inquiryId: cleanId },
      { $set: { 'invite.zoom': values.zoom, 'invite.offsetX': values.offsetX, 'invite.offsetY': values.offsetY, 'invite.adjusted': true, 'invite.locked': locked, 'invite.updatedBy': req.userRole || 'admin', 'invite.updatedAt': new Date() } },
      { timestamps: false }
    );
    if (!result.matchedCount) return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    invalidateImageCache(cleanId);
    res.json({ success: true, message: locked ? 'ઇન્વિટેશન ફોટો ફાઇનલ સેવ થયો.' : 'ઇન્વિટેશન ફોટો સેવ થયો (કપલ બદલી શકશે).', invite: { ...values, adjusted: true, locked, updatedBy: req.userRole || 'admin' } });
  } catch (err) {
    console.error('[API PUT /admin/registrations/invite] Error:', err);
    res.status(500).json({ error: 'સેવ કરવામાં ભૂલ આવી.' });
  }
});

// 5i. PUT /api/admin/registrations/:inquiryId/frame - Save photo position under the print frame
router.put('/admin/registrations/:inquiryId/frame', requireAdmin, async (req, res) => {
  try {
    const cleanId = String(req.params.inquiryId || '').trim().toUpperCase();
    const clamp = (value, min, max, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const zoom = clamp(req.body?.zoom, 0.5, 3, 1);
    const offsetX = clamp(req.body?.offsetX, -1000, 1000, 0);
    const offsetY = clamp(req.body?.offsetY, -1000, 1000, 0);
    const rawRotate = Number(req.body?.rotate);
    const rotate = Number.isFinite(rawRotate) ? ((Math.round(rawRotate / 90) * 90) % 360 + 360) % 360 : 0;
    const adjusted = zoom !== 1 || offsetX !== 0 || offsetY !== 0 || rotate !== 0;

    // timestamps:false keeps updatedAt (and so the photo cache version) unchanged
    const result = await Registration.updateOne(
      { inquiryId: cleanId },
      { $set: { 'frame.zoom': zoom, 'frame.offsetX': offsetX, 'frame.offsetY': offsetY, 'frame.rotate': rotate, 'frame.adjusted': adjusted } },
      { timestamps: false }
    );
    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }
    res.json({ success: true, data: { inquiryId: cleanId, frame: { zoom, offsetX, offsetY, rotate, adjusted } } });
  } catch (err) {
    console.error('[API PUT /frame] Error:', err);
    res.status(500).json({ error: 'ફ્રેમ સેટિંગ સેવ કરવામાં ભૂલ આવી.' });
  }
});

// 5j. POST /api/admin/frames/mark-exported - Mark framed photos as printed (exported) or back to not printed
router.post('/admin/frames/mark-exported', requireAdmin, async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? [...new Set(req.body.ids.map((id) => String(id).trim().toUpperCase()).filter(Boolean))].slice(0, 1000)
      : [];
    if (ids.length === 0) {
      return res.status(400).json({ error: 'કોઈ ઇન્ક્વાયરી પસંદ કરી નથી.' });
    }
    const exported = req.body?.exported !== false;
    const update = exported
      ? { $set: { 'frame.exportedAt': new Date() }, $inc: { 'frame.exportCount': 1 } }
      : { $set: { 'frame.exportedAt': null } };
    const result = await Registration.updateMany({ inquiryId: { $in: ids } }, update, { timestamps: false });
    res.json({ success: true, data: { matched: result.matchedCount, exported } });
  } catch (err) {
    console.error('[API /frames/mark-exported] Error:', err);
    res.status(500).json({ error: 'પ્રિન્ટ સ્ટેટસ અપડેટ કરવામાં ભૂલ આવી.' });
  }
});

// 6. POST /api/admin/registrations/:inquiryId/approve - Approve registration
router.post('/admin/registrations/:inquiryId/approve', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const registration = await Registration.findOneAndUpdate(
      { inquiryId },
      { status: 'approved', rejectionReason: '', isFlaggedFake: false },
      { new: true }
    );
    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }
    res.json({
      success: true,
      message: `ઇન્ક્વાયરી ${inquiryId} સફળતાપૂર્વક એપ્રુવ થઈ ગઈ છે!`,
      data: registration
    });
  } catch (err) {
    console.error('[API /approve] Error:', err);
    res.status(500).json({ error: 'એપ્રુવ કરવામાં ભૂલ આવી.' });
  }
});

// 7. POST /api/admin/registrations/:inquiryId/reject - Reject registration
router.post('/admin/registrations/:inquiryId/reject', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    const { reason } = req.body;
    const registration = await Registration.findOneAndUpdate(
      { inquiryId },
      { status: 'rejected', rejectionReason: reason || 'પેમેન્ટ વેરિફિકેશન અમાન્ય.' },
      { new: true }
    );
    if (!registration) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }
    res.json({
      success: true,
      message: `ઇન્ક્વાયરી ${inquiryId} રિજેક્ટ કરવામાં આવી છે.`,
      data: registration
    });
  } catch (err) {
    console.error('[API /reject] Error:', err);
    res.status(500).json({ error: 'રિજેક્ટ કરવામાં ભૂલ આવી.' });
  }
});

// 8. DELETE /api/admin/registrations/:inquiryId - Delete registration
router.delete('/admin/registrations/:inquiryId', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.params;
    invalidateImageCache(inquiryId);
    const deleted = await Registration.findOneAndDelete({ inquiryId });
    if (!deleted) {
      return res.status(404).json({ error: 'રજીસ્ટ્રેશન મળ્યું નથી.' });
    }
    res.json({ success: true, message: `રજીસ્ટ્રેશન ${inquiryId} સફળતાપૂર્વક ડિલીટ થયું.` });
  } catch (err) {
    console.error('[API /delete] Error:', err);
    res.status(500).json({ error: 'ડિલીટ કરવામાં ભૂલ આવી.' });
  }
});

// 9. POST /api/admin/scanner/verify - Gate Pass Scanner
router.post('/admin/scanner/verify', requireAdmin, async (req, res) => {
  try {
    const { inquiryId } = req.body;
    if (!inquiryId) {
      return res.status(400).json({ success: false, code: 'MISSING_ID', message: 'ઇન્ક્વાયરી ID જરૂરી છે.' });
    }

    const cleanId = inquiryId.trim().toUpperCase();
    const registration = await Registration.findOne({ inquiryId: cleanId });

    if (!registration) {
      return res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        message: 'અમાન્ય પાસ! ડેટાબેઝમાં કોઈ રેકોર્ડ મળ્યો નથી.'
      });
    }

    if (registration.status !== 'approved') {
      return res.status(400).json({
        success: false,
        code: 'NOT_APPROVED',
        message: `આ પાસ માન્ય નથી! સ્ટેટસ: ${registration.status.toUpperCase()}`,
        registration: {
          inquiryId: registration.inquiryId,
          husbandName: registration.husbandName,
          wifeName: registration.wifeName,
          surname: registration.surname,
          couplePhoto: registration.couplePhoto,
          status: registration.status
        }
      });
    }

    // Check if already checked in
    if (registration.attendance && registration.attendance.checkedIn) {
      return res.status(400).json({
        success: false,
        code: 'ALREADY_CHECKED_IN',
        message: 'ચેતવણી: આ કપલ પહેલેથી જ એન્ટ્રી લઈ ચૂક્યા છે!',
        checkedInAt: registration.attendance.checkedInAt,
        registration: {
          inquiryId: registration.inquiryId,
          husbandName: registration.husbandName,
          wifeName: registration.wifeName,
          surname: registration.surname,
          couplePhoto: registration.couplePhoto
        }
      });
    }

    // Mark check-in
    registration.attendance.checkedIn = true;
    registration.attendance.checkedInAt = new Date();
    await registration.save();

    res.json({
      success: true,
      code: 'ENTRY_GRANTED',
      message: 'સ્વાગત છે! કપલ એન્ટ્રી મંજૂર.',
      registration: {
        inquiryId: registration.inquiryId,
        husbandName: registration.husbandName,
        wifeName: registration.wifeName,
        surname: registration.surname,
        couplePhoto: registration.couplePhoto,
        checkedInAt: registration.attendance.checkedInAt
      }
    });

  } catch (err) {
    console.error('[API /scanner/verify] Error:', err);
    res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'સ્કેનરમાં એરર આવી.' });
  }
});

// 10. GET /api/admin/export/csv - Export CSV of attendees
router.get('/admin/export/csv', requireAdmin, async (req, res) => {
  try {
    const registrations = await Registration.find().sort({ createdAt: 1 });

    let csv = 'Inquiry ID,Husband Name,Wife Name,Surname,Mobile Number,Tier,Amount,Status,UTR Number,Payee Name,Checked In,Checked In Time,Registration Date\n';

    registrations.forEach(r => {
      const checkedInTime = r.attendance?.checkedInAt ? new Date(r.attendance.checkedInAt).toLocaleString('en-IN') : '';
      const regDate = new Date(r.createdAt).toLocaleString('en-IN');
      const row = [
        `"${r.inquiryId}"`,
        `"${r.husbandName}"`,
        `"${r.wifeName}"`,
        `"${r.surname}"`,
        `"${r.phoneNumber}"`,
        `"${r.tierName}"`,
        r.amount,
        `"${r.status}"`,
        `"${r.utr || ''}"`,
        `"${r.payeeNameFromReceipt || ''}"`,
        r.attendance?.checkedIn ? 'YES' : 'NO',
        `"${checkedInTime}"`,
        `"${regDate}"`
      ];
      csv += row.join(',') + '\n';
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="divy-garbhyatra-registrations.csv"');
    res.send(csv);
  } catch (err) {
    console.error('[API /export/csv] Error:', err);
    res.status(500).json({ error: 'CSV એક્સપોર્ટ કરવામાં ભૂલ આવી.' });
  }
});

// 11. GET /api/admin/settings & POST /api/admin/settings
router.get('/admin/settings', requireAdmin, async (req, res) => {
  try {
    const setting = await getOrCreateEventSetting();
    res.json({ success: true, setting });
  } catch (err) {
    res.status(500).json({ error: 'સેટિંગ્સ લાવવામાં ભૂલ આવી.' });
  }
});

router.post('/admin/settings', requireAdmin, async (req, res) => {
  try {
    const {
      title, subtitle, dateGujarati, dateIso, time,
      venue, venueAddress, venueMapUrl, instagramMain, instagramDoctor,
      speaker, speakerTitle, speakerBio, speakerPhoto,
      upiId, payeeName, customQrImage, useCustomQr,
      upiAccounts, autoRotateUpi, upiRollingThreshold, activeUpiIndex,
      totalCoupleCapacity, tiers, originalPrice, offerBadge,
      supportPhone, supportWhatsapp,
      isRegistrationOpen, registrationClosedNotice, passNotice
    } = req.body;

    const setting = await getOrCreateEventSetting();

    if (title !== undefined) setting.title = title;
    if (subtitle !== undefined) setting.subtitle = subtitle;
    if (dateGujarati !== undefined) setting.dateGujarati = dateGujarati;
    if (dateIso !== undefined) setting.dateIso = dateIso;
    if (time !== undefined) setting.time = time;
    if (venue !== undefined) setting.venue = venue;
    if (venueAddress !== undefined) setting.venueAddress = venueAddress;
    if (venueMapUrl !== undefined) setting.venueMapUrl = venueMapUrl;
    if (instagramMain !== undefined) setting.instagramMain = String(instagramMain).trim();
    if (instagramDoctor !== undefined) setting.instagramDoctor = String(instagramDoctor).trim();

    if (speaker !== undefined) setting.speaker = speaker;
    if (speakerTitle !== undefined) setting.speakerTitle = speakerTitle;
    if (speakerBio !== undefined) setting.speakerBio = speakerBio;
    if (speakerPhoto !== undefined) setting.speakerPhoto = speakerPhoto;

    if (upiId !== undefined) setting.upiId = upiId.trim();
    if (payeeName !== undefined) setting.payeeName = payeeName.trim();
    if (customQrImage !== undefined) setting.customQrImage = customQrImage;
    if (useCustomQr !== undefined) setting.useCustomQr = Boolean(useCustomQr);

    if (Array.isArray(upiAccounts)) setting.upiAccounts = upiAccounts;
    if (autoRotateUpi !== undefined) setting.autoRotateUpi = Boolean(autoRotateUpi);
    if (upiRollingThreshold !== undefined) setting.upiRollingThreshold = Number(upiRollingThreshold);
    if (activeUpiIndex !== undefined) setting.activeUpiIndex = Number(activeUpiIndex);

    if (totalCoupleCapacity !== undefined) setting.totalCoupleCapacity = Number(totalCoupleCapacity);
    if (originalPrice !== undefined) setting.originalPrice = Number(originalPrice);
    if (offerBadge !== undefined) setting.offerBadge = String(offerBadge);
    if (Array.isArray(tiers) && tiers.length > 0) {
      setting.tiers = tiers;
    }
    setting.offerInitialized = true;

    if (supportPhone !== undefined) setting.supportPhone = supportPhone;
    if (supportWhatsapp !== undefined) setting.supportWhatsapp = supportWhatsapp;
    if (isRegistrationOpen !== undefined) setting.isRegistrationOpen = Boolean(isRegistrationOpen);
    if (registrationClosedNotice !== undefined) setting.registrationClosedNotice = registrationClosedNotice;
    if (passNotice !== undefined) setting.passNotice = passNotice;

    await setting.save();
    res.json({ success: true, message: 'સેટિંગ્સ સફળતાપૂર્વક અપડેટ થયા.', setting });
  } catch (err) {
    console.error('[API /admin/settings] Error:', err);
    res.status(500).json({ error: 'સેટિંગ્સ અપડેટ કરવામાં ભૂલ આવી: ' + err.message });
  }
});

// Dedicated QR Code Upload Endpoint
router.post('/admin/upload-qr', requireAdmin, upload.single('qrImage'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'કૃપા કરીને QR કોડ ઈમેજ ફાઈલ પસંદ કરો.' });
    }
    const compressed = await sharp(req.file.buffer)
      .resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    const base64Data = `data:image/jpeg;base64,${compressed.toString('base64')}`;

    const setting = await getOrCreateEventSetting();
    setting.customQrImage = base64Data;
    setting.useCustomQr = true;
    await setting.save();

    res.json({
      success: true,
      message: 'કસ્ટમ QR કોડ સફળતાપૂર્વક અપલોડ અને સેવ થઈ ગયો!',
      customQrImage: base64Data,
      useCustomQr: true
    });
  } catch (err) {
    console.error('[API /admin/upload-qr] Error:', err);
    res.status(500).json({ error: 'QR કોડ અપલોડ કરવામાં ભૂલ આવી: ' + err.message });
  }
});

// 12. POST /api/admin/reset-data - Super Admin Wipe back to Zero
router.post('/admin/reset-data', requireSuperAdmin, async (req, res) => {
  try {
    await Registration.deleteMany({});
    await Counter.findOneAndUpdate({ name: 'inquiryNumber' }, { seq: 1000 }, { upsert: true });
    res.json({ success: true, message: 'તમામ ડેટા ડિલીટ કરી ઝીરો (0) કરવામાં આવ્યો છે.' });
  } catch (err) {
    res.status(500).json({ error: 'ડેટા રીસેટ કરવામાં ભૂલ આવી.' });
  }
});

export default router;
