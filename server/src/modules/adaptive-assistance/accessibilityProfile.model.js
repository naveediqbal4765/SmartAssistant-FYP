// Module: Adaptive Assistance | Per-user accessibility & assistive-tech profile
const mongoose = require('mongoose');

const GESTURE_ACTIONS = [
  'none',
  'back',
  'forward',
  'home',
  'scrollUp',
  'scrollDown',
  'readPage',
  'stopReading',
  'startVoice',
  'sos',
  'objectIdentifier'
];

const AccessibilityProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    display: {
      textScale: { type: Number, min: 0.9, max: 2, default: 1 },
      highContrast: { type: Boolean, default: false },
      reduceMotion: { type: Boolean, default: false },
      largeTargets: { type: Boolean, default: false },
      readableSpacing: { type: Boolean, default: false },
      strongFocus: { type: Boolean, default: true },
      grayscale: { type: Boolean, default: false }
    },
    voice: {
      enabled: { type: Boolean, default: true },
      language: { type: String, default: 'en-US' },
      speakFeedback: { type: Boolean, default: true },
      continuous: { type: Boolean, default: false }
    },
    reader: {
      enabled: { type: Boolean, default: true },
      rate: { type: Number, min: 0.5, max: 2, default: 0.95 },
      pitch: { type: Number, min: 0.5, max: 2, default: 1 },
      voiceURI: { type: String, default: '' },
      highlight: { type: Boolean, default: true },
      captions: { type: Boolean, default: true },
      haptics: { type: Boolean, default: true },
      tapToRead: { type: Boolean, default: false }
    },
    gestures: {
      enabled: { type: Boolean, default: false },
      sensitivity: { type: Number, min: 1, max: 5, default: 3 },
      mappings: {
        shake: { type: String, enum: GESTURE_ACTIONS, default: 'sos' },
        tiltLeft: { type: String, enum: GESTURE_ACTIONS, default: 'back' },
        tiltRight: { type: String, enum: GESTURE_ACTIONS, default: 'forward' },
        tiltForward: { type: String, enum: GESTURE_ACTIONS, default: 'scrollDown' },
        tiltBack: { type: String, enum: GESTURE_ACTIONS, default: 'scrollUp' },
        doubleTap: { type: String, enum: GESTURE_ACTIONS, default: 'readPage' }
      }
    },
    vision: {
      minConfidence: { type: Number, min: 0.2, max: 0.9, default: 0.5 },
      speakResults: { type: Boolean, default: true },
      announceIntervalSec: { type: Number, min: 2, max: 20, default: 4 },
      maxResults: { type: Number, min: 1, max: 10, default: 5 }
    },
    adaptive: {
      autoAdapt: { type: Boolean, default: true },
      dismissedSuggestions: { type: [String], default: [] }
    },
    // Short human notes the caregiver writes for volunteers (e.g. "Hard of hearing, speak slowly").
    assistNotes: { type: String, default: '', maxlength: 500 },
    lastUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('AccessibilityProfile', AccessibilityProfileSchema);
module.exports.GESTURE_ACTIONS = GESTURE_ACTIONS;
