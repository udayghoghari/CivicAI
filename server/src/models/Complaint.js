const { categories } = require('../complaintOptions');
const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema({
  reference: { type: String, unique: true, index: true },
  citizen: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  category: { type: String, enum: categories, default: 'Other' },
  predictedCategory: { type: String, default: '' },
  confidence: { type: Number, default: 0 },
  textReview: {
    state: String, impact: String, priority: String, disagreement: Boolean,
    model: String, trainedCategory: String, trainedScore: Number
  },
  city: { type: String, trim: true, default: '' },
  sector: { type: String, trim: true, default: '' },
  area: { type: String, required: true, trim: true },
  address: { type: String, default: '' },
  point: { type: new mongoose.Schema({
    lat: { type: Number, required: true, min: -85.0511, max: 85.0511 },
    lng: { type: Number, required: true, min: -180, max: 180 }
  }, { _id: false }), default: undefined },
  photoHash: { type: String, select: false },
  imageUrl: { type: String, default: '' },
  imageVerification: {
    status: { type: String, enum: ['suspected_ai', 'uncertain', 'no_strong_ai_signal', 'not_checked'], default: 'not_checked' },
    aiGeneratedScore: { type: Number, default: null },
    model: { type: String, default: '' },
    checkedAt: { type: Date, default: null },
    note: { type: String, default: '' }
  },
  imageCategory: {
    subject: String,
    secondaryCategory: { type: String, enum: categories },
    category: { type: String, default: '' },
    scene: { type: String, default: '' },
    evidence: { type: String, enum: ['clear', 'uncertain'] },
    fallback: Boolean,
    confidence: { type: Number, default: null },
    model: { type: String, default: '' },
    note: { type: String, default: '' }
  },
  publicName: String,
  publicLocality: String,
  anonymousAlias: String,
  hideIdentity: { type: Boolean, default: false },
  shareTitle: { type: Boolean, default: false },
  supporters: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  deadlineStartedAt: Date,
  dueAt: Date,
  warnedAt: Date,
  escalatedAt: Date,
  resolutionPhoto: String,
  repairReview: {
    result: String,
    model: String,
    checkedAt: Date,
    staffNote: String
  },
  resolvedAt: Date,
  confirmedAt: Date,
  manualReviewRequired: { type: Boolean, default: false },
  manualReviewReason: { type: String, default: '' },
  priority: { type: String, enum: ['Low', 'Medium', 'High'], default: 'Medium' },
  status: { type: String, enum: ['Pending', 'In Progress', 'Resolved'], default: 'Pending' },
  department: { type: String, default: 'General Services' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updates: [{ communityEvent: String, message: String, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, createdAt: { type: Date, default: Date.now } }]
}, { timestamps: true, optimisticConcurrency: true });

complaintSchema.index({ escalatedAt: 1, dueAt: 1 });

complaintSchema.pre('validate', function setReference(next) {
  if (!this.reference) this.reference = `CA-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
  next();
});

module.exports = mongoose.model('Complaint', complaintSchema);
