import Fastify from 'fastify';
import type { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import fastifyFormbody from '@fastify/formbody';

dotenv.config();

const app = Fastify({
  logger: true,
});

app.register(cors, {
  origin: ['https://calexia.es', 'https://n8n.calexia.es'],
});

app.register(fastifyFormbody);

app.addHook('preHandler', (request, reply, done) => {
  const origin = request.headers.origin || request.headers.referer;

  if (!origin || (!origin.includes('calexia.es') && !origin.includes('n8n.calexia.es'))) {
    reply.status(403).redirect('https://calexia.es/403');
    // No llamar done() aquí porque ya se envió respuesta
    return;
  }

  done();
});

app.addHook('onRequest', (request, reply, done) => {
  if (request.hostname === 'backend.calexia.es' && request.method === 'GET') {
    reply.status(403).redirect('https://calexia.es/403');
    return;
  }
  done();
});

interface ChatPayload {
  body: Array<{
    sessionId: string;
    action: string;
    chatInput: string;
  }>;
}

app.post('/api/chat', async (request: FastifyRequest, reply: FastifyReply) => {
//   const authHeader = request.headers.authorization;
//   const token = authHeader?.split(' ')[1];

//   if (!token || token !== process.env.JWT_TOKEN) {
//     return reply.status(401).send({ error: 'Unauthorized' });
//   }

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

const PORT = Number(process.env.PORT) || 3001;

app.listen({ port: PORT, host: '0.0.0.0' }, (err) => {
  if (err) {
    app.log.error(err);
    process.exit(1);
  }
  app.log.info(`Servidor escuchando en http://localhost:${PORT}`);
});
