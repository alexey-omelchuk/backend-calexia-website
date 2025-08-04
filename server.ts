// server.ts
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import path from 'path';


dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({
  origin: ['https://calexia.es']
}));
app.use(express.json());

app.get('*', (req, res, next) => {
  if (req.hostname === 'backend.calexia.es') {
    return res.status(403).redirect('https://calexia.es/403');
  }
  next();
});

app.post('/api/chat', async (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.split(' ')[1];

  if (!token || token !== process.env.JWT_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const payload = {
    ...req.body,
    secret: process.env.WEBHOOK_SECRET,
  };


  try {
    const response = await fetch(process.env.N8N_WEBHOOK_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error llamando a n8n:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
