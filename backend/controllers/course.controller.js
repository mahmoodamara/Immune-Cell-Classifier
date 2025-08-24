const Course = require('../models/Course');

exports.createCourse = async (req, res) => {
  try {
    const course = await Course.create(req.body);
    res.status(201).json(course);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getCoursesByInstitution = async (req, res) => {
  try {
    const { institutionCode } = req.params;
    const courses = await Course.find({ institutionCode });
    res.json(courses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
