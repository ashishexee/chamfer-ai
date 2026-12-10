import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { handleGenerate, handleUpdateParams, handleListProviders, handleGetSession, handleDeleteSession, handleClarify } from './routes/generate';
import { router as authRouter } from './routes/auth.routes';
import { router as linkRouter } from './routes/link.routes';
import { router as chatRouter } from './routes/chat.routes';
import { router as modelsRouter } from './routes/models.routes';

import { router as exportRouter } from './routes/export.routes';
import { assertB2Config } from './services/artifactStore';
import { authMiddleware } from './middleware/auth';
import { config } from './config';

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ai-server', timestamp: new Date().toISOString() });
});
app.get('/api/providers', handleListProviders);
app.post('/api/generate', authMiddleware, handleGenerate);
app.post('/api/clarify', authMiddleware, handleClarify);
app.post('/api/update-params', authMiddleware, handleUpdateParams);
app.get('/api/sessions/:id', authMiddleware, handleGetSession);
app.delete('/api/sessions/:id', authMiddleware, handleDeleteSession);

// Auth + chat + models
app.use('/api/auth', authRouter);
app.use('/api/auth', linkRouter);
app.use('/api/chat', chatRouter);
app.use('/api/models', modelsRouter);
app.use('/api/export', exportRouter);

if (process.env.NODE_ENV !== 'test') {
  assertB2Config();
  app.listen(config.port, () => {
    console.log(`AI server on port ${config.port}`);
    console.log(`CAD server at ${config.cadServerUrl}`);
  });
}

export default app;
