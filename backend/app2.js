const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs').promises;
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());

// MongoDB connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/immune-classifier', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

// Enhanced User Schema with roles
const UserSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { 
    type: String, 
    enum: ['doctor', 'researcher', 'patient'], 
    default: 'doctor' 
  },
  profile: {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    title: { type: String }, // Dr., Prof., etc.
    specialization: { type: String }, // for doctors
    institution: { type: String }, // for researchers
    licenseNumber: { type: String }, // for doctors
    phone: { type: String },
    avatar: { type: String }
  },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date }
});

// Patient Schema
const PatientSchema = new mongoose.Schema({
  // Basic Information
  patientId: { type: String, unique: true, required: true }, // Custom patient ID
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  email: { type: String },
  phone: { type: String },
  
  // Demographics
  dateOfBirth: { type: Date, required: true },
  gender: { type: String, enum: ['male', 'female', 'other'], required: true },
  bloodType: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
  
  // Address
  address: {
    street: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    country: { type: String, default: 'Israel' }
  },
  
  // Medical Information
  medicalHistory: [{
    condition: { type: String },
    diagnosisDate: { type: Date },
    status: { type: String, enum: ['active', 'resolved', 'chronic'] },
    notes: { type: String }
  }],
  
  allergies: [{ 
    allergen: { type: String },
    severity: { type: String, enum: ['mild', 'moderate', 'severe'] },
    reaction: { type: String }
  }],
  
  medications: [{
    name: { type: String },
    dosage: { type: String },
    frequency: { type: String },
    startDate: { type: Date },
    endDate: { type: Date },
    prescribedBy: { type: String }
  }],
  
  // Emergency Contact
  emergencyContact: {
    name: { type: String },
    relationship: { type: String },
    phone: { type: String },
    email: { type: String }
  },
  
  // Metadata
  assignedDoctors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  assignedResearchers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  isActive: { type: Boolean, default: true },
  tags: [{ type: String }], // for categorization
  notes: { type: String },
  
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Enhanced Analysis Schema
const AnalysisSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
  fileName: { type: String, required: true },
  originalFileName: { type: String, required: true },
  fileSize: { type: Number },
  
  // Analysis Details
  analysisType: { type: String, default: 'immune_classification' },
  date: { type: Date, default: Date.now },
  result: { type: Object, required: true },
  summary: { type: String, required: true },
  
  // Clinical Context
  clinicalNotes: { type: String },
  symptoms: [{ type: String }],
  diagnosis: { type: String },
  treatment: { type: String },
  followUpRequired: { type: Boolean, default: false },
  followUpDate: { type: Date },
  
  // Quality Metrics
  confidence: { type: Number, min: 0, max: 1 },
  qualityScore: { type: Number, min: 0, max: 100 },
  
  // Metadata
  isReviewed: { type: Boolean, default: false },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewDate: { type: Date },
  reviewNotes: { type: String },
  
  tags: [{ type: String }],
  status: { type: String, enum: ['pending', 'completed', 'reviewed', 'flagged'], default: 'completed' }
});

// Create indexes for better performance
PatientSchema.index({ patientId: 1 });
PatientSchema.index({ 'assignedDoctors': 1 });
PatientSchema.index({ 'assignedResearchers': 1 });
AnalysisSchema.index({ patientId: 1, date: -1 });

const User = mongoose.model('User', UserSchema);
const Patient = mongoose.model('Patient', PatientSchema);
const Analysis = mongoose.model('Analysis', AnalysisSchema);

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files allowed'), false);
    }
  },
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
});

// Ensure uploads directory exists
const ensureUploadsDir = async () => {
  try {
    await fs.access('uploads');
  } catch {
    await fs.mkdir('uploads');
  }
};

// JWT middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key', (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid token' });
    }
    req.user = user;
    next();
  });
};

// Role-based authorization middleware
const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
};

// Generate unique patient ID
const generatePatientId = async () => {
  const prefix = 'P';
  const year = new Date().getFullYear().toString().slice(-2);
  
  // Find the highest existing patient ID for this year
  const lastPatient = await Patient.findOne({
    patientId: new RegExp(`^${prefix}${year}`)
  }).sort({ patientId: -1 });
  
  let nextNumber = 1;
  if (lastPatient) {
    const lastNumber = parseInt(lastPatient.patientId.slice(3));
    nextNumber = lastNumber + 1;
  }
  
  return `${prefix}${year}${nextNumber.toString().padStart(4, '0')}`;
};

// Helper function to run Python prediction
const runPythonPrediction = (filePath) => {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, 'ml', 'predict.py');

    console.log("📁 Running Python script at:", scriptPath);
    console.log("📄 Using file path:", filePath);

    const pythonProcess = spawn('C:\\Python313\\python.exe', [scriptPath, filePath], {
      shell: false
    });

    let output = '';
    let error = '';

    pythonProcess.stdout.on('data', (data) => {
      output += data.toString();
    });

    pythonProcess.stderr.on('data', (data) => {
      error += data.toString();
      console.error('⚠️ stderr:', data.toString());
    });

    pythonProcess.on('close', async (code) => {
      if (code === 0) {
        try {
          console.log('✅ Python output:', output);
          const result = JSON.parse(output);

          // Save result to JSON file
          const jsonPath = filePath.replace(/\.csv$/, '.json');
          await fs.writeFile(jsonPath, JSON.stringify(result, null, 2), 'utf-8');
          console.log(`📁 Prediction saved to: ${jsonPath}`);

          resolve(result);
        } catch (parseError) {
          console.error('❌ JSON parse error:', parseError.message);
          console.error('🔵 Raw Output:', output);
          reject(new Error('❌ Failed to parse prediction result'));
        }
      } else {
        console.error('❌ Python script exited with code:', code);
        reject(new Error(`❌ Python script failed:\n${error}`));
      }
    });
  });
};

// Generate medical insights based on immune cell distribution
const generateMedicalInsights = (result) => {
  const insights = [];
  
  // Check for high CD8+ T cell activity
  if (result['CD8+ T cells'] > 25) {
    insights.push('Elevated CD8+ T cell levels suggest active cytotoxic immune response');
  }
  
  // Check macrophage balance
  const m1 = result['Macrophages M1'] || 0;
  const m2 = result['Macrophages M2'] || 0;
  if (m1 > m2 * 1.5) {
    insights.push('M1 macrophage dominance indicates pro-inflammatory environment');
  } else if (m2 > m1 * 1.5) {
    insights.push('M2 macrophage dominance suggests tissue repair and anti-inflammatory state');
  }
  
  // Check NK cell activity
  if (result['NK cells'] > 8) {
    insights.push('High NK cell presence indicates strong innate immune surveillance');
  }
  
  // Check B cell levels
  if (result['B cells'] > 15) {
    insights.push('Elevated B cell population suggests active humoral immune response');
  }
  
  // Check neutrophil levels
  if (result['Neutrophils'] > 10) {
    insights.push('High neutrophil count may indicate acute inflammatory response');
  }
  
  if (insights.length === 0) {
    insights.push('Immune cell distribution appears within normal ranges');
  }
  
  return insights.join('. ') + '.';
};

// AUTHENTICATION ROUTES

app.post('/api/register', async (req, res) => {
  try {
    const { email, password, role = 'doctor', profile } = req.body;
    
    // Validate required fields
    if (!profile?.firstName || !profile?.lastName) {
      return res.status(400).json({ error: 'First name and last name are required' });
    }
    
    // Check if user exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }
    
    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Create user
    const user = new User({
      email,
      password: hashedPassword,
      role,
      profile
    });
    
    await user.save();
    
    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.json({ 
      success: true, 
      token, 
      user: { 
        id: user._id, 
        email: user.email, 
        role: user.role,
        profile: user.profile 
      } 
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // Find user
    const user = await User.findOne({ email, isActive: true });
    if (!user) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    // Check password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    // Update last login
    user.lastLogin = new Date();
    await user.save();
    
    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email, role: user.role },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.json({ 
      success: true, 
      token, 
      user: { 
        id: user._id, 
        email: user.email, 
        role: user.role,
        profile: user.profile 
      } 
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// PATIENT MANAGEMENT ROUTES

// Create new patient
app.post('/api/patients', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const patientData = req.body;
    
    // Generate unique patient ID
    const patientId = await generatePatientId();
    
    // Create patient
    const patient = new Patient({
      ...patientData,
      patientId,
      createdBy: req.user.userId,
      assignedDoctors: req.user.role === 'doctor' ? [req.user.userId] : [],
      assignedResearchers: req.user.role === 'researcher' ? [req.user.userId] : []
    });
    
    await patient.save();
    await patient.populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email');
    
    res.json({ success: true, patient });
  } catch (error) {
    console.error('Patient creation error:', error);
    res.status(500).json({ error: 'Failed to create patient' });
  }
});

// Get all patients (with pagination and filtering)
app.get('/api/patients', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const { page = 1, limit = 20, search, gender, ageMin, ageMax } = req.query;
    
    // Build query based on user role
    let query = {};
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    // Add search filters
    if (search) {
      query.$or = [
        { firstName: new RegExp(search, 'i') },
        { lastName: new RegExp(search, 'i') },
        { patientId: new RegExp(search, 'i') },
        { email: new RegExp(search, 'i') }
      ];
    }
    
    if (gender) {
      query.gender = gender;
    }
    
    // Age filtering
    if (ageMin || ageMax) {
      const today = new Date();
      if (ageMax) {
        const minBirthDate = new Date(today.getFullYear() - ageMax - 1, today.getMonth(), today.getDate());
        query.dateOfBirth = { $gte: minBirthDate };
      }
      if (ageMin) {
        const maxBirthDate = new Date(today.getFullYear() - ageMin, today.getMonth(), today.getDate());
        query.dateOfBirth = { ...query.dateOfBirth, $lte: maxBirthDate };
      }
    }
    
    const patients = await Patient.find(query)
      .populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec();
    
    const total = await Patient.countDocuments(query);
    
    res.json({
      patients,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('Patients fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch patients' });
  }
});

// Get specific patient
app.get('/api/patients/:id', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const query = { _id: req.params.id };
    
    // Role-based access control
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patient = await Patient.findOne(query)
      .populate('assignedDoctors assignedResearchers createdBy', 'profile.firstName profile.lastName email role');
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    // Get patient's analysis history
    const analyses = await Analysis.find({ patientId: patient._id })
      .populate('userId', 'profile.firstName profile.lastName')
      .sort({ date: -1 })
      .limit(10);
    
    res.json({ patient, analyses });
  } catch (error) {
    console.error('Patient fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch patient' });
  }
});

// Update patient
app.put('/api/patients/:id', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const query = { _id: req.params.id };
    
    // Role-based access control
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patient = await Patient.findOneAndUpdate(
      query,
      { ...req.body, updatedAt: new Date() },
      { new: true }
    ).populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email');
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    res.json({ success: true, patient });
  } catch (error) {
    console.error('Patient update error:', error);
    res.status(500).json({ error: 'Failed to update patient' });
  }
});

// Assign doctor/researcher to patient
app.post('/api/patients/:id/assign', authenticateToken, requireRole(['doctor']), async (req, res) => {
  try {
    const { userId, role } = req.body;
    
    const patient = await Patient.findOne({
      _id: req.params.id,
      assignedDoctors: req.user.userId
    });
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    const fieldName = role === 'doctor' ? 'assignedDoctors' : 'assignedResearchers';
    
    if (!patient[fieldName].includes(userId)) {
      patient[fieldName].push(userId);
      await patient.save();
    }
    
    await patient.populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email');
    
    res.json({ success: true, patient });
  } catch (error) {
    console.error('Assignment error:', error);
    res.status(500).json({ error: 'Failed to assign user' });
  }
});

// ENHANCED PREDICTION ROUTE

app.post('/api/predict', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { patientId, clinicalNotes, symptoms, diagnosis, treatment } = req.body;
    
    if (!patientId) {
      return res.status(400).json({ error: 'Patient ID is required' });
    }

    // Verify patient access
    const query = { _id: patientId };
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patient = await Patient.findOne(query);
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found or access denied' });
    }

    const filePath = path.resolve(req.file.path);

    try {
      // Run Python prediction
      const predictionResult = await runPythonPrediction(filePath);

      // Generate medical insights
      const summary = generateMedicalInsights(predictionResult);

      // Save analysis to database
      const analysis = new Analysis({
        userId: req.user.userId,
        patientId: patient._id,
        fileName: req.file.filename,
        originalFileName: req.file.originalname,
        fileSize: req.file.size,
        result: predictionResult,
        summary: summary,
        clinicalNotes,
        symptoms: symptoms ? symptoms.split(',').map(s => s.trim()) : [],
        diagnosis,
        treatment
      });

      await analysis.save();

      res.json({
        success: true,
        result: predictionResult,
        summary: summary,
        fileName: req.file.originalname,
        date: analysis.date,
        analysisId: analysis._id,
        patient: {
          id: patient._id,
          name: `${patient.firstName} ${patient.lastName}`,
          patientId: patient.patientId
        }
      });

    } catch (predictionError) {
      console.error('Prediction error:', predictionError);
      res.status(500).json({ error: 'Prediction failed' });
    }

  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'File upload failed' });
  }
});

// ENHANCED HISTORY AND ANALYSIS ROUTES

app.get('/api/history', authenticateToken, async (req, res) => {
  try {
    const { patientId, page = 1, limit = 20 } = req.query;
    
    let query = { userId: req.user.userId };
    
    if (patientId) {
      // Verify patient access
      const patientQuery = { _id: patientId };
      if (req.user.role === 'doctor') {
        patientQuery.assignedDoctors = req.user.userId;
      } else if (req.user.role === 'researcher') {
        patientQuery.assignedResearchers = req.user.userId;
      }
      
      const patient = await Patient.findOne(patientQuery);
      if (!patient) {
        return res.status(404).json({ error: 'Patient not found' });
      }
      
      query.patientId = patientId;
    }
    
    const analyses = await Analysis.find(query)
      .populate('patientId', 'firstName lastName patientId')
      .sort({ date: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);
    
    const total = await Analysis.countDocuments(query);
    
    res.json({
      analyses,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('History fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

app.get('/api/analysis/:id', authenticateToken, async (req, res) => {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user.userId
    }).populate('patientId userId', 'firstName lastName patientId profile.firstName profile.lastName');
    
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis not found' });
    }
    
    res.json(analysis);
  } catch (error) {
    console.error('Analysis fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch analysis' });
  }
});

// DASHBOARD AND STATISTICS

app.get('/api/dashboard', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const userRole = req.user.role;
    
    // Build patient query based on role
    let patientQuery = {};
    if (userRole === 'doctor') {
      patientQuery.assignedDoctors = userId;
    } else if (userRole === 'researcher') {
      patientQuery.assignedResearchers = userId;
    }
    
    // Get statistics
    const [totalPatients, recentAnalyses, totalAnalyses] = await Promise.all([
      Patient.countDocuments(patientQuery),
      Analysis.find({ userId }).sort({ date: -1 }).limit(5).populate('patientId', 'firstName lastName patientId'),
      Analysis.countDocuments({ userId })
    ]);
    
    res.json({
      statistics: {
        totalPatients,
        totalAnalyses,
        recentAnalysesCount: recentAnalyses.length
      },
      recentAnalyses
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard data' });
  }
});

// USER PROFILE ROUTES

app.get('/api/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-password');
    res.json(user);
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

app.put('/api/profile', authenticateToken, async (req, res) => {
  try {
    const { profile } = req.body;
    
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { profile },
      { new: true }
    ).select('-password');
    
    res.json({ success: true, user });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// SEARCH ROUTES

app.get('/api/search/patients', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const { q } = req.query;
    
    if (!q || q.length < 2) {
      return res.json([]);
    }
    
    let query = {
      $or: [
        { firstName: new RegExp(q, 'i') },
        { lastName: new RegExp(q, 'i') },
        { patientId: new RegExp(q, 'i') }
      ]
    };
    
    // Role-based filtering
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patients = await Patient.find(query)
      .select('firstName lastName patientId dateOfBirth gender')
      .limit(10);
    
    res.json(patients);
  } catch (error) {
    console.error('Patient search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

app.get('/api/search/users', authenticateToken, requireRole(['doctor']), async (req, res) => {
  try {
    const { q, role } = req.query;
    
    if (!q || q.length < 2) {
      return res.json([]);
    }
    
    let query = {
      $or: [
        { 'profile.firstName': new RegExp(q, 'i') },
        { 'profile.lastName': new RegExp(q, 'i') },
        { email: new RegExp(q, 'i') }
      ],
      isActive: true,
      _id: { $ne: req.user.userId } // Exclude current user
    };
    
    if (role) {
      query.role = role;
    }
    
    const users = await User.find(query)
      .select('email role profile')
      .limit(10);
    
    res.json(users);
  } catch (error) {
    console.error('User search error:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// REPORTS AND ANALYTICS

app.get('/api/reports/patient-summary/:id', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const patientId = req.params.id;
    
    // Verify patient access
    const query = { _id: patientId };
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patient = await Patient.findOne(query)
      .populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email');
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    // Get all analyses for this patient
    const analyses = await Analysis.find({ patientId })
      .populate('userId', 'profile.firstName profile.lastName')
      .sort({ date: -1 });
    
    // Calculate age
    const today = new Date();
    const birthDate = new Date(patient.dateOfBirth);
    const age = today.getFullYear() - birthDate.getFullYear() - 
                (today.setFullYear(1970) < birthDate.setFullYear(1970) ? 1 : 0);
    
    // Generate summary statistics
    const analysisStats = {
      total: analyses.length,
      lastAnalysis: analyses[0]?.date,
      firstAnalysis: analyses[analyses.length - 1]?.date,
      reviewedCount: analyses.filter(a => a.isReviewed).length,
      flaggedCount: analyses.filter(a => a.status === 'flagged').length
    };
    
    // Get trends in immune markers (if multiple analyses exist)
    let trends = {};
    if (analyses.length > 1) {
      const markers = ['CD8+ T cells', 'NK cells', 'B cells', 'Neutrophils', 'Macrophages M1', 'Macrophages M2'];
      
      markers.forEach(marker => {
        const values = analyses
          .filter(a => a.result[marker] !== undefined)
          .map(a => ({ date: a.date, value: a.result[marker] }))
          .sort((a, b) => new Date(a.date) - new Date(b.date));
        
        if (values.length > 1) {
          const latest = values[values.length - 1].value;
          const previous = values[values.length - 2].value;
          const change = ((latest - previous) / previous * 100).toFixed(1);
          
          trends[marker] = {
            current: latest,
            previous: previous,
            change: change,
            trend: change > 0 ? 'increasing' : change < 0 ? 'decreasing' : 'stable'
          };
        }
      });
    }
    
    res.json({
      patient: {
        ...patient.toObject(),
        age
      },
      analysisStats,
      trends,
      recentAnalyses: analyses.slice(0, 5)
    });
  } catch (error) {
    console.error('Patient summary error:', error);
    res.status(500).json({ error: 'Failed to generate patient summary' });
  }
});

app.get('/api/reports/analytics', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const { startDate, endDate, patientId } = req.query;
    
    // Build date filter
    let dateFilter = {};
    if (startDate || endDate) {
      dateFilter.date = {};
      if (startDate) dateFilter.date.$gte = new Date(startDate);
      if (endDate) dateFilter.date.$lte = new Date(endDate);
    }
    
    // Build patient filter based on user role
    let patientFilter = {};
    if (req.user.role === 'doctor') {
      const doctorPatients = await Patient.find({ assignedDoctors: req.user.userId }).select('_id');
      patientFilter.patientId = { $in: doctorPatients.map(p => p._id) };
    } else if (req.user.role === 'researcher') {
      const researcherPatients = await Patient.find({ assignedResearchers: req.user.userId }).select('_id');
      patientFilter.patientId = { $in: researcherPatients.map(p => p._id) };
    }
    
    if (patientId) {
      patientFilter.patientId = patientId;
    }
    
    const query = { ...dateFilter, ...patientFilter };
    
    // Get analysis data
    const analyses = await Analysis.find(query)
      .populate('patientId', 'firstName lastName patientId gender dateOfBirth')
      .sort({ date: -1 });
    
    // Calculate statistics
    const stats = {
      totalAnalyses: analyses.length,
      uniquePatients: new Set(analyses.map(a => a.patientId.toString())).size,
      averageConfidence: analyses.reduce((sum, a) => sum + (a.confidence || 0), 0) / analyses.length || 0,
      statusDistribution: {
        completed: analyses.filter(a => a.status === 'completed').length,
        reviewed: analyses.filter(a => a.status === 'reviewed').length,
        flagged: analyses.filter(a => a.status === 'flagged').length,
        pending: analyses.filter(a => a.status === 'pending').length
      }
    };
    
    // Calculate immune marker averages
    const markerAverages = {};
    const markers = ['CD8+ T cells', 'NK cells', 'B cells', 'Neutrophils', 'Macrophages M1', 'Macrophages M2'];
    
    markers.forEach(marker => {
      const values = analyses
        .map(a => a.result[marker])
        .filter(v => v !== undefined && v !== null);
      
      if (values.length > 0) {
        markerAverages[marker] = {
          average: values.reduce((sum, v) => sum + v, 0) / values.length,
          min: Math.min(...values),
          max: Math.max(...values),
          count: values.length
        };
      }
    });
    
    // Group by month for trending
    const monthlyData = {};
    analyses.forEach(analysis => {
      const month = analysis.date.toISOString().slice(0, 7); // YYYY-MM
      if (!monthlyData[month]) {
        monthlyData[month] = { count: 0, patients: new Set() };
      }
      monthlyData[month].count++;
      monthlyData[month].patients.add(analysis.patientId.toString());
    });
    
    const monthlyTrends = Object.entries(monthlyData).map(([month, data]) => ({
      month,
      analysisCount: data.count,
      uniquePatients: data.patients.size
    })).sort((a, b) => a.month.localeCompare(b.month));
    
    res.json({
      stats,
      markerAverages,
      monthlyTrends,
      recentAnalyses: analyses.slice(0, 10)
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ error: 'Failed to generate analytics' });
  }
});

// EXPORT ROUTES

app.get('/api/export/patient/:id', authenticateToken, requireRole(['doctor', 'researcher']), async (req, res) => {
  try {
    const patientId = req.params.id;
    const { format = 'json' } = req.query;
    
    // Verify patient access
    const query = { _id: patientId };
    if (req.user.role === 'doctor') {
      query.assignedDoctors = req.user.userId;
    } else if (req.user.role === 'researcher') {
      query.assignedResearchers = req.user.userId;
    }
    
    const patient = await Patient.findOne(query)
      .populate('assignedDoctors assignedResearchers', 'profile.firstName profile.lastName email');
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    const analyses = await Analysis.find({ patientId })
      .populate('userId', 'profile.firstName profile.lastName')
      .sort({ date: -1 });
    
    const exportData = {
      patient: patient.toObject(),
      analyses: analyses.map(a => a.toObject()),
      exportDate: new Date().toISOString(),
      exportedBy: {
        userId: req.user.userId,
        email: req.user.email
      }
    };
    
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename=patient_${patient.patientId}_${Date.now()}.json`);
      res.json(exportData);
    } else {
      res.status(400).json({ error: 'Unsupported export format' });
    }
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Export failed' });
  }
});

// AUDIT AND LOGGING

app.get('/api/audit/patient/:id', authenticateToken, requireRole(['doctor']), async (req, res) => {
  try {
    const patientId = req.params.id;
    
    // Verify patient access (doctors only for audit logs)
    const patient = await Patient.findOne({
      _id: patientId,
      assignedDoctors: req.user.userId
    });
    
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    
    // Get all activities for this patient
    const analyses = await Analysis.find({ patientId })
      .populate('userId reviewedBy', 'profile.firstName profile.lastName email')
      .sort({ date: -1 });
    
    const auditLog = [];
    
    // Patient creation
    auditLog.push({
      action: 'patient_created',
      date: patient.createdAt,
      user: 'System',
      details: `Patient ${patient.patientId} created`
    });
    
    // Analysis activities
    analyses.forEach(analysis => {
      auditLog.push({
        action: 'analysis_created',
        date: analysis.date,
        user: analysis.userId,
        details: `Analysis performed: ${analysis.originalFileName}`
      });
      
      if (analysis.isReviewed && analysis.reviewedBy) {
        auditLog.push({
          action: 'analysis_reviewed',
          date: analysis.reviewDate,
          user: analysis.reviewedBy,
          details: `Analysis reviewed: ${analysis.originalFileName}`
        });
      }
    });
    
    // Sort by date (most recent first)
    auditLog.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    res.json({ auditLog });
  } catch (error) {
    console.error('Audit log error:', error);
    res.status(500).json({ error: 'Failed to fetch audit log' });
  }
});

// EXISTING ROUTES (keeping backward compatibility)

app.get('/api/logout', (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    features: ['patient_management', 'role_based_access', 'analytics']
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Error:', error);
  
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large' });
    }
  }
  
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Initialize server
const startServer = async () => {
  await ensureUploadsDir();
  
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`🚀 Enhanced Immune Classifier Server running on port ${PORT}`);
    console.log(`📊 Features: Patient Management, Role-Based Access, Analytics`);
    console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
  });
};

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Start the server
startServer().catch(console.error);

module.exports = app;