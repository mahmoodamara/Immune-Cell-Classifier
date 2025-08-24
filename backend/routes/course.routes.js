const express = require('express');
const router = express.Router();
const courseController = require('../controllers/course.controller');
const Course = require('../models/Course');


router.post('/', courseController.createCourse);
router.get('/:institutionCode/faculties/:faculty/courses', async (req, res) => {
    try {
      const { institutionCode, faculty } = req.params;
  
      // البحث عن الكورسات التي تطابق الجامعة والمسار
      const courses = await Course.find({ institutionCode, faculty });
      res.json(courses);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
router.get('/institution/:institutionCode', courseController.getCoursesByInstitution);


  

module.exports = router;
