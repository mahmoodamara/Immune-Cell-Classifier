// seedInstitutions.js
const mongoose = require("mongoose");
const Institution = require("./models/Institution");

mongoose.connect("mongodb://localhost:27017/edupredict")
  .then(async () => {
    await Institution.deleteMany({}); // حذف السابق

    await Institution.insertMany([
      {
        code: "TH",
        name: "Tel-Hai College",
        location: "Israel",
        languages: ["he", "en", "ar"],
        faculties: ["Computer Science", "Psychology", "Biology"]
      },
      {
        code: "HU",
        name: "Hebrew University",
        location: "Jerusalem",
        languages: ["he", "en"],
        faculties: ["Law", "Economics", "Computer Science", "Medicine"]
      }
    ]);

    console.log("✅ Institutions seeded");
    process.exit();
  })
  .catch(err => console.error("❌ Error seeding institutions", err));
