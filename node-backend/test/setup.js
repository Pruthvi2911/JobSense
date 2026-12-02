// Required at the top of every test file, before any src/ module, so config validation passes
// and the logger stays quiet. Nothing here connects to a real database or service.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:1/jobsense_test';
process.env.AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:1';

const mongoose = require('mongoose');
// Fail fast instead of buffering queries for 10s if a test accidentally hits the DB.
mongoose.set('bufferCommands', false);
