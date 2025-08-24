/**
 * احسب التشابه الكوني (Cosine Similarity) بين طالبين باستخدام توزيع علاماتهم.
 * @param {Object} vecA - علامات الطالب الحالي
 * @param {Object} vecB - علامات طالب آخر
 * @returns {Number} - قيمة التشابه (بين 0 و 1)
 */
function cosineSimilarity(vecA, vecB) {
    const sharedCourses = Object.keys(vecA).filter(course => course in vecB);
    if (sharedCourses.length === 0) return 0;
  
    let dotProduct = 0;
    let magnitudeA = 0;
    let magnitudeB = 0;
  
    for (const course of sharedCourses) {
      const a = vecA[course];
      const b = vecB[course];
      dotProduct += a * b;
      magnitudeA += a ** 2;
      magnitudeB += b ** 2;
    }
  
    return dotProduct / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
  }
  
  /**
   * توقع العلامة في كورس معين باستخدام خوارزمية KNN
   * @param {Object} currentStudentGrades - علامات الطالب الحالي
   * @param {Array<Object>} otherStudents - باقي الطلاب (كل طالب فيه studentId, grades)
   * @param {String} targetCourse - الكورس المطلوب التنبؤ له
   * @param {Number} k - عدد الجيران (افتراضي 5)
   * @returns {Object} - predictedGrade و matchedStudents
   */
  function predictGrade(currentStudentGrades, otherStudents, targetCourse, k = 5) {
    const neighbors = [];
  
    for (const student of otherStudents) {
      const grade = student.grades[targetCourse];
      if (grade === undefined) continue;
  
      const similarity = cosineSimilarity(currentStudentGrades, student.grades);
      if (similarity > 0) {
        neighbors.push({
          studentId: student.studentId,
          grade,
          similarity
        });
      }
    }
  
    // ترتيب الطلاب حسب التشابه من الأعلى إلى الأقل
    neighbors.sort((a, b) => b.similarity - a.similarity);
  
    const topK = neighbors.slice(0, k);
  
    // نحسب المتوسط المرجّح للعلامات
    let numerator = 0;
    let denominator = 0;
    for (const neighbor of topK) {
      numerator += neighbor.grade * neighbor.similarity;
      denominator += neighbor.similarity;
    }
  
    const predictedGrade = denominator ? numerator / denominator : null;
  
    return {
      predictedGrade: predictedGrade ? parseFloat(predictedGrade.toFixed(2)) : null,
      matchedStudents: topK
    };
  }
  
  module.exports = { predictGrade, cosineSimilarity };
  