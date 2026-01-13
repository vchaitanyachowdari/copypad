/**
 * CopyPad v2.0 - Enhanced Editor Module
 * Features: Markdown preview, syntax highlighting, version history,
 * keyboard shortcuts, password protection, QR codes, and more.
 */

// ===================================
// Editor Controller
// ===================================

const Editor = {
    // Configuration
    SAVE_DELAY: 800,
    MAX_VERSIONS: 10,

    // State
    docPath: null,
    lastSavedContent: '',
    saveTimeout: null,
    socket: null,
    isConnected: false,
    currentMode: 'edit', // 'edit', 'preview', 'split'
    isFullscreen: false,
    showLineNumbers: false,
    isProtected: false,
    versions: [],
    selectedVersion: null,
    findMatches: [],
    currentMatchIndex: -1,

    // DOM Elements
    elements: {},

    // ===================================
    // Initialization
    // ===================================

    init() {
        this.docPath = CopyPad.Utils.getDocumentPath();
        if (!this.docPath) {
            window.location.href = '/';
            return;
        }

        this.cacheElements();
        this.displayPath();
        document.title = `${this.docPath} - CopyPad`;

        this.loadDocument();
        this.setupEventListeners();
        this.setupKeyboardShortcuts();
        this.initSocket();
        this.loadRecentDocuments();
        this.loadColorTheme();
        this.addToRecentDocuments();
    },

    cacheElements() {
        this.elements = {
            container: document.getElementById('editorContainer'),
            editor: document.getElementById('editor'),
            editorMain: document.getElementById('editorMain'),
            docPath: document.getElementById('docPath'),
            saveStatus: document.getElementById('saveStatus'),
            statusText: document.querySelector('.status-text'),
            charCount: document.getElementById('charCount'),
            wordCount: document.getElementById('wordCount'),
            lineCount: document.getElementById('lineCount'),
            lastModified: document.getElementById('lastModified'),
            lastSavedTime: document.getElementById('lastSavedTime'),
            downloadBtn: document.getElementById('downloadBtn'),
            copyUrlBtn: document.getElementById('copyUrlBtn'),
            exportHtmlBtn: document.getElementById('exportHtmlBtn'),
            exportPdfBtn: document.getElementById('exportPdfBtn'),
            readOnlyBtn: document.getElementById('readOnlyBtn'),
            // Toolbar
            modeEdit: document.getElementById('modeEdit'),
            modePreview: document.getElementById('modePreview'),
            modeSplit: document.getElementById('modeSplit'),
            toggleLineNumbers: document.getElementById('toggleLineNumbers'),
            toggleFullscreen: document.getElementById('toggleFullscreen'),
            findReplaceBtn: document.getElementById('findReplaceBtn'),
            versionHistoryBtn: document.getElementById('versionHistoryBtn'),
            passwordBtn: document.getElementById('passwordBtn'),
            qrCodeBtn: document.getElementById('qrCodeBtn'),
            themeSelect: document.getElementById('themeSelect'),
            // Preview
            markdownPreview: document.getElementById('markdownPreview'),
            lineNumbers: document.getElementById('lineNumbers'),
            // Find & Replace
            findReplaceBar: document.getElementById('findReplaceBar'),
            findInput: document.getElementById('findInput'),
            findCount: document.getElementById('findCount'),
            findPrev: document.getElementById('findPrev'),
            findNext: document.getElementById('findNext'),
            replaceInput: document.getElementById('replaceInput'),
            replaceOne: document.getElementById('replaceOne'),
            replaceAll: document.getElementById('replaceAll'),
            findClose: document.getElementById('findClose'),
            // Modals
            passwordModal: document.getElementById('passwordModal'),
            passwordInput: document.getElementById('passwordInput'),
            removePassword: document.getElementById('removePassword'),
            unlockModal: document.getElementById('unlockModal'),
            unlockInput: document.getElementById('unlockInput'),
            unlockError: document.getElementById('unlockError'),
            historyModal: document.getElementById('historyModal'),
            versionList: document.getElementById('versionList'),
            versionPreview: document.getElementById('versionPreview'),
            historyRestore: document.getElementById('historyRestore'),
            qrModal: document.getElementById('qrModal'),
            qrCanvas: document.getElementById('qrCanvas'),
            qrUrl: document.getElementById('qrUrl'),
            // Protected badge
            protectedBadge: document.getElementById('protectedBadge'),
            // Shortcuts help
            shortcutsHelp: document.getElementById('shortcutsHelp'),
            // Recent panel
            recentPanel: document.getElementById('recentPanel'),
            recentList: document.getElementById('recentList'),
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

            // Check if password protected
            if (data.isProtected && !data.unlocked) {
                this.showUnlockModal();
                return;
            }

            this.elements.editor.value = data.content || '';
            this.lastSavedContent = data.content || '';
            this.isProtected = data.isProtected || false;
            this.versions = data.versions || [];

            if (this.isProtected) {
                this.elements.protectedBadge.style.display = 'inline-flex';
            }

            this.updateStats();
            this.updatePreview();

            if (data.lastModified) {
                this.updateLastModified(data.lastModified);
            }

            this.setStatus('saved', 'Ready');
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
        if (this.saveTimeout) {
            clearTimeout(this.saveTimeout);
        }

        this.setStatus('saving', 'Saving...');

        this.saveTimeout = setTimeout(() => {
            this.saveDocument();
        }, this.SAVE_DELAY);
    },

    async saveDocument() {
        const content = this.elements.editor.value;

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
            setTimeout(() => this.scheduleSave(), 2000);
        }
    },

    // ===================================
    // Status & Stats
    // ===================================

    setStatus(type, text) {
        const { saveStatus, statusText } = this.elements;
        if (!saveStatus || !statusText) return;

        saveStatus.classList.remove('saving', 'saved', 'error', 'loading');
        saveStatus.classList.add(type);
        statusText.textContent = text;
    },

    updateLastModified(timestamp) {
        const { lastModified, lastSavedTime } = this.elements;
        if (lastModified && lastSavedTime && timestamp) {
            lastModified.style.display = 'flex';
            lastSavedTime.textContent = CopyPad.Utils.formatDate(timestamp);
        }
    },

    updateStats() {
        const content = this.elements.editor.value;

        if (this.elements.charCount) {
            this.elements.charCount.textContent = content.length.toLocaleString();
        }

        if (this.elements.wordCount) {
            const words = content.trim() ? content.trim().split(/\s+/).length : 0;
            this.elements.wordCount.textContent = words.toLocaleString();
        }

        if (this.elements.lineCount) {
            const lines = content.split('\n').length;
            this.elements.lineCount.textContent = lines.toLocaleString();
        }

        this.updateLineNumbers();
    },

    // ===================================
    // Markdown Preview
    // ===================================

    updatePreview() {
        if (!this.elements.markdownPreview) return;

        const content = this.elements.editor.value;

        // Configure marked
        if (typeof marked !== 'undefined') {
            marked.setOptions({
                highlight: function (code, lang) {
                    if (typeof Prism !== 'undefined' && Prism.languages[lang]) {
                        return Prism.highlight(code, Prism.languages[lang], lang);
                    }
                    return code;
                },
                breaks: true,
                gfm: true
            });

            this.elements.markdownPreview.innerHTML = marked.parse(content);

            // Re-run Prism highlighting
            if (typeof Prism !== 'undefined') {
                Prism.highlightAllUnder(this.elements.markdownPreview);
            }
        }
    },

    setMode(mode) {
        this.currentMode = mode;
        const { editorMain, editor, markdownPreview, modeEdit, modePreview, modeSplit } = this.elements;

        // Update toolbar buttons
        modeEdit.classList.remove('active');
        modePreview.classList.remove('active');
        modeSplit.classList.remove('active');

        editorMain.classList.remove('split-view', 'preview-only');
        editor.style.display = '';
        markdownPreview.style.display = 'none';

        switch (mode) {
            case 'edit':
                modeEdit.classList.add('active');
                break;
            case 'preview':
                modePreview.classList.add('active');
                editorMain.classList.add('preview-only');
                markdownPreview.style.display = 'block';
                this.updatePreview();
                break;
            case 'split':
                modeSplit.classList.add('active');
                editorMain.classList.add('split-view');
                markdownPreview.style.display = 'block';
                this.updatePreview();
                break;
        }
    },

    // ===================================
    // Line Numbers
    // ===================================

    toggleLineNumbers() {
        this.showLineNumbers = !this.showLineNumbers;
        const { lineNumbers, editorMain, toggleLineNumbers } = this.elements;

        if (this.showLineNumbers) {
            lineNumbers.style.display = 'block';
            editorMain.classList.add('with-line-numbers');
            toggleLineNumbers.classList.add('active');
            this.updateLineNumbers();
        } else {
            lineNumbers.style.display = 'none';
            editorMain.classList.remove('with-line-numbers');
            toggleLineNumbers.classList.remove('active');
        }
    },

    updateLineNumbers() {
        if (!this.showLineNumbers || !this.elements.lineNumbers) return;

        const lines = this.elements.editor.value.split('\n').length;
        const numbers = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
        this.elements.lineNumbers.textContent = numbers;
    },

    // ===================================
    // Fullscreen Mode
    // ===================================

    toggleFullscreen() {
        this.isFullscreen = !this.isFullscreen;
        const { container, toggleFullscreen } = this.elements;

        if (this.isFullscreen) {
            container.classList.add('fullscreen');
            toggleFullscreen.classList.add('active');

            // Add exit button if not exists
            if (!document.querySelector('.fullscreen-exit')) {
                const exitBtn = document.createElement('button');
                exitBtn.className = 'fullscreen-exit';
                exitBtn.textContent = 'Exit Fullscreen (Esc)';
                exitBtn.onclick = () => this.toggleFullscreen();
                container.appendChild(exitBtn);
            }
        } else {
            container.classList.remove('fullscreen');
            toggleFullscreen.classList.remove('active');
        }
    },

    // ===================================
    // Find & Replace
    // ===================================

    toggleFindReplace() {
        const { findReplaceBar, findInput } = this.elements;
        const isVisible = findReplaceBar.style.display !== 'none';

        if (isVisible) {
            findReplaceBar.style.display = 'none';
            this.clearHighlights();
        } else {
            findReplaceBar.style.display = 'flex';
            findInput.focus();

            // Use selected text as search term
            const selection = this.elements.editor.value.substring(
                this.elements.editor.selectionStart,
                this.elements.editor.selectionEnd
            );
            if (selection) {
                findInput.value = selection;
                this.performFind();
            }
        }
    },

    performFind() {
        const query = this.elements.findInput.value;
        if (!query) {
            this.findMatches = [];
            this.elements.findCount.textContent = '0/0';
            return;
        }

        const content = this.elements.editor.value;
        this.findMatches = [];
        let match;
        const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');

        while ((match = regex.exec(content)) !== null) {
            this.findMatches.push({ start: match.index, end: match.index + match[0].length });
        }

        this.currentMatchIndex = this.findMatches.length > 0 ? 0 : -1;
        this.updateFindCount();
        this.highlightCurrentMatch();
    },

    findNextMatch() {
        if (this.findMatches.length === 0) return;
        this.currentMatchIndex = (this.currentMatchIndex + 1) % this.findMatches.length;
        this.updateFindCount();
        this.highlightCurrentMatch();
    },

    findPrevMatch() {
        if (this.findMatches.length === 0) return;
        this.currentMatchIndex = (this.currentMatchIndex - 1 + this.findMatches.length) % this.findMatches.length;
        this.updateFindCount();
        this.highlightCurrentMatch();
    },

    updateFindCount() {
        const total = this.findMatches.length;
        const current = total > 0 ? this.currentMatchIndex + 1 : 0;
        this.elements.findCount.textContent = `${current}/${total}`;
    },

    highlightCurrentMatch() {
        if (this.currentMatchIndex < 0 || this.findMatches.length === 0) return;

        const match = this.findMatches[this.currentMatchIndex];
        this.elements.editor.focus();
        this.elements.editor.setSelectionRange(match.start, match.end);

        // Scroll to selection
        const lineHeight = parseInt(getComputedStyle(this.elements.editor).lineHeight);
        const lines = this.elements.editor.value.substring(0, match.start).split('\n').length;
        this.elements.editor.scrollTop = (lines - 5) * lineHeight;
    },

    replaceCurrentMatch() {
        if (this.currentMatchIndex < 0) return;

        const match = this.findMatches[this.currentMatchIndex];
        const content = this.elements.editor.value;
        const replacement = this.elements.replaceInput.value;

        this.elements.editor.value =
            content.substring(0, match.start) +
            replacement +
            content.substring(match.end);

        this.updateStats();
        this.scheduleSave();
        this.performFind();
    },

    replaceAllMatches() {
        const query = this.elements.findInput.value;
        const replacement = this.elements.replaceInput.value;
        if (!query) return;

        const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        this.elements.editor.value = this.elements.editor.value.replace(regex, replacement);

        this.updateStats();
        this.scheduleSave();
        this.performFind();
        CopyPad.Toast.success(`Replaced ${this.findMatches.length} occurrences`);
    },

    clearHighlights() {
        this.findMatches = [];
        this.currentMatchIndex = -1;
    },

    // ===================================
    // Version History
    // ===================================

    async showVersionHistory() {
        this.elements.historyModal.style.display = 'flex';
        this.elements.versionList.innerHTML = '<p class="loading">Loading versions...</p>';
        this.elements.versionPreview.innerHTML = '<p class="placeholder">Select a version to preview</p>';
        this.elements.historyRestore.disabled = true;

        try {
            const response = await fetch(`/api/doc/${this.docPath}/versions`);
            const data = await response.json();
            this.versions = data.versions || [];

            if (this.versions.length === 0) {
                this.elements.versionList.innerHTML = '<p class="placeholder">No version history available</p>';
                return;
            }

            this.elements.versionList.innerHTML = this.versions.map((v, i) => `
        <div class="version-item" data-index="${i}">
          <div>Version ${this.versions.length - i}</div>
          <div class="version-date">${CopyPad.Utils.formatDate(v.timestamp)}</div>
        </div>
      `).join('');

            // Add click handlers
            this.elements.versionList.querySelectorAll('.version-item').forEach(item => {
                item.addEventListener('click', () => this.selectVersion(parseInt(item.dataset.index)));
            });

        } catch (error) {
            console.error('Failed to load versions:', error);
            this.elements.versionList.innerHTML = '<p class="error-text">Failed to load versions</p>';
        }
    },

    selectVersion(index) {
        this.selectedVersion = index;
        const version = this.versions[index];

        // Update UI
        this.elements.versionList.querySelectorAll('.version-item').forEach((item, i) => {
            item.classList.toggle('active', i === index);
        });

        this.elements.versionPreview.textContent = version.content;
        this.elements.historyRestore.disabled = false;
    },

    restoreVersion() {
        if (this.selectedVersion === null) return;

        const version = this.versions[this.selectedVersion];
        this.elements.editor.value = version.content;
        this.updateStats();
        this.updatePreview();
        this.scheduleSave();
        this.closeModal('historyModal');
        CopyPad.Toast.success('Version restored');
    },

    // ===================================
    // Password Protection
    // ===================================

    showPasswordModal() {
        this.elements.passwordModal.style.display = 'flex';
        this.elements.passwordInput.value = '';
        this.elements.removePassword.checked = false;
        this.elements.passwordInput.focus();

        // Update UI based on current protection status
        if (this.isProtected) {
            document.getElementById('passwordModalText').textContent = 'Change or remove password:';
            document.getElementById('removePasswordLabel').style.display = 'flex';
        } else {
            document.getElementById('passwordModalText').textContent = 'Set a password to protect this document:';
            document.getElementById('removePasswordLabel').style.display = 'none';
        }
    },

    async savePassword() {
        const password = this.elements.passwordInput.value;
        const remove = this.elements.removePassword.checked;

        try {
            const response = await fetch(`/api/doc/${this.docPath}/password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: remove ? null : password })
            });

            if (response.ok) {
                this.isProtected = !remove;
                this.elements.protectedBadge.style.display = this.isProtected ? 'inline-flex' : 'none';
                this.closeModal('passwordModal');
                CopyPad.Toast.success(remove ? 'Password removed' : 'Password set');
            } else {
                throw new Error('Failed to set password');
            }
        } catch (error) {
            console.error('Password error:', error);
            CopyPad.Toast.error('Failed to update password');
        }
    },

    showUnlockModal() {
        this.elements.unlockModal.style.display = 'flex';
        this.elements.unlockInput.value = '';
        this.elements.unlockError.style.display = 'none';
        this.elements.unlockInput.focus();
    },

    async unlockDocument() {
        const password = this.elements.unlockInput.value;

        try {
            const response = await fetch(`/api/doc/${this.docPath}/unlock`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            });

            if (response.ok) {
                this.elements.unlockModal.style.display = 'none';
                this.loadDocument();
            } else {
                this.elements.unlockError.style.display = 'block';
                this.elements.unlockInput.value = '';
                this.elements.unlockInput.focus();
            }
        } catch (error) {
            console.error('Unlock error:', error);
            this.elements.unlockError.style.display = 'block';
        }
    },

    // ===================================
    // QR Code
    // ===================================

    showQRCode() {
        this.elements.qrModal.style.display = 'flex';
        const url = window.location.href;
        this.elements.qrUrl.textContent = url;

        // Generate QR code
        if (typeof QRCode !== 'undefined') {
            this.elements.qrCanvas.innerHTML = '';
            new QRCode(this.elements.qrCanvas, {
                text: url,
                width: 200,
                height: 200,
                colorDark: '#1a1a2e',
                colorLight: '#ffffff'
            });
        }
    },

    downloadQR() {
        const canvas = this.elements.qrCanvas.querySelector('canvas');
        if (canvas) {
            const link = document.createElement('a');
            link.download = `${this.docPath}-qr.png`;
            link.href = canvas.toDataURL();
            link.click();
            CopyPad.Toast.success('QR code downloaded');
        }
    },

    // ===================================
    // Export Functions
    // ===================================

    downloadDocument() {
        const content = this.elements.editor.value;
        const filename = `${this.docPath.replace(/\//g, '-')}.txt`;
        CopyPad.Utils.downloadAsFile(content, filename);
        CopyPad.Toast.success('Document downloaded!');
    },

    exportAsHTML() {
        const content = this.elements.editor.value;
        let html = content;

        if (typeof marked !== 'undefined') {
            html = marked.parse(content);
        }

        const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.docPath} - CopyPad</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 2rem; line-height: 1.6; }
    pre { background: #f5f5f5; padding: 1rem; border-radius: 8px; overflow-x: auto; }
    code { background: #f5f5f5; padding: 0.2em 0.4em; border-radius: 4px; }
    blockquote { border-left: 4px solid #6366f1; padding-left: 1rem; color: #666; }
  </style>
</head>
<body>
${html}
</body>
</html>`;

        CopyPad.Utils.downloadAsFile(fullHtml, `${this.docPath.replace(/\//g, '-')}.html`);
        CopyPad.Toast.success('Exported as HTML');
    },

    exportAsPDF() {
        if (typeof html2pdf === 'undefined') {
            CopyPad.Toast.error('PDF export not available');
            return;
        }

        // Create temporary element with rendered content
        const content = this.elements.editor.value;
        const tempDiv = document.createElement('div');
        tempDiv.style.padding = '20px';
        tempDiv.style.fontFamily = 'Arial, sans-serif';

        if (typeof marked !== 'undefined') {
            tempDiv.innerHTML = marked.parse(content);
        } else {
            tempDiv.innerHTML = `<pre>${content}</pre>`;
        }

        html2pdf().from(tempDiv).save(`${this.docPath.replace(/\//g, '-')}.pdf`);
        CopyPad.Toast.success('Exporting as PDF...');
    },

    async copyUrl() {
        try {
            await CopyPad.Utils.copyToClipboard(window.location.href);
            CopyPad.Toast.success('URL copied to clipboard!');
        } catch (error) {
            CopyPad.Toast.error('Failed to copy URL');
        }
    },

    async copyReadOnlyUrl() {
        try {
            const response = await fetch(`/api/doc/${this.docPath}/readonly`);
            const data = await response.json();

            if (data.token) {
                const readOnlyUrl = `${window.location.origin}/${this.docPath}?view=${data.token}`;
                await CopyPad.Utils.copyToClipboard(readOnlyUrl);
                CopyPad.Toast.success('Read-only link copied!');
            }
        } catch (error) {
            CopyPad.Toast.error('Failed to generate read-only link');
        }
    },

    // ===================================
    // Color Themes
    // ===================================

    loadColorTheme() {
        const savedTheme = localStorage.getItem('copypad-color-theme') || 'default';
        this.setColorTheme(savedTheme);
        if (this.elements.themeSelect) {
            this.elements.themeSelect.value = savedTheme;
        }
    },

    setColorTheme(theme) {
        document.documentElement.removeAttribute('data-color-theme');
        if (theme !== 'default') {
            document.documentElement.setAttribute('data-color-theme', theme);
        }
        localStorage.setItem('copypad-color-theme', theme);
    },

    // ===================================
    // Recent Documents
    // ===================================

    addToRecentDocuments() {
        const key = 'copypad-recent';
        let recent = JSON.parse(localStorage.getItem(key) || '[]');

        // Remove if already exists
        recent = recent.filter(r => r.path !== this.docPath);

        // Add to beginning
        recent.unshift({
            path: this.docPath,
            timestamp: new Date().toISOString()
        });

        // Keep only last 10
        recent = recent.slice(0, 10);

        localStorage.setItem(key, JSON.stringify(recent));
    },

    loadRecentDocuments() {
        const key = 'copypad-recent';
        const recent = JSON.parse(localStorage.getItem(key) || '[]');

        if (recent.length > 0 && this.elements.recentList) {
            this.elements.recentList.innerHTML = recent.map(r => `
        <a href="/${r.path}" class="recent-item">
          /${r.path}
          <span class="recent-time">${CopyPad.Utils.formatDate(r.timestamp)}</span>
        </a>
      `).join('');
        }
    },

    toggleRecentPanel() {
        const panel = this.elements.recentPanel;
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    },

    // ===================================
    // Keyboard Shortcuts
    // ===================================

    setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Escape - close modals/fullscreen
            if (e.key === 'Escape') {
                if (this.isFullscreen) {
                    this.toggleFullscreen();
                    return;
                }
                this.closeAllModals();
                if (this.elements.findReplaceBar.style.display !== 'none') {
                    this.toggleFindReplace();
                }
                return;
            }

            // ? - toggle shortcuts help
            if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
                const target = e.target.tagName.toLowerCase();
                if (target !== 'input' && target !== 'textarea') {
                    this.toggleShortcutsHelp();
                    return;
                }
            }

            // All Ctrl/Cmd shortcuts
            if (e.ctrlKey || e.metaKey) {
                switch (e.key.toLowerCase()) {
                    case 's':
                        e.preventDefault();
                        this.saveDocument();
                        break;
                    case 'd':
                        e.preventDefault();
                        this.downloadDocument();
                        break;
                    case 'e':
                        e.preventDefault();
                        this.setMode('edit');
                        break;
                    case 'p':
                        e.preventDefault();
                        this.setMode('preview');
                        break;
                    case '\\':
                        e.preventDefault();
                        this.setMode('split');
                        break;
                    case 'f':
                        e.preventDefault();
                        this.toggleFindReplace();
                        break;
                    case 'h':
                        e.preventDefault();
                        this.showVersionHistory();
                        break;
                    case 'l':
                        e.preventDefault();
                        this.copyUrl();
                        break;
                }
            }

            // F11 - fullscreen
            if (e.key === 'F11') {
                e.preventDefault();
                this.toggleFullscreen();
            }
        });
    },

    toggleShortcutsHelp() {
        const help = this.elements.shortcutsHelp;
        help.style.display = help.style.display === 'none' ? 'block' : 'none';
    },

    // ===================================
    // Modal Helpers
    // ===================================

    closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.style.display = 'none';
    },

    closeAllModals() {
        document.querySelectorAll('.modal-overlay').forEach(modal => {
            modal.style.display = 'none';
        });
        if (this.elements.shortcutsHelp) {
            this.elements.shortcutsHelp.style.display = 'none';
        }
        if (this.elements.recentPanel) {
            this.elements.recentPanel.style.display = 'none';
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
            if (this.currentMode !== 'edit') {
                this.updatePreview();
            }
        });

        this.elements.editor.addEventListener('scroll', () => {
            if (this.showLineNumbers) {
                this.elements.lineNumbers.scrollTop = this.elements.editor.scrollTop;
            }
        });

        // Toolbar buttons
        this.elements.modeEdit?.addEventListener('click', () => this.setMode('edit'));
        this.elements.modePreview?.addEventListener('click', () => this.setMode('preview'));
        this.elements.modeSplit?.addEventListener('click', () => this.setMode('split'));
        this.elements.toggleLineNumbers?.addEventListener('click', () => this.toggleLineNumbers());
        this.elements.toggleFullscreen?.addEventListener('click', () => this.toggleFullscreen());
        this.elements.findReplaceBtn?.addEventListener('click', () => this.toggleFindReplace());
        this.elements.versionHistoryBtn?.addEventListener('click', () => this.showVersionHistory());
        this.elements.passwordBtn?.addEventListener('click', () => this.showPasswordModal());
        this.elements.qrCodeBtn?.addEventListener('click', () => this.showQRCode());
        this.elements.themeSelect?.addEventListener('change', (e) => this.setColorTheme(e.target.value));

        // Footer actions
        this.elements.downloadBtn?.addEventListener('click', () => this.downloadDocument());
        this.elements.exportHtmlBtn?.addEventListener('click', () => this.exportAsHTML());
        this.elements.exportPdfBtn?.addEventListener('click', () => this.exportAsPDF());
        this.elements.copyUrlBtn?.addEventListener('click', () => this.copyUrl());
        this.elements.readOnlyBtn?.addEventListener('click', () => this.copyReadOnlyUrl());

        // Find & Replace
        this.elements.findInput?.addEventListener('input', () => this.performFind());
        this.elements.findNext?.addEventListener('click', () => this.findNextMatch());
        this.elements.findPrev?.addEventListener('click', () => this.findPrevMatch());
        this.elements.replaceOne?.addEventListener('click', () => this.replaceCurrentMatch());
        this.elements.replaceAll?.addEventListener('click', () => this.replaceAllMatches());
        this.elements.findClose?.addEventListener('click', () => this.toggleFindReplace());

        // Modal close buttons
        document.getElementById('passwordModalClose')?.addEventListener('click', () => this.closeModal('passwordModal'));
        document.getElementById('passwordCancel')?.addEventListener('click', () => this.closeModal('passwordModal'));
        document.getElementById('passwordSave')?.addEventListener('click', () => this.savePassword());
        document.getElementById('unlockBtn')?.addEventListener('click', () => this.unlockDocument());
        document.getElementById('historyModalClose')?.addEventListener('click', () => this.closeModal('historyModal'));
        document.getElementById('historyCancel')?.addEventListener('click', () => this.closeModal('historyModal'));
        document.getElementById('historyRestore')?.addEventListener('click', () => this.restoreVersion());
        document.getElementById('qrModalClose')?.addEventListener('click', () => this.closeModal('qrModal'));
        document.getElementById('qrDownload')?.addEventListener('click', () => this.downloadQR());
        document.getElementById('recentClose')?.addEventListener('click', () => this.toggleRecentPanel());

        // Close modals on overlay click
        document.querySelectorAll('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    overlay.style.display = 'none';
                }
            });
        });

        // Page unload - save immediately
        window.addEventListener('beforeunload', () => {
            const content = this.elements.editor.value;
            if (content !== this.lastSavedContent) {
                navigator.sendBeacon(
                    `/api/doc/${this.docPath}`,
                    JSON.stringify({ content })
                );
            }
        });

        // Visibility change - save when tab becomes hidden
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && this.elements.editor.value !== this.lastSavedContent) {
                this.saveDocument();
            }
        });
    },

    // ===================================
    // WebSocket (Real-time Sync)
    // ===================================

    initSocket() {
        if (typeof io === 'undefined') {
            console.warn('Socket.io not available');
            return;
        }

        try {
            this.socket = io();

            this.socket.on('connect', () => {
                this.isConnected = true;
                this.socket.emit('join', this.docPath);
            });

            this.socket.on('disconnect', () => {
                this.isConnected = false;
            });

            this.socket.on('update', (data) => {
                const cursorPos = this.elements.editor.selectionStart;
                const scrollPos = this.elements.editor.scrollTop;

                if (data.content !== this.elements.editor.value) {
                    this.elements.editor.value = data.content;
                    this.lastSavedContent = data.content;
                    this.updateStats();
                    this.updatePreview();

                    this.elements.editor.selectionStart = cursorPos;
                    this.elements.editor.selectionEnd = cursorPos;
                    this.elements.editor.scrollTop = scrollPos;
                }
            });

        } catch (error) {
            console.error('WebSocket init failed:', error);
        }
    }
};

// ===================================
// Initialize on DOM Ready
// ===================================

document.addEventListener('DOMContentLoaded', () => {
    Editor.init();
});
