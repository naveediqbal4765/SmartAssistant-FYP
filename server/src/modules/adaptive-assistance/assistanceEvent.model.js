// Module: Adaptive Assistance | Lightweight usage telemetry for insights & adaptation
const mongoose = require('mongoose');

const EVENT_TYPES = [
  'voice_command',
  'voice_unrecognized',
  'object_identified',
  'gesture',
  'screen_read',
  'adaptation_applied',
  'settings_changed'
];

const AssistanceEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    type: { type: String, enum: EVENT_TYPES, required: true },
    // Short label only (e.g. command name, object label). No images or raw audio are stored.
    label: { type: String, default: '', maxlength: 120 },
    detail: { type: String, default: '', maxlength: 300 },
    path: { type: String, default: '', maxlength: 160 },
    createdAt: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

AssistanceEventSchema.index({ userId: 1, createdAt: -1 });
// Keep usage telemetry for 30 days only.
AssistanceEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

module.exports = mongoose.model('AssistanceEvent', AssistanceEventSchema);
module.exports.EVENT_TYPES = EVENT_TYPES;
