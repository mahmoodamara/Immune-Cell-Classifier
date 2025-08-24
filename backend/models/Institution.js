const mongoose = require('mongoose');

const InstitutionSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  languages: {
    type: [String],
    default: ['en']
  },
  location: {
    type: String,
    default: ''
  },
  faculties: {
    type: [String],           // ✅ إضافة هذا الحقل
    default: []
  }
}, { timestamps: true });

module.exports = mongoose.model('Institution', InstitutionSchema);
