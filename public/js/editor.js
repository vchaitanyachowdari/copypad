/**
 * CopyPad - Editor Module
 * Handles document editing, auto-save, and real-time synchronization
 */

// ===================================
// Editor Controller
// ===================================

const Editor = {
    // Configuration
    SAVE_DELAY: 800,  // milliseconds

    // State
    docPath: null,
    lastSavedContent: '',
    saveTimeout: null,
    socket: null,
    isConnected: false,

    // DOM Elements
    elements: {
        editor: null,
        docPath: null,
        saveStatus: null,
        statusText: null,
        charCount: null,
        wordCount: null,
        lastModified: null,
        lastSavedTime: null,
        downloadBtn: null,
        copyUrlBtn: null
    },

    // ===================================
    // Initialization
    // ===================================

    init() {
        // Get document path from URL
        this.docPath = CopyPad.Utils.getDocumentPath();

        if (!this.docPath) {
            window.location.href = '/';
            return;
        }

        // Cache DOM elements
        this.cacheElements();

        // Display document path
        this.displayPath();

        // Update page title
        document.title = `${this.docPath} - CopyPad`;

        // Load document content
        this.loadDocument();

        // Setup event listeners
        this.setupEventListeners();

        // Initialize WebSocket connection
        this.initSocket();
    },

    cacheElements() {
        this.elements = {
            editor: document.getElementById('editor'),
            docPath: document.getElementById('docPath'),
            saveStatus: document.getElementById('saveStatus'),
            statusText: document.querySelector('.status-text'),
            charCount: document.getElementById('charCount'),
            wordCount: document.getElementById('wordCount'),
            lastModified: document.getElementById('lastModified'),
            lastSavedTime: document.getElementById('lastSavedTime'),
            downloadBtn: document.getElementById('downloadBtn'),
            copyUrlBtn: document.getElementById('copyUrlBtn')
        };
    },

    displayPath() {
        if (this.elements.docPath) {
            this.elements.docPath.textContent = this.docPath;
        }
    },

    // ===================================
    // Document Loading
    // ===================================

    async loadDocument() {
        this.setStatus('loading', 'Loading...');

        try {
            const data = await CopyPad.API.getDocument(this.docPath);

            // Set content
            this.elements.editor.value = data.content || '';
            this.lastSavedContent = data.content || '';

            // Update stats
            this.updateStats();

            // Update last modified
            if (data.lastModified) {
                this.updateLastModified(data.lastModified);
            }

            // Set status
            this.setStatus('saved', 'Ready');

            // Focus editor
            this.elements.editor.focus();

        } catch (error) {
            console.error('Failed to load document:', error);
            this.setStatus('error', 'Failed to load');
            CopyPad.Toast.error('Failed to load document. Please refresh.');
        }
    },

    // ===================================
    // Auto-Save System
    // ===================================

    scheduleSave() {
        // Clear existing timeout
        if (this.saveTimeout) {
            clearTimeout(this.saveTimeout);
        }

        // Show saving status
        this.setStatus('saving', 'Saving...');

        // Schedule save
        this.saveTimeout = setTimeout(() => {
            this.saveDocument();
        }, this.SAVE_DELAY);
    },

    async saveDocument() {
        const content = this.elements.editor.value;

        // Skip if content hasn't changed
        if (content === this.lastSavedContent) {
            this.setStatus('saved', 'Saved');
            return;
        }

        try {
            const data = await CopyPad.API.saveDocument(this.docPath, content);

            if (data.success) {
                this.lastSavedContent = content;
                this.setStatus('saved', 'Saved');
                this.updateLastModified(data.lastModified);

                // Broadcast to other users via WebSocket
                if (this.socket && this.isConnected) {
                    this.socket.emit('update', {
                        path: this.docPath,
                        content: content,
                        version: data.version
                    });
                }
            } else {
                throw new Error('Save failed');
            }

        } catch (error) {
            console.error('Failed to save document:', error);
            this.setStatus('error', 'Save failed');
            CopyPad.Toast.error('Failed to save. Retrying...');

            // Retry after 2 seconds
            setTimeout(() => this.scheduleSave(), 2000);
        }
    },

    // ===================================
    // Status Display
    // ===================================

    setStatus(type, text) {
        const { saveStatus, statusText } = this.elements;

        if (!saveStatus || !statusText) return;

        // Remove all status classes
        saveStatus.classList.remove('saving', 'saved', 'error');

        // Add current status class
        saveStatus.classList.add(type);

        // Update text
        statusText.textContent = text;
    },

    updateLastModified(timestamp) {
        const { lastModified, lastSavedTime } = this.elements;

        if (lastModified && lastSavedTime && timestamp) {
            lastModified.style.display = 'flex';
            lastSavedTime.textContent = CopyPad.Utils.formatDate(timestamp);
        }
    },

    // ===================================
    // Stats Update
    // ===================================

    updateStats() {
        const content = this.elements.editor.value;

        // Character count
        if (this.elements.charCount) {
            this.elements.charCount.textContent = content.length.toLocaleString();
        }

        // Word count
        if (this.elements.wordCount) {
            const words = content.trim() ? content.trim().split(/\s+/).length : 0;
            this.elements.wordCount.textContent = words.toLocaleString();
        }
    },

    // ===================================
    // Event Listeners
    // ===================================

    setupEventListeners() {
        // Editor input
        this.elements.editor.addEventListener('input', () => {
            this.updateStats();
            this.scheduleSave();
        });

        // Download button
        if (this.elements.downloadBtn) {
            this.elements.downloadBtn.addEventListener('click', () => {
                this.downloadDocument();
            });
        }

        // Copy URL button
        if (this.elements.copyUrlBtn) {
            this.elements.copyUrlBtn.addEventListener('click', () => {
                this.copyUrl();
            });
        }

        // Handle page unload - save immediately
        window.addEventListener('beforeunload', (e) => {
            const content = this.elements.editor.value;
            if (content !== this.lastSavedContent) {
                // Try to save synchronously
                navigator.sendBeacon(
                    `/api/doc/${this.docPath}`,
                    JSON.stringify({ content })
                );
            }
        });

        // Handle visibility change - save when tab becomes hidden
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                const content = this.elements.editor.value;
                if (content !== this.lastSavedContent) {
                    this.saveDocument();
                }
            }
        });
    },

    // ===================================
    // Actions
    // ===================================

    downloadDocument() {
        const content = this.elements.editor.value;
        const filename = `${this.docPath.replace(/\//g, '-')}.txt`;

        CopyPad.Utils.downloadAsFile(content, filename);
        CopyPad.Toast.success('Document downloaded!');
    },

    async copyUrl() {
        const url = window.location.href;

        try {
            await CopyPad.Utils.copyToClipboard(url);
            CopyPad.Toast.success('URL copied to clipboard!');
        } catch (error) {
            CopyPad.Toast.error('Failed to copy URL');
        }
    },

    // ===================================
    // WebSocket (Real-time Sync)
    // ===================================

    initSocket() {
        // Check if Socket.io is available
        if (typeof io === 'undefined') {
            console.warn('Socket.io not available, real-time sync disabled');
            return;
        }

        try {
            this.socket = io();

            this.socket.on('connect', () => {
                console.log('WebSocket connected');
                this.isConnected = true;

                // Join document room
                this.socket.emit('join', this.docPath);
            });

            this.socket.on('disconnect', () => {
                console.log('WebSocket disconnected');
                this.isConnected = false;
            });

            // Handle updates from other users
            this.socket.on('update', (data) => {
                console.log('Received update from:', data.userId);

                // Save cursor position
                const cursorPos = this.elements.editor.selectionStart;
                const scrollPos = this.elements.editor.scrollTop;

                // Update content if different
                if (data.content !== this.elements.editor.value) {
                    this.elements.editor.value = data.content;
                    this.lastSavedContent = data.content;
                    this.updateStats();

                    // Restore cursor position (approximately)
                    this.elements.editor.selectionStart = cursorPos;
                    this.elements.editor.selectionEnd = cursorPos;
                    this.elements.editor.scrollTop = scrollPos;
                }
            });

            this.socket.on('error', (error) => {
                console.error('WebSocket error:', error);
            });

        } catch (error) {
            console.error('Failed to initialize WebSocket:', error);
        }
    }
};

// ===================================
// Initialize on DOM Ready
// ===================================

document.addEventListener('DOMContentLoaded', () => {
    Editor.init();
});
