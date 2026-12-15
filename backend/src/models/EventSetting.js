import mongoose from 'mongoose';

const TierSchema = new mongoose.Schema({
  tierNumber: { type: Number, required: true },
  name: { type: String, required: true },
  minCouple: { type: Number, required: true },
  maxCouple: { type: Number, required: true },
  price: { type: Number, required: true }
}, { _id: false });

const UpiAccountSchema = new mongoose.Schema({
  id: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
  upiId: { type: String, required: true },
  payeeName: { type: String, required: true },
  customQrImage: { type: String, default: '' },
  limit: { type: Number, default: 50 },
  bookingsCount: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true }
}, { _id: false });

const DEFAULT_TIERS = [
  { tierNumber: 1, name: 'કપલ પ્રવેશ પાસ (Limited Time Offer)', minCouple: 1, maxCouple: 500, price: 600 }
];

const DEFAULT_PRIMARY_UPI = {
  upiId: 'jayneshshingala2005-2@okicici',
  payeeName: 'Shingala Jaynesh',
  customQrImage: '/events/divy-garbhyatra/primary-upi-qr.jpg',
  limit: 5,
  bookingsCount: 0,
  isActive: true
};

const DEFAULT_SECONDARY_UPI = {
  upiId: 'jayneshshingala2005-1@okhdfcbank',
  payeeName: 'Shingala Jaynesh',
  customQrImage: '',
  limit: 5,
  bookingsCount: 0,
  isActive: true
};

const EventSettingSchema = new mongoose.Schema({
  key: { type: String, default: 'divy-garbhyatra', unique: true },
  title: { type: String, default: 'ગર્ભયાત્રા' },
  subtitle: { type: String, default: 'Couple Seminar • The Divine Garbh Sanskar' },
  dateGujarati: { type: String, default: '19 December 2026, શનિવાર' },
  dateIso: { type: String, default: '2026-12-19' },
  time: { type: String, default: 'રાત્રે 8:30 PM થી 12:00 PM' },
  venue: { type: String, default: 'જમના બા ભવન, સુરત' },
  venueAddress: { type: String, default: 'Jamna Baa Bhavan, Surat, Gujarat' },
  venueMapUrl: { type: String, default: 'https://www.google.com/maps/search/?api=1&query=Jamna+Baa+Bhavan+Surat' },
  instagramMain: { type: String, default: '@divinegarbhsanskar' },
  instagramDoctor: { type: String, default: '' },
  speaker: { type: String, default: 'નેહલ ગઢવી' },
  speakerTitle: { type: String, default: 'Life Coach & Garbh Sanskar Expert' },
  speakerBio: { type: String, default: 'Vedic Prenatal Science Guide & Inspirational Speaker' },
  speakerPhoto: { type: String, default: '' },
  
  // Primary UPI Details
  upiId: { type: String, default: DEFAULT_PRIMARY_UPI.upiId },
  payeeName: { type: String, default: DEFAULT_PRIMARY_UPI.payeeName },
  customQrImage: { type: String, default: DEFAULT_PRIMARY_UPI.customQrImage },
  useCustomQr: { type: Boolean, default: false },

  // Multi-account UPI Auto-Rolling / Rotation Pool (avoids Google Pay velocity limit blocks)
  upiAccounts: {
    type: [UpiAccountSchema],
    default: [DEFAULT_PRIMARY_UPI, DEFAULT_SECONDARY_UPI]
  },
  autoRotateUpi: { type: Boolean, default: true },
  upiRollingThreshold: { type: Number, default: 5 }, // Auto rotate after every 5 couple registrations
  activeUpiIndex: { type: Number, default: 0 },

  totalCoupleCapacity: { type: Number, default: 500 },
  originalPrice: { type: Number, default: 900 },
  offerBadge: { type: String, default: 'Limited Time Offer • 33% OFF' },
  offerInitialized: { type: Boolean, default: false },
  tiers: {
    type: [TierSchema],
    default: DEFAULT_TIERS
  },

  supportPhone: { type: String, default: '+91 96384 84545' },
  supportWhatsapp: { type: String, default: '919638484545' },
  isRegistrationOpen: { type: Boolean, default: true },
  registrationClosedNotice: { type: String, default: 'દિલગીર છીએ, રજીસ્ટ્રેશન હાલ પૂર્ણ થયેલ છે.' },
  passNotice: { type: String, default: 'કૃપા કરીને સમયસર પહોંચવું. ગેટ પર ડિજિટલ પાસ QR કોડ બતાવવો ફરજિયાત છે.' }
}, { timestamps: true });

export const EventSetting = mongoose.model('EventSetting', EventSettingSchema);

export const getOrCreateEventSetting = async () => {
  let setting = await EventSetting.findOne({ key: 'divy-garbhyatra' });
  if (!setting) {
    setting = await EventSetting.create({
      key: 'divy-garbhyatra',
      offerInitialized: true
    });
    console.log('[EventSetting] Initialized default event settings (₹600 Limited Time Offer) for Garbhyatra');
  } else if (!setting.offerInitialized) {
    // One-time migration from ₹900 regular price -> ₹600 Limited Time Offer
    // Preserves admin edits on all subsequent requests!
    setting.originalPrice = 900;
    setting.offerBadge = 'Limited Time Offer • 33% OFF';
    setting.tiers = DEFAULT_TIERS;
    setting.useCustomQr = false;
    if (setting.totalCoupleCapacity < 500) {
      setting.totalCoupleCapacity = 500;
    }
    if (!setting.upiAccounts || setting.upiAccounts.length === 0) {
      setting.upiAccounts = [DEFAULT_PRIMARY_UPI];
    }
    setting.offerInitialized = true;
    await setting.save();
    console.log('[EventSetting] Migrated once to ₹600 Limited Time Offer (₹900 strikethrough) for Garbhyatra');
  }
  // Event renamed from "દિવ્ય ગર્ભયાત્રા" to "ગર્ભયાત્રા"
  if (setting && /^\s*દિવ્ય\s+/.test(setting.title || '')) {
    setting.title = setting.title.replace(/^\s*દિવ્ય\s+/, '');
    await setting.save();
    console.log('[EventSetting] Renamed event title to', setting.title);
  }
  return setting;
};
