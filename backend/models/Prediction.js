const mongoose = require('mongoose');

const PredictionSchema = new mongoose.Schema({
  studentId: {
    type: String,
    required: true,
    ref: 'Student'
  },
  institutionCode: {
    type: String,
    required: true,
    ref: 'Institution'
  },
  targetCourse: {
    type: String,
    required: true
  },
  predictedGrade: {
    type: Number,
    required: true
  },
  knnParameters: {
    k: { type: Number, default: 5 },
    similarity: { type: String, default: 'cosine' }
  },
  matchedStudents: [{
    studentId: String,
    grade: Number,
    similarity: Number
  }],
  dateRequested: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

module.exports = mongoose.model('Prediction', PredictionSchema);
