const express = require('express');
const router = express.Router();
const Document = require('../models/Document');

// Get document info
router.get('/doc/*/info', async (req, res) => {
    try {
        const path = req.params[0];
        const doc = await Document.findOne({ path });

        if (!doc) {
            return res.json({
                exists: false,
                path
            });
        }

        res.json({
            exists: true,
            path: doc.path,
            created: doc.createdAt,
            modified: doc.updatedAt,
            size: doc.content.length,
            version: doc.version
        });
    } catch (error) {
        console.error('Error getting document info:', error);
        res.status(500).json({ error: 'Failed to get document info' });
    }
});

// Get document content (creates if doesn't exist)
router.get('/doc/*', async (req, res) => {
    try {
        const path = req.params[0];

        if (!path || path.trim() === '') {
            return res.status(400).json({ error: 'Path is required' });
        }

        const doc = await Document.findOrCreate(path);

        res.json({
            content: doc.content,
            lastModified: doc.updatedAt,
            version: doc.version
        });
    } catch (error) {
        console.error('Error getting document:', error);
        res.status(500).json({ error: 'Failed to get document' });
    }
});

// Save/update document content
router.post('/doc/*', async (req, res) => {
    try {
        const path = req.params[0];
        const { content, version } = req.body;

        if (!path || path.trim() === '') {
            return res.status(400).json({ error: 'Path is required' });
        }

        if (typeof content !== 'string') {
            return res.status(400).json({ error: 'Content must be a string' });
        }

        // Check content size (1MB limit)
        if (content.length > 1048576) {
            return res.status(413).json({ error: 'Content exceeds maximum size (1MB)' });
        }

        const doc = await Document.findOneAndUpdate(
            { path },
            {
                content,
                lastAccessed: new Date(),
                $inc: { version: 1 }
            },
            { upsert: true, new: true }
        );

        res.json({
            success: true,
            lastModified: doc.updatedAt,
            version: doc.version
        });
    } catch (error) {
        console.error('Error saving document:', error);
        res.status(500).json({ error: 'Failed to save document' });
    }
});

module.exports = router;
