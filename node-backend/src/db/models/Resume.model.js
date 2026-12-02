const mongoose = require('mongoose');

// A parsed resume. We keep the text so /match can be called later with just the id.
const resumeSchema = new mongoose.Schema(
  {
    originalFilename: { type: String, required: true, trim: true },
    text: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Resumes are personal data: MongoDB deletes each one 30 days after upload.
const RESUME_TTL_SECONDS = 30 * 24 * 60 * 60;
resumeSchema.index({ createdAt: 1 }, { expireAfterSeconds: RESUME_TTL_SECONDS });

module.exports = mongoose.model('Resume', resumeSchema);
