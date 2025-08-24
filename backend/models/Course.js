const mongoose = require('mongoose');

const CourseSchema = new mongoose.Schema({
  courseCode: {
    type: String,
    required: true,
    trim: true
  },
  name: {
    type: String,
    required: true,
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
  description: {
    type: String,
    default: ''
  },
  credits: {
    type: Number,
    default: 3
  }
}, { timestamps: true });

module.exports = mongoose.model('Course', CourseSchema);
