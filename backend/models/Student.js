const mongoose = require('mongoose');

const StudentSchema = new mongoose.Schema({
  studentId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  institutionCode: {
    type: String,
    required: true,
    ref: 'Institution'
  },
  faculty: {
    type: String,
    required: true
  },
  graduated: {
    type: Boolean,
    default: false
  },
  gender: {
    type: String,
    enum: ['male', 'female', 'other'],
    default: 'other'
  },
  yearOfGraduation: {
    type: Number
  },
  grades: {
    type: Map,
    of: Number,
    default: {}
  }
}, { timestamps: true });

module.exports = mongoose.model('Student', StudentSchema);
