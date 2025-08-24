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

// User Schema
const UserSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Analysis Schema
const AnalysisSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  fileName: { type: String, required: true },
  date: { type: Date, default: Date.now },
  result: { type: Object, required: true },
  summary: { type: String, required: true }
});

const User = mongoose.model('User', UserSchema);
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
  
            // ✅ حفظ النتيجة في ملف JSON بجانب ملف CSV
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

// Routes

// Authentication routes
app.post('/api/register', async (req, res) => {
  try {
    const { email, password } = req.body;
    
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
      password: hashedPassword
    });
    
    await user.save();
    
    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.json({ success: true, token, user: { id: user._id, email: user.email } });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // Find user
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    // Check password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }
    
    // Generate JWT
    const token = jwt.sign(
      { userId: user._id, email: user.email },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.json({ success: true, token, user: { id: user._id, email: user.email } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/logout', (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
});

// Prediction route
app.post('/api/predict', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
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
          fileName: req.file.originalname,
          result: predictionResult,
          summary: summary
        });
  
        await analysis.save();
  
        // ✅ لا تحذف الملف من uploads
        // await fs.unlink(filePath); // ❌ تم التعليق عليه
  
        res.json({
          success: true,
          result: predictionResult,
          summary: summary,
          fileName: req.file.originalname,
          date: analysis.date
        });
  
      } catch (predictionError) {
        console.error('Prediction error:', predictionError);
  
        // ❌ لا تحذف الملف حتى في حال الخطأ
        // await fs.unlink(filePath);
  
        res.status(500).json({ error: 'Prediction failed' });
      }
  
    } catch (error) {
      console.error('Upload error:', error);
      res.status(500).json({ error: 'File upload failed' });
    }
  });
  

// History route
app.get('/api/history', authenticateToken, async (req, res) => {
  try {
    const analyses = await Analysis.find({ userId: req.user.userId })
      .sort({ date: -1 })
      .select('fileName date summary')
      .limit(50);
    
    res.json(analyses);
  } catch (error) {
    console.error('History fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// Get specific analysis
app.get('/api/analysis/:id', authenticateToken, async (req, res) => {
  try {
    const analysis = await Analysis.findOne({
      _id: req.params.id,
      userId: req.user.userId
    });
    
    if (!analysis) {
      return res.status(404).json({ error: 'Analysis not found' });
    }
    
    res.json(analysis);
  } catch (error) {
    console.error('Analysis fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch analysis' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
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
    console.log(`Server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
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