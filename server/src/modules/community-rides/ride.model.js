const mongoose = require('mongoose');

const { Schema } = mongoose;
const point = new Schema({
  address: { type: String, required: true },
  coordinates: {
    type: { type: String, default: 'Point', enum: ['Point'] },
    coordinates: { type: [Number], required: true }
  }
}, { _id: false });

const offer = new Schema({
  volunteerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  price: { type: Number, min: 1, required: true },
  name: String,
  avatar: String,
  vehicleType: String,
  vehicleColor: String,
  plateNumber: String
});

const rideSchema = new Schema({
  seniorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  pickup: { type: point, required: true },
  destination: { type: point, required: true },
  route: { type: Schema.Types.Mixed, required: true },
  estimatedFare: { type: Number, min: 0, required: true },
  currency: { type: String, default: 'PKR' },
  status: { type: String, enum: ['searching', 'offered', 'confirmed', 'unavailable'], default: 'searching' },
  open: { type: Boolean, default: true },
  expiresAt: { type: Date, required: true },
  invitedVolunteerIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  declinedVolunteerIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  offer,
  journeyId: { type: Schema.Types.ObjectId, ref: 'TravelJourney' },
  unavailableNotifiedAt: Date
}, { timestamps: true });

rideSchema.index({ seniorId: 1, open: 1 }, { unique: true, partialFilterExpression: { open: true } });
rideSchema.index({ status: 1, expiresAt: 1 });
rideSchema.index({ status: 1, unavailableNotifiedAt: 1 });
rideSchema.index({ invitedVolunteerIds: 1, status: 1 });

module.exports = mongoose.model('CommunityRide', rideSchema);
