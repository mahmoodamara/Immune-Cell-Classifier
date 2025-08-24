const Student = require('../models/Student');
const Prediction = require('../models/Prediction');
const { predictGrade } = require('../utils/knn');

exports.predict = async (req, res) => {
  try {
    const { studentId, targetCourse, k = 5 } = req.body;

    const student = await Student.findOne({ studentId });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    const others = await Student.find({
      institutionCode: student.institutionCode,
      graduated: true,
      studentId: { $ne: studentId }
    });

    const result = predictGrade(
      Object.fromEntries(student.grades),
      others.map(s => ({ studentId: s.studentId, grades: Object.fromEntries(s.grades) })),
      targetCourse,
      k
    );

    if (!result.predictedGrade) {
      return res.status(404).json({ error: 'No similar students found' });
    }

    const prediction = await Prediction.create({
      studentId,
      institutionCode: student.institutionCode,
      targetCourse,
      predictedGrade: result.predictedGrade,
      matchedStudents: result.matchedStudents,
      knnParameters: { k, similarity: 'cosine' }
    });

    res.json(prediction);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getAllPredictions = async (req, res) => {
  try {
    const predictions = await Prediction.find().sort({ createdAt: -1 });
    res.json(predictions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
