const mongoose = require('mongoose');

const EmergencyIncidentSchema = new mongoose.Schema({
  seniorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  seniorName: {
    type: String,
    default: 'Senior'
  },
  source: {
    type: String,
    enum: ['manual', 'motion', 'biometric'],
    default: 'manual'
  },
  category: {
    type: String,
    enum: ['fall', 'cardiac', 'breathing', 'dizziness', 'general'],
    default: 'general',
    index: true
  },
  severity: {
    type: String,
    enum: ['moderate', 'high', 'critical'],
    default: 'high'
  },
  contextSummary: {
    type: String,
    default: ''
  },
  message: {
    type: String,
    required: true
  },
  location: {
    lat: Number,
    lng: Number
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'ACCEPTED', 'RESOLVED'],
    default: 'ACTIVE',
    index: true
  },
  proximityGate: {
    gated: { type: Boolean, default: true },
    radiusMeters: { type: Number, default: 5000 },
    nearbyVolunteerCount: { type: Number, default: 0 },
    fallbackUsed: { type: Boolean, default: false }
  },
  acceptedVolunteer: {
    id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    name: {
      type: String,
      default: null
    },
    acceptedAt: {
      type: Date,
      default: null
    }
  },
  recipients: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    role: String,
    distanceMeters: {
      type: Number,
      default: null
    },
    withinProximityGate: {
      type: Boolean,
      default: false
    }
  }],
  checklistProgress: [{
    stepId: { type: String, required: true },
    completed: { type: Boolean, default: false },
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    completedByName: { type: String, default: '' },
    completedByRole: { type: String, default: '' },
    completedAt: { type: Date, default: null }
  }],
  postIncidentReport: {
    outcome: {
      type: String,
      enum: ['resolved_safely', 'medical_attention_provided', 'hospitalized', 'false_alarm', ''],
      default: ''
    },
    notes: { type: String, default: '', maxlength: 1000 },
    followUpRequired: { type: Boolean, default: false },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedByName: { type: String, default: '' },
    resolvedByRole: { type: String, default: '' },
    resolvedAt: { type: Date, default: null }
  },
  feedback: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, default: '' },
    role: { type: String, default: '' },
    rating: { type: Number, min: 1, max: 5, required: true },
    checklistHelpful: { type: Boolean, default: true },
    audioGuidanceHelpful: { type: Boolean, default: true },
    comments: { type: String, default: '', maxlength: 600 },
    submittedAt: { type: Date, default: Date.now }
  }],
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

module.exports = mongoose.model('EmergencyIncident', EmergencyIncidentSchema);
