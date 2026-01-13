const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  path: {
    type: String,
    required: true,
    unique: true,
    index: true,
    trim: true
  },
  content: {
    type: String,
    default: '',
    maxlength: 1048576 // 1MB limit
  },
  version: {
    type: Number,
    default: 1
  },
  lastAccessed: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true // Adds createdAt and updatedAt
});

// Update lastAccessed on every access
documentSchema.methods.touch = function() {
  this.lastAccessed = new Date();
  return this.save();
};

// Static method to find or create document by path
documentSchema.statics.findOrCreate = async function(path) {
  let doc = await this.findOne({ path });
  if (!doc) {
    doc = await this.create({ path, content: '' });
  } else {
    doc.lastAccessed = new Date();
    await doc.save();
  }
  return doc;
};

const Document = mongoose.model('Document', documentSchema);

module.exports = Document;
