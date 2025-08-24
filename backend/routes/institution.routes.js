const express = require('express');
const router = express.Router();
const Institution = require('../models/Institution'); // ✅ مهم

const institutionController = require('../controllers/institution.controller');

router.post('/', institutionController.createInstitution);
router.get('/:code/faculties', async (req, res) => {
    try {
      const inst = await Institution.findOne({ code: req.params.code });
      if (!inst) return res.status(404).json({ error: 'Institution not found' });
      res.json(inst.faculties || []);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

router.get('/', institutionController.getAllInstitutions);

module.exports = router;
