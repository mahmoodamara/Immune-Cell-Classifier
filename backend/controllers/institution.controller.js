const Institution = require('../models/Institution');

exports.createInstitution = async (req, res) => {
  try {
    const institution = await Institution.create(req.body);
    res.status(201).json(institution);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

exports.getAllInstitutions = async (req, res) => {
  try {
    const institutions = await Institution.find();
    res.json(institutions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
