import Fastify from 'fastify';
import type { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import fastifyFormbody from '@fastify/formbody';
import rateLimit from '@fastify/rate-limit';

dotenv.config();

const app = Fastify({
  logger: true,
});

app.register(cors, {
  origin: ['https://calexia.es', 'https://n8n.calexia.es'],
});

app.register(fastifyFormbody);

await app.register(rateLimit, {
  max: 10,
  timeWindow: '1 minute',
});

// Guarda últimos mensajes por IP para evitar spam duplicado
const ipMessageMap = new Map<string, string>();

app.addHook('preHandler', (request, reply, done) => {
  const origin = request.headers.origin || request.headers.referer;

  if (!origin || (!origin.includes('calexia.es') && !origin.includes('n8n.calexia.es'))) {
    reply.status(403).redirect('https://calexia.es/403');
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

app.post('/api/chat', async (request: FastifyRequest, reply: FastifyReply) => {
  const ip = request.ip;

  // Validar body y estructura
  const body = request.body as any;
  if (!body || !Array.isArray(body.body) || body.body.length === 0) {
    return reply.code(400).send({ error: 'Invalid body' });
  }

  // Validar mensaje no vacío y longitud razonable
  const msg = body.body[0].chatInput;
  if (typeof msg !== 'string' || msg.trim() === '' || msg.length > 500) {
    return reply.code(400).send({ error: 'Invalid chatInput' });
  }

  // Anti-duplicado rápido
  const lastMsg = ipMessageMap.get(ip);
  if (lastMsg === msg) {
    return reply.code(429).send({ error: 'Duplicate message' });
  }
  ipMessageMap.set(ip, msg);
  setTimeout(() => ipMessageMap.delete(ip), 10 * 1000); // limpia en 10 segundos

  const payload = {
    ...body,
    secret: process.env.WEBHOOK_SECRET,
  };

  try {
    const response = await fetch(process.env.N8N_WEBHOOK_URL!, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-webhook-secret': process.env.WEBHOOK_SECRET_HEADER  || '',
       },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    return reply.send(data);
  } catch (error) {
    console.error('Error llamando a n8n:', error);
    return reply.status(500).send({ error: 'Error interno del servidor' });
  }
});

app.post('/api/form', async (request, reply) => {
  const { name, email, company, message } = request.body as any;

  // Validación básica
  if (
    !name ||
    !email ||
    !company ||
    !message ||
    typeof name !== 'string' ||
    typeof email !== 'string' ||
    typeof company !== 'string' ||
    typeof message !== 'string'
  ) {
    return reply.code(400).send({ error: 'Campos inválidos' });
  }

  // Sanitiza y valida email aquí si quieres (o en frontend)

  try {
    // Enviar datos al webhook n8n
    const n8nWebhookUrl = process.env.VITE_N8N_WEBHOOK_FORM_URL || '';

    const response = await fetch(n8nWebhookUrl, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-webhook-secret': process.env.WEBHOOK_SECRET_HEADER  || '',
    },
      body: JSON.stringify({ name, email, company, message }),
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('Error webhook n8n:', text);
      return reply.code(500).send({ error: 'Error interno al enviar datos' });
    }

    return reply.send({ success: true, message: 'Formulario enviado correctamente' });
  } catch (error) {
    console.error('Error enviando a webhook n8n:', error);
    return reply.code(500).send({ error: 'Error interno del servidor' });
  }
});

// ============================================
// NUEVA RUTA: Formulario Agente RAG
// ============================================
app.post('/api/form/agente-rag', async (request: FastifyRequest, reply: FastifyReply) => {
  const ip = request.ip;
  const body = request.body as any;

  // Validación de campos requeridos
  if (!body || typeof body !== 'object') {
    return reply.code(400).send({ 
      success: false,
      message: 'Datos inválidos',
      error: 'Invalid body structure' 
    });
  }

  const { nombre, apellido, email, empresaUrl } = body;

  // Validar campos obligatorios
  if (!nombre || !apellido || !email ||
      typeof nombre !== 'string' || 
      typeof apellido !== 'string' || 
      typeof email !== 'string') {
    return reply.code(400).send({ 
      success: false,
      message: 'Por favor, completa todos los campos obligatorios',
      error: 'Missing required fields' 
    });
  }

  // Validar formato de email
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return reply.code(400).send({ 
      success: false,
      message: 'El email no tiene un formato válido',
      error: 'Invalid email format' 
    });
  }

  // Validar longitud de campos
  if (nombre.length > 100 || apellido.length > 100 || email.length > 255) {
    return reply.code(400).send({ 
      success: false,
      message: 'Los campos exceden la longitud permitida',
      error: 'Field length exceeded' 
    });
  }

  // Validar URL de empresa si se proporciona
  if (empresaUrl && typeof empresaUrl === 'string' && empresaUrl.trim() !== '') {
    try {
      new URL(empresaUrl);
    } catch {
      return reply.code(400).send({ 
        success: false,
        message: 'La URL de la empresa no es válida',
        error: 'Invalid company URL' 
      });
    }
  }

  // Anti-duplicado: evitar envíos múltiples del mismo usuario
  const signature = `${ip}-${email}`;
  const lastSubmission = ipMessageMap.get(signature);
  if (lastSubmission) {
    return reply.code(429).send({ 
      success: false,
      message: 'Ya has enviado este formulario recientemente. Por favor, espera un momento.',
      error: 'Duplicate submission' 
    });
  }
  ipMessageMap.set(signature, Date.now().toString());
  setTimeout(() => ipMessageMap.delete(signature), 60 * 1000); // 1 minuto

  const payload = {
    nombre: nombre.trim(),
    apellido: apellido.trim(),
    email: email.trim().toLowerCase(),
    empresaUrl: empresaUrl?.trim() || null,
    timestamp: new Date().toISOString(),
    ip: ip,
    secret: process.env.WEBHOOK_SECRET,
  };

  try {
    // Asegúrate de agregar esta variable en tu .env
    const n8nWebhookUrl = process.env.N8N_WEBHOOK_AGENTE_RAG_URL;

    if (!n8nWebhookUrl) {
      console.error('N8N_WEBHOOK_AGENTE_RAG_URL no está configurado');
      return reply.code(500).send({ 
        success: false,
        message: 'Error de configuración del servidor',
        error: 'Webhook URL not configured' 
      });
    }

    const response = await fetch(n8nWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': process.env.WEBHOOK_SECRET_HEADER || '',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('Error webhook n8n (agente-rag):', text);
      return reply.code(500).send({ 
        success: false,
        message: 'Error al procesar el formulario',
        error: 'Webhook request failed' 
      });
    }

    const data = await response.json();

    return reply.send({ 
      success: true, 
      message: 'Formulario enviado correctamente',
      redirectUrl: '/video/agente-rag', // Ajusta según tu estructura
      data: data
    });

  } catch (error) {
    console.error('Error enviando a webhook n8n (agente-rag):', error);
    return reply.code(500).send({ 
      success: false,
      message: 'Error interno del servidor',
      error: 'Internal server error' 
    });
  }
});

app.post('/api/video', async (request: FastifyRequest, reply: FastifyReply) => {
  const ip = request.ip;

  // Validar body y estructura
  const body = request.body as any;
  if (!body || typeof body !== 'object') {
    return reply.code(400).send({ error: 'Invalid body' });
  }

  // Puedes adaptar la validación a tu payload (por ejemplo, videoUrl o similar)
  if (!body.videoUrl || typeof body.videoUrl !== 'string') {
    return reply.code(400).send({ error: 'Missing or invalid videoUrl' });
  }

  // Anti-duplicado rápido
  const lastMsg = ipMessageMap.get(ip);
  const signature = JSON.stringify(body);
  if (lastMsg === signature) {
    return reply.code(429).send({ error: 'Duplicate message' });
  }
  ipMessageMap.set(ip, signature);
  setTimeout(() => ipMessageMap.delete(ip), 10 * 1000);

  const payload = {
    ...body,
    secret: process.env.WEBHOOK_SECRET,
  };

  try {
    const response = await fetch(process.env.N8N_WEBHOOK_VIDEO_URL!, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': process.env.WEBHOOK_SECRET_HEADER || '',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    return reply.send(data);
  } catch (error) {
    console.error('Error llamando a n8n (video):', error);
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