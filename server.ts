import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import path from 'path';

import type { Request, Response } from 'express';

dotenv.config();

const app = express();

// CORS solo para desarrollo
if (process.env.NODE_ENV !== 'production') {
  app.use(cors());
}

app.use(express.json());

const PORT = process.env.PORT || 4000;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL ?? '';
const JWT_TOKEN = process.env.JWT_TOKEN ?? '';

// API Routes - Cambiamos a /api/chat para evitar conflictos
app.post('/api/chat', async (req: Request, res: Response): Promise<void> => {
  if (!N8N_WEBHOOK_URL || !JWT_TOKEN) {
    res.status(500).json({ error: 'Configuración incompleta' });
    return;
  }

  try {
    const response = await fetch(N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${JWT_TOKEN}`,
      },
      body: JSON.stringify(req.body),
    });

    if (!response.ok) {
      const text = await response.text();
      res.status(response.status).send(text);
      return;
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error en webhook:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// Health check endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Servir archivos estáticos en producción
if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '../dist'); // Desde backend/dist/ hacia raíz/dist/
  
  // Servir archivos estáticos
  app.use(express.static(distPath));
  
  // Catchall handler: enviar index.html para rutas no encontradas (SPA)
  app.get('*', (req: Request, res: Response) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`✅ Servidor corriendo en puerto ${PORT}`);
  console.log(`🌍 Modo: ${process.env.NODE_ENV || 'development'}`);
  console.log(`📡 N8N Webhook configurado: ${N8N_WEBHOOK_URL ? '✅' : '❌'}`);
  console.log(`🔐 JWT Token configurado: ${JWT_TOKEN ? '✅' : '❌'}`);
});