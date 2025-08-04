// server.ts
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

const app = Fastify();
const PORT = Number(process.env.PORT) || 3001;

app.register(cors, {
  origin: ['https://calexia.es', 'https://n8n.calexia.es']
});

app.addHook('preHandler', (request, reply, done) => {
  const origin = request.headers.origin || request.headers.referer;

  if (!origin || (!origin.includes('calexia.es') && !origin.includes('n8n.calexia.es'))) {
    // reply.status(403).send({ error: 'Forbidden: origen no permitido' });
    reply.status(403).redirect('https://calexia.es/403');
    return;
  }

  done();
});

// Hook para bloquear hostname backend.calexia.es con redirección 403
app.addHook('onRequest', (request, reply, done) => {
  if (request.hostname === 'backend.calexia.es' && request.method === 'GET') {
    reply.status(403).redirect('https://calexia.es/403');
    return;
  }
  done();
});


app.post('/api/chat', async (request: FastifyRequest, reply: FastifyReply) => {
  const authHeader = request.headers.authorization;
  const token = authHeader?.split(' ')[1];

  if (!token || token !== process.env.JWT_TOKEN) {
    return reply.status(401).send({ error: 'Unauthorized' });
  }

  // Asegúrate que el body es de tipo JSON y no undefined
  const payload = {
    ...(request.body as object),
    secret: process.env.WEBHOOK_SECRET,
  };

  try {
    const response = await fetch(process.env.N8N_WEBHOOK_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    return reply.send(data);
  } catch (error) {
    console.error('Error llamando a n8n:', error);
    return reply.status(500).send({ error: 'Error interno del servidor' });
  }
});

// app.listen({ port: PORT }, (err) => {
app.listen({ port: Number(PORT), host: '0.0.0.0' }, (err: Error | null) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
