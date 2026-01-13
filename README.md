# CopyPad 📝

A minimalist, instant text-sharing web application that allows users to create and access shared text documents using custom URLs - no authentication required.

![CopyPad Landing Page](docs/images/landing_light_mode_1768247399911.png)

## ✨ Features

- 🔗 **URL-Based Documents** - Create documents by visiting any path (e.g., `/notes`, `/project/docs`)
- 💾 **Auto-Save** - Content saves automatically as you type (800ms debounce)
- 🌙 **Dark Mode** - Beautiful dark theme with system preference detection
- 📥 **Download** - Export your documents as `.txt` files
- 🔗 **Share** - Copy URL to clipboard with one click
- 📊 **Live Stats** - Real-time character and word count
- 🔄 **Real-time Sync** - WebSocket support for collaborative editing
- 📱 **Responsive** - Works perfectly on mobile and desktop

## 🖼️ Screenshots

### Landing Page

| Light Mode | Dark Mode |
|------------|-----------|
| ![Light](docs/images/landing_light_mode_1768247399911.png) | ![Dark](docs/images/landing_dark_mode_1768247451491.png) |

### Editor

![Editor with Content](docs/images/editor_with_content_1768247613065.png)

### Mobile View

| Landing | Editor |
|---------|--------|
| ![Mobile Landing](docs/images/mobile_landing_1768247952737.png) | ![Mobile Editor](docs/images/mobile_editor_with_content_1768248464419.png) |

## 🚀 Quick Start

```bash
# Clone the repository
git clone <your-repo-url>
cd copypad

# Install dependencies
npm install

# Start development server
npm run dev
```

Open http://localhost:3000 in your browser.

## 📖 Usage

1. **Create a Document**: Visit `http://localhost:3000/your-note-name`
2. **Start Typing**: Your content saves automatically
3. **Share**: Copy the URL or use the "Copy URL" button
4. **Download**: Click "Download" to save as .txt file

### Supported URL Patterns

- Simple paths: `/notes`, `/todo`, `/meeting-notes`
- Hierarchical paths: `/project/frontend/ideas`
- Case-sensitive: `/MyNote` ≠ `/mynote`

## ⚙️ Configuration

### Environment Variables

Create a `.env` file based on `.env.example`:

```bash
# MongoDB Connection (optional - uses file storage by default)
USE_MONGODB=false
MONGODB_URI=mongodb://localhost:27017/copypad

# Server Port
PORT=3000

# Environment
NODE_ENV=development
```

### Storage Options

| Option | Description | Configuration |
|--------|-------------|---------------|
| **File Storage** (default) | Documents stored as JSON files in `data/documents/` | No configuration needed |
| **MongoDB** | Documents stored in MongoDB | Set `USE_MONGODB=true` and provide `MONGODB_URI` |

## 🏗️ Project Structure

```
copypad/
├── server.js              # Express server with Socket.io
├── package.json           # Project dependencies
├── .env                   # Environment configuration
├── models/
│   ├── Document.js        # Mongoose schema (for MongoDB)
│   └── FileStore.js       # File-based storage
├── routes/
│   └── api.js             # REST API routes
├── public/
│   ├── index.html         # Landing page
│   ├── editor.html        # Editor page
│   ├── css/
│   │   └── style.css      # Styles with dark mode
│   └── js/
│       ├── app.js         # Core utilities & theme
│       └── editor.js      # Editor & auto-save logic
├── data/
│   └── documents/         # File storage (auto-created)
└── docs/
    └── images/            # Documentation images
```

## 🔌 API Reference

### Get Document

```http
GET /api/doc/:path
```

**Response:**
```json
{
  "content": "Document content here",
  "lastModified": "2024-01-15T10:30:00.000Z",
  "version": 1
}
```

### Save Document

```http
POST /api/doc/:path
Content-Type: application/json

{
  "content": "Updated content"
}
```

**Response:**
```json
{
  "success": true,
  "lastModified": "2024-01-15T10:31:00.000Z",
  "version": 2
}
```

### Get Document Info

```http
GET /api/doc/:path/info
```

**Response:**
```json
{
  "exists": true,
  "path": "my-document",
  "created": "2024-01-15T10:00:00.000Z",
  "modified": "2024-01-15T10:31:00.000Z",
  "size": 1234,
  "version": 2
}
```

## 🔄 Real-time Sync

CopyPad uses Socket.io for real-time synchronization:

```javascript
// Connect and join a document room
socket.emit('join', 'document-path');

// Receive updates from other users
socket.on('update', (data) => {
  console.log('Content updated:', data.content);
});
```

## 🎨 Theming

CopyPad supports both light and dark themes:

- **Auto-detection**: Respects system preference
- **Manual toggle**: Click the sun/moon icon
- **Persistence**: Theme choice saved in localStorage

## 📱 Responsive Design

The UI adapts to different screen sizes:

- **Desktop**: Full-featured layout
- **Tablet**: Adjusted spacing
- **Mobile**: Stacked layout, touch-friendly buttons

## 🛡️ Security

- **Input Sanitization**: Prevents XSS attacks
- **Content Size Limit**: 1MB maximum per document
- **Privacy by Obscurity**: Documents are only accessible if you know the URL

## 📜 License

MIT License - feel free to use this project for any purpose.

---

Made with ❤️ using Node.js, Express, and Socket.io
