const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['citizen', 'staff', 'admin'], default: 'citizen' },
  department: { type: String, default: '' },
  readUpdates: { type: [mongoose.Schema.Types.ObjectId], default: [], select: false },
  areaAlerts: { type: String, enum: ['all', 'urgent', 'off'], default: 'all' },
  following: [{
    _id: false,
    report: { type: mongoose.Schema.Types.ObjectId, ref: 'Complaint', required: true },
    since: { type: Date, required: true },
  }],
  jurisdiction: [{
    _id: false,
    city: { type: String, required: true },
    area: { type: String, required: true },
    sectors: [String],
  }],
  subscriptions: [{
    _id: false,
    city: { type: String, required: true },
    area: { type: String, required: true },
    sectors: [String],
    since: Date,
  }],
  showName: { type: Boolean, default: false },
  showLocality: { type: Boolean, default: false },
  anonymousMode: { type: Boolean, default: false },
  anonymousAlias: { type: String, unique: true, sparse: true },
  phone: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, default: '' },
  area: { type: String, trim: true, default: '' },
  sector: { type: String, trim: true, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
