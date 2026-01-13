/**
 * CopyPad - Core Application JavaScript
 * Handles theme toggling, URL navigation, and shared utilities
 */

// ===================================
// Theme Management
// ===================================

const ThemeManager = {
    STORAGE_KEY: 'copypad-theme',

    init() {
        const savedTheme = localStorage.getItem(this.STORAGE_KEY);
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = savedTheme || (prefersDark ? 'dark' : 'light');
        this.setTheme(theme);
        this.setupToggle();
    },

    setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem(this.STORAGE_KEY, theme);
        this.updateToggleIcon(theme);
    },

    toggle() {
        const current = document.documentElement.getAttribute('data-theme');
        const newTheme = current === 'dark' ? 'light' : 'dark';
        this.setTheme(newTheme);
    },

    updateToggleIcon(theme) {
        const icon = document.querySelector('.theme-icon');
        if (icon) {
            icon.textContent = theme === 'dark' ? '☀️' : '🌙';
        }
    },

    setupToggle() {
        const toggle = document.getElementById('themeToggle');
        if (toggle) {
            toggle.addEventListener('click', () => this.toggle());
        }
    }
};

// ===================================
// Toast Notifications
// ===================================

const Toast = {
    element: null,
    timeout: null,

    init() {
        this.element = document.getElementById('toast');
    },

    show(message, type = 'info', duration = 3000) {
        if (!this.element) return;

        // Clear existing timeout
        if (this.timeout) {
            clearTimeout(this.timeout);
        }

        // Remove previous classes
        this.element.classList.remove('show', 'success', 'error');

        // Set content and type
        this.element.textContent = message;
        if (type) {
            this.element.classList.add(type);
        }

        // Show toast
        requestAnimationFrame(() => {
            this.element.classList.add('show');
        });

        // Auto-hide
        this.timeout = setTimeout(() => {
            this.element.classList.remove('show');
        }, duration);
    },

    success(message) {
        this.show(message, 'success');
    },

    error(message) {
        this.show(message, 'error');
    }
};

// ===================================
// URL Form Handler (Landing Page)
// ===================================

const UrlForm = {
    init() {
        const form = document.getElementById('urlForm');
        const input = document.getElementById('pathInput');

        if (!form || !input) return;

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const path = input.value.trim();

            if (path) {
                // Sanitize path - remove leading/trailing slashes, clean up
                const cleanPath = path
                    .replace(/^\/+|\/+$/g, '')  // Remove leading/trailing slashes
                    .replace(/\/+/g, '/')       // Collapse multiple slashes
                    .replace(/[^a-zA-Z0-9\-_/]/g, ''); // Only allow safe characters

                if (cleanPath) {
                    window.location.href = '/' + cleanPath;
                }
            }
        });

        // Focus input on page load
        input.focus();
    }
};

// ===================================
// API Client
// ===================================

const API = {
    baseUrl: '/api',

    async getDocument(path) {
        try {
            const response = await fetch(`${this.baseUrl}/doc/${path}`);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error('API Error (GET):', error);
            throw error;
        }
    },

    async saveDocument(path, content) {
        try {
            const response = await fetch(`${this.baseUrl}/doc/${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ content })
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error('API Error (POST):', error);
            throw error;
        }
    },

    async getDocumentInfo(path) {
        try {
            const response = await fetch(`${this.baseUrl}/doc/${path}/info`);
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            return await response.json();
        } catch (error) {
            console.error('API Error (INFO):', error);
            throw error;
        }
    }
};

// ===================================
// Utility Functions
// ===================================

const Utils = {
    debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    },

    getDocumentPath() {
        // Get the current path, removing leading slash
        let path = window.location.pathname.substring(1);
        return path || null;
    },

    formatDate(dateString) {
        const date = new Date(dateString);
        const now = new Date();
        const diff = now - date;

        // Less than a minute
        if (diff < 60000) {
            return 'just now';
        }

        // Less than an hour
        if (diff < 3600000) {
            const mins = Math.floor(diff / 60000);
            return `${mins} min${mins > 1 ? 's' : ''} ago`;
        }

        // Less than a day
        if (diff < 86400000) {
            const hours = Math.floor(diff / 3600000);
            return `${hours} hour${hours > 1 ? 's' : ''} ago`;
        }

        // Format as date
        return date.toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    },

    copyToClipboard(text) {
        if (navigator.clipboard) {
            return navigator.clipboard.writeText(text);
        }

        // Fallback for older browsers
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        return Promise.resolve();
    },

    downloadAsFile(content, filename) {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
};

// ===================================
// Initialize on DOM Ready
// ===================================

document.addEventListener('DOMContentLoaded', () => {
    ThemeManager.init();
    Toast.init();
    UrlForm.init();
});

// Export for use in other scripts
window.CopyPad = {
    ThemeManager,
    Toast,
    API,
    Utils
};
