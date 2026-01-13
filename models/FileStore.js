const fs = require('fs').promises;
const path = require('path');

// Data directory for file-based storage
const DATA_DIR = path.join(__dirname, '..', 'data', 'documents');

// Ensure data directory exists
async function ensureDataDir() {
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });
    } catch (error) {
        if (error.code !== 'EEXIST') {
            throw error;
        }
    }
}

// Convert document path to safe filename
function pathToFilename(docPath) {
    // Replace slashes with double underscores and encode special chars
    return encodeURIComponent(docPath.replace(/\//g, '__')) + '.json';
}

// Convert filename back to document path
function filenameToPath(filename) {
    const decoded = decodeURIComponent(filename.replace('.json', ''));
    return decoded.replace(/__/g, '/');
}

// Get full file path for a document
function getFilePath(docPath) {
    return path.join(DATA_DIR, pathToFilename(docPath));
}

// Document class that mimics Mongoose document
class FileDocument {
    constructor(data) {
        this.path = data.path;
        this.content = data.content || '';
        this.version = data.version || 1;
        this.createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
        this.updatedAt = data.updatedAt ? new Date(data.updatedAt) : new Date();
        this.lastAccessed = data.lastAccessed ? new Date(data.lastAccessed) : new Date();
    }

    toJSON() {
        return {
            path: this.path,
            content: this.content,
            version: this.version,
            createdAt: this.createdAt.toISOString(),
            updatedAt: this.updatedAt.toISOString(),
            lastAccessed: this.lastAccessed.toISOString()
        };
    }

    async save() {
        this.updatedAt = new Date();
        await ensureDataDir();
        await fs.writeFile(getFilePath(this.path), JSON.stringify(this.toJSON(), null, 2));
        return this;
    }

    async touch() {
        this.lastAccessed = new Date();
        return this.save();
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
            if (error.code === 'ENOENT') {
                return null;
            }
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

        if (!doc) {
            return null;
        }

        // Apply updates
        if (update.content !== undefined) {
            doc.content = update.content;
        }
        if (update.lastAccessed) {
            doc.lastAccessed = update.lastAccessed;
        }
        if (update.$inc && update.$inc.version) {
            doc.version += update.$inc.version;
        }

        doc.updatedAt = new Date();
        await doc.save();

        return options.new ? doc : doc;
    }
};

module.exports = FileStore;
