require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const rateLimit = require('express-rate-limit');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production' ? false : '*',
        methods: ['GET', 'POST']
    }
});

const PORT = process.env.PORT || 3000;
const USE_MONGODB = process.env.USE_MONGODB === 'true';

// Storage backend
let Document;

// Rate limiting
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per window
    message: { error: 'Too many requests, please try again later' }
});

const createLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 50, // limit document creation
    message: { error: 'Too many documents created, please try again later' }
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Session storage for password unlocks (in-memory, resets on restart)
const unlockedSessions = new Map();

// ===================================
// API Routes
// ===================================

// Get document info
app.get('/api/doc/*/info', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const doc = await Document.findOne({ path: docPath });

        if (!doc) {
            return res.json({ exists: false, path: docPath });
        }

        res.json({
            exists: true,
            path: doc.path,
            created: doc.createdAt,
            modified: doc.updatedAt,
            size: doc.content.length,
            version: doc.version,
            isProtected: doc.isProtected ? doc.isProtected() : !!doc.passwordHash
        });
    } catch (error) {
        console.error('Error getting document info:', error);
        res.status(500).json({ error: 'Failed to get document info' });
    }
});

// Get document versions
app.get('/api/doc/*/versions', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const versions = await Document.getVersions(docPath);
        res.json({ versions });
    } catch (error) {
        console.error('Error getting versions:', error);
        res.status(500).json({ error: 'Failed to get versions' });
    }
});

// Get read-only token
app.get('/api/doc/*/readonly', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const token = await Document.getReadOnlyToken(docPath);
        res.json({ token });
    } catch (error) {
        console.error('Error getting read-only token:', error);
        res.status(500).json({ error: 'Failed to generate read-only link' });
    }
});

// Get document content
app.get('/api/doc/*', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const viewToken = req.query.view;

        if (!docPath || docPath.trim() === '') {
            return res.status(400).json({ error: 'Path is required' });
        }

        const doc = await Document.findOrCreate(docPath);

        // Check password protection
        const isProtected = doc.isProtected ? doc.isProtected() : !!doc.passwordHash;

        if (isProtected) {
            // Check for read-only token
            const hasValidToken = doc.validateReadOnlyToken ?
                doc.validateReadOnlyToken(viewToken) :
                (doc.readOnlyToken && doc.readOnlyToken === viewToken);

            // Check for unlocked session
            const sessionKey = `${req.ip}-${docPath}`;
            const isUnlocked = unlockedSessions.has(sessionKey) || hasValidToken;

            if (!isUnlocked) {
                return res.json({
                    isProtected: true,
                    unlocked: false,
                    content: null
                });
            }
        }

        res.json({
            content: doc.content,
            lastModified: doc.updatedAt,
            version: doc.version,
            isProtected,
            unlocked: true,
            versions: doc.versions || []
        });
    } catch (error) {
        console.error('Error getting document:', error);
        res.status(500).json({ error: 'Failed to get document' });
    }
});

// Unlock document with password
app.post('/api/doc/*/unlock', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const { password } = req.body;

        const doc = await Document.findOne({ path: docPath });

        if (!doc) {
            return res.status(404).json({ error: 'Document not found' });
        }

        const isValid = doc.checkPassword ? doc.checkPassword(password) : true;

        if (isValid) {
            // Store unlock in session
            const sessionKey = `${req.ip}-${docPath}`;
            unlockedSessions.set(sessionKey, true);

            // Clean up old sessions (basic cleanup)
            if (unlockedSessions.size > 1000) {
                const keys = Array.from(unlockedSessions.keys()).slice(0, 500);
                keys.forEach(k => unlockedSessions.delete(k));
            }

            res.json({ success: true });
        } else {
            res.status(401).json({ error: 'Invalid password' });
        }
    } catch (error) {
        console.error('Error unlocking document:', error);
        res.status(500).json({ error: 'Failed to unlock document' });
    }
});

// Set/remove password
app.post('/api/doc/*/password', apiLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const { password } = req.body;

        await Document.setPassword(docPath, password);
        res.json({ success: true });
    } catch (error) {
        console.error('Error setting password:', error);
        res.status(500).json({ error: 'Failed to set password' });
    }
});

// Save/update document content
app.post('/api/doc/*', createLimiter, async (req, res) => {
    try {
        const docPath = req.params[0];
        const { content } = req.body;

        if (!docPath || docPath.trim() === '') {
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
            { path: docPath },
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

// ===================================
// WebSocket handling
// ===================================

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join', (docPath) => {
        socket.join(docPath);
        console.log(`User ${socket.id} joined: ${docPath}`);
    });

    socket.on('leave', (docPath) => {
        socket.leave(docPath);
    });

    socket.on('update', (data) => {
        const { path: docPath, content, version } = data;
        socket.to(docPath).emit('update', {
            content,
            version,
            userId: socket.id
        });
    });

    socket.on('cursor', (data) => {
        const { path: docPath, position } = data;
        socket.to(docPath).emit('cursor', {
            userId: socket.id,
            position
        });
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// ===================================
// Serve frontend
// ===================================

app.get('*', (req, res) => {
    if (req.path.startsWith('/api/') || req.path.includes('.')) {
        return res.status(404).send('Not found');
    }

    if (req.path === '/') {
        res.sendFile(path.join(__dirname, 'public', 'index.html'));
    } else {
        res.sendFile(path.join(__dirname, 'public', 'editor.html'));
    }
});

// ===================================
// Initialize and start server
// ===================================

async function startServer() {
    try {
        if (USE_MONGODB) {
            const mongoose = require('mongoose');
            await mongoose.connect(process.env.MONGODB_URI);
            console.log('Connected to MongoDB');
            Document = require('./models/Document');
        } else {
            console.log('Using file-based storage');
            Document = require('./models/FileStore');
        }

        server.listen(PORT, () => {
            console.log(`\n🚀 CopyPad v2.0 running at http://localhost:${PORT}\n`);
            console.log('New features: Markdown preview, themes, password protection,');
            console.log('version history, QR codes, keyboard shortcuts, and more!\n');
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer();

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    server.close();
    process.exit(0);
});
