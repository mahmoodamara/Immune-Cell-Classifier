const express = require('express');
const router = express.Router();
const studentController = require('../controllers/student.controller');

router.post('/', studentController.createStudent);
router.get('/:studentId', studentController.getStudentById);
router.get('/institution/:institutionCode', studentController.getStudentsByInstitution);

module.exports = router;
