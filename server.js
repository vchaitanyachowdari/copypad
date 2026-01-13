require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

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

// Storage backend (MongoDB or File-based)
let Document;

// Middleware
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
// Get document info
app.get('/api/doc/*/info', async (req, res) => {
    try {
        const docPath = req.params[0];
        const doc = await Document.findOne({ path: docPath });

        if (!doc) {
            return res.json({
                exists: false,
                path: docPath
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
app.get('/api/doc/*', async (req, res) => {
    try {
        const docPath = req.params[0];

        if (!docPath || docPath.trim() === '') {
            return res.status(400).json({ error: 'Path is required' });
        }

        const doc = await Document.findOrCreate(docPath);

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
app.post('/api/doc/*', async (req, res) => {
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

// WebSocket handling
io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join', (docPath) => {
        socket.join(docPath);
        console.log(`User ${socket.id} joined document: ${docPath}`);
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

// Serve editor for any path that's not an API route or static file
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

// Initialize storage and start server
async function startServer() {
    try {
        if (USE_MONGODB) {
            // Use MongoDB
            const mongoose = require('mongoose');
            await mongoose.connect(process.env.MONGODB_URI);
            console.log('Connected to MongoDB');
            Document = require('./models/Document');
        } else {
            // Use file-based storage
            console.log('Using file-based storage (set USE_MONGODB=true to use MongoDB)');
            Document = require('./models/FileStore');
        }

        server.listen(PORT, () => {
            console.log(`\n🚀 CopyPad server running at http://localhost:${PORT}\n`);
            console.log('Try creating a document: http://localhost:' + PORT + '/hello-world\n');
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
