require('dotenv').config();
const mongoose = require('mongoose');
const Institution = require('./models/Institution');
const Student = require('./models/Student');
const Course = require('./models/Course');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/edupredict';

async function seedData() {
  try {
    await mongoose.connect(MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });

    console.log('✅ Connected to MongoDB. Seeding data...');

    // 1. حذف البيانات القديمة
    await Institution.deleteMany();
    await Student.deleteMany();
    await Course.deleteMany();

    // 2. إضافة مؤسسة
    const telHai = await Institution.create({
      code: 'TH',
      name: 'Tel-Hai College',
      languages: ['he', 'ar', 'en'],
      location: 'Israel'
    });

    // 3. إضافة كورسات
    const courses = await Course.insertMany([
      {
        courseCode: 'DS101',
        name: 'Data Structures',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        credits: 4
      },
      {
        courseCode: 'ALG202',
        name: 'Algorithms',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        credits: 4
      },
      {
        courseCode: 'ML301',
        name: 'Machine Learning',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        credits: 3
      }
    ]);

    // 4. إضافة طلاب خريجين (لتدريب KNN)
    await Student.insertMany([
      {
        studentId: 'S1001',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        graduated: true,
        gender: 'male',
        yearOfGraduation: 2022,
        grades: {
          DS101: 85,
          ALG202: 88,
          ML301: 82
        }
      },
      {
        studentId: 'S1002',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        graduated: true,
        gender: 'female',
        yearOfGraduation: 2021,
        grades: {
          DS101: 75,
          ALG202: 80,
          ML301: 78
        }
      },
      {
        studentId: 'S1003',
        institutionCode: 'TH',
        faculty: 'Computer Science',
        graduated: true,
        gender: 'male',
        yearOfGraduation: 2023,
        grades: {
          DS101: 92,
          ALG202: 90,
          ML301: 89
        }
      }
    ]);

    // 5. طالب غير خريج (سيتم توقع علامته)
    await Student.create({
      studentId: 'S2001',
      institutionCode: 'TH',
      faculty: 'Computer Science',
      graduated: false,
      gender: 'male',
      grades: {
        DS101: 85,
        ALG202: 87
      }
    });

    console.log('🌱 Data seeded successfully!');
    process.exit();
  } catch (err) {
    console.error('❌ Error seeding data:', err.message);
    process.exit(1);
  }
}

seedData();
