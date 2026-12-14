import mongoose from 'mongoose';

const RegistrationSchema = new mongoose.Schema({
  inquiryId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    index: true
  },
  husbandName: {
    type: String,
    required: true,
    trim: true
  },
  wifeName: {
    type: String,
    required: true,
    trim: true
  },
  surname: {
    type: String,
    required: true,
    trim: true
  },
  phoneNumber: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  couplePhoto: {
    type: String,
    default: ''
  },
  paymentScreenshot: {
    type: String,
    default: ''
  },
  utr: {
    type: String,
    default: '',
    index: true
  },
  payeeNameFromReceipt: {
    type: String,
    default: 'Not detected'
  },
  tier: {
    type: Number,
    required: true,
    default: 1
  },
  tierName: {
    type: String,
    default: 'Early Access (પહેલા 50 કપલ માટે)'
  },
  amount: {
    type: Number,
    required: true,
    default: 600
  },
  paymentMethod: {
    type: String,
    enum: ['UPI', 'CASH', 'DIRECT_TRANSFER', 'VIP', 'COMPLIMENTARY'],
    default: 'UPI'
  },
  isManualEntry: {
    type: Boolean,
    default: false
  },
  isFlaggedFake: {
    type: Boolean,
    default: false,
    index: true
  },
  fakeReason: {
    type: String,
    default: ''
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true
  },
  rejectionReason: {
    type: String,
    default: ''
  },
  attendance: {
    checkedIn: { type: Boolean, default: false },
    checkedInAt: { type: Date, default: null }
  },
  adminNotes: {
    type: String,
    default: ''
  },
  ocrWarning: {
    type: String,
    default: ''
  },
  // Print photo frame: how the couple photo sits under the frame PNG, and print/export status
  frame: {
    zoom: { type: Number, default: 1 },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    rotate: { type: Number, default: 0 },
    adjusted: { type: Boolean, default: false },
    exportedAt: { type: Date, default: null },
    exportCount: { type: Number, default: 0 }
  },
  // Invitation card photo position (inside the round photo window)
  invite: {
    zoom: { type: Number, default: 1 },
    offsetX: { type: Number, default: 0 }, // fraction of the photo window width, -1..1
    offsetY: { type: Number, default: 0 }, // fraction of the photo window height, -1..1
    adjusted: { type: Boolean, default: false },
    locked: { type: Boolean, default: false }, // admin saved it as final: couple can no longer change it
    updatedBy: { type: String, default: '' },
    updatedAt: { type: Date, default: null }
  }
}, {
  timestamps: true
});

// Performance Indexes for sub-second sorting and status queries
RegistrationSchema.index({ status: 1, createdAt: -1 });
RegistrationSchema.index({ createdAt: -1 });
RegistrationSchema.index({ phoneNumber: 1, createdAt: -1 });

export const Registration = mongoose.model('Registration', RegistrationSchema);
