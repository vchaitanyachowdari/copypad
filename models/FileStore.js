const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

// Data directory for file-based storage
const DATA_DIR = path.join(__dirname, '..', 'data', 'documents');
const MAX_VERSIONS = 10;

// Ensure data directory exists
async function ensureDataDir() {
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
}

// Convert document path to safe filename
function pathToFilename(docPath) {
    return encodeURIComponent(docPath.replace(/\//g, '__')) + '.json';
}

// Get full file path for a document
function getFilePath(docPath) {
    return path.join(DATA_DIR, pathToFilename(docPath));
}

// Hash password
function hashPassword(password) {
    return crypto.createHash('sha256').update(password).digest('hex');
}

// Generate token
function generateToken() {
    return crypto.randomBytes(16).toString('hex');
}

// Document class
class FileDocument {
    constructor(data) {
        this.path = data.path;
        this.content = data.content || '';
        this.version = data.version || 1;
        this.createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
        this.updatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
        this.lastAccessed = data.lastAccessed ? new Date(data.lastAccessed) : new Date();
        this.passwordHash = data.passwordHash || null;
        this.readOnlyToken = data.readOnlyToken || null;
        this.versions = data.versions || [];
    }

    toJSON() {
        return {
            path: this.path,
            content: this.content,
            version: this.version,
            createdAt: this.createdAt.toISOString(),
            updatedAt: this.updatedAt.toISOString(),
            lastAccessed: this.lastAccessed.toISOString(),
            passwordHash: this.passwordHash,
            readOnlyToken: this.readOnlyToken,
            versions: this.versions
        };
    }

    async save() {
        this.updatedAt = new Date();
        await ensureDataDir();
        await fs.writeFile(getFilePath(this.path), JSON.stringify(this.toJSON(), null, 2));
        return this;
    }

    // Add current content to version history
    addVersion() {
        if (this.content.trim()) {
            this.versions.unshift({
                content: this.content,
                timestamp: new Date().toISOString(),
                version: this.version
            });
            // Keep only last N versions
            this.versions = this.versions.slice(0, MAX_VERSIONS);
        }
    }

    isProtected() {
        return !!this.passwordHash;
    }

    checkPassword(password) {
        if (!this.passwordHash) return true;
        return this.passwordHash === hashPassword(password);
    }

    setPassword(password) {
        this.passwordHash = password ? hashPassword(password) : null;
    }

    getReadOnlyToken() {
        if (!this.readOnlyToken) {
            this.readOnlyToken = generateToken();
        }
        return this.readOnlyToken;
    }

    validateReadOnlyToken(token) {
        return this.readOnlyToken && this.readOnlyToken === token;
    }
}

// FileStore class that mimics Mongoose model
const FileStore = {
    async findOne({ path: docPath }) {
        try {
            await ensureDataDir();
            const filePath = getFilePath(docPath);
            const data = await fs.readFile(filePath, 'utf8');
            return new FileDocument(JSON.parse(data));
        } catch (error) {
            if (error.code === 'ENOENT') return null;
            throw error;
        }
    },

    async create(data) {
        const doc = new FileDocument(data);
        await doc.save();
        return doc;
    },

    async findOrCreate(docPath) {
        let doc = await this.findOne({ path: docPath });
        if (!doc) {
            doc = await this.create({ path: docPath, content: '' });
        } else {
            doc.lastAccessed = new Date();
            await doc.save();
        }
        return doc;
    },

    async findOneAndUpdate(query, update, options = {}) {
        let doc = await this.findOne(query);

        if (!doc && options.upsert) {
            doc = new FileDocument({ path: query.path });
        }

        if (!doc) return null;

        // Save current version before updating
        if (update.content !== undefined && update.content !== doc.content) {
            doc.addVersion();
        }

        // Apply updates
        if (update.content !== undefined) doc.content = update.content;
        if (update.lastAccessed) doc.lastAccessed = update.lastAccessed;
        if (update.$inc && update.$inc.version) doc.version += update.$inc.version;

        doc.updatedAt = new Date();
        await doc.save();

        return options.new ? doc : doc;
    },

    async setPassword(docPath, password) {
        let doc = await this.findOne({ path: docPath });
        if (!doc) {
            doc = await this.create({ path: docPath, content: '' });
        }
        doc.setPassword(password);
        await doc.save();
        return doc;
    },

    async getVersions(docPath) {
        const doc = await this.findOne({ path: docPath });
        return doc ? doc.versions : [];
    },

    async getReadOnlyToken(docPath) {
        let doc = await this.findOne({ path: docPath });
        if (!doc) {
            doc = await this.create({ path: docPath, content: '' });
        }
        const token = doc.getReadOnlyToken();
        await doc.save();
        return token;
    }
};

module.exports = FileStore;
