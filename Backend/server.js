const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = 3000;

// Security & Middlewares
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'DELETE', 'PUT', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', server: 'medcam', dbConnected: true });
});

// AI Health Guide Route
const {
    authenticateFirebaseUser,
    rateLimiter,
    validateHealthGuideInput,
    healthGuideRouteHandler
} = require('./aiHealthGuide');

app.post('/api/ai/health-guide', authenticateFirebaseUser, rateLimiter, validateHealthGuideInput, healthGuideRouteHandler);

// Download updated project zip package
app.get(['/download-zip', '/api/download-zip'], (req, res) => {
    const zipPath = path.join(__dirname, '../Frontend/medcam-project-updated.zip');
    res.download(zipPath, 'medcam-project-updated.zip', (err) => {
        if (err && !res.headersSent) {
            res.status(404).json({ success: false, message: 'Zip file not ready yet. Please try again in a few moments.' });
        }
    });
});

// Static frontend file serving
const frontendPath = path.join(__dirname, '../Frontend');
app.use(express.static(frontendPath));

// Catch-all SPA handler for Frontend pages
app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api')) {
        return next();
    }
    res.sendFile(path.join(frontendPath, 'index.html'));
});

// Global 404 Handler
app.use((req, res) => {
    res.status(404).json({ success: false, message: `API Endpoint ${req.originalUrl} not found.` });
});

// Start Server
if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 Production Backend API Server running on http://0.0.0.0:${PORT}`);
    });
}

module.exports = app;
