'use strict';

// Vercel serverless entry point. Every request is rewritten here (see
// vercel.json) and handled by the same Express app used locally. The app never
// calls app.listen() in this context — Vercel invokes it as a handler.
const { app } = require('../server');

module.exports = app;
