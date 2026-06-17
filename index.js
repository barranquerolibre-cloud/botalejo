import "dotenv/config";
import TelegramBot from "node-telegram-bot-api";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* =====================================================
   DIEGO ABOGADO BOT — Telegram Bot
   Tema: Derecho Administrativo Colombiano
   Proyecto académico
   Autor: Diego Alejandro Escobar Carmona
   ===================================================== */

const BOT_TOKEN = process.env.BOT_TOKEN;
const APP_NAME = process.env.APP_NAME || "Diego Abogado Bot";
const OWNER_ID = process.env.OWNER_ID || null;

if (!BOT_TOKEN) {
  console.error("❌ Falta BOT_TOKEN en el archivo .env");
  process.exit(1);
}

/* =====================================================
   INFORMACIÓN DEL CREADOR
   ===================================================== */

const CREATOR_INFO = {
  nombre: "Diego Alejandro Escobar Carmona",
  cedula: "8030901",
  direccion: "Carrera 27B # 39A Sur - 57",
  area: "Derecho Administrativo Colombiano",
  materia: "Especialización en Inteligencia Artificial en Derecho",
  proyecto:
    "Bot académico de Telegram para consultas informativas sobre Derecho Administrativo Colombiano",
};

function formatCreatorInfo() {
  return `👨‍💻 Información del creador del bot

Nombre:
${CREATOR_INFO.nombre}

Cédula:
${CREATOR_INFO.cedula}

Dirección:
${CREATOR_INFO.direccion}

Área temática:
${CREATOR_INFO.area}

Materia de desarrollo:
${CREATOR_INFO.materia}

Proyecto:
${CREATOR_INFO.proyecto}

📌 Este bot fue desarrollado como herramienta académica para demostrar el uso de automatización conversacional e inteligencia artificial aplicada al estudio del Derecho Administrativo.`;
}

/* =====================================================
   CONFIGURACIÓN DEL BOT
   ===================================================== */

const bot = new TelegramBot(BOT_TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
});

/* =====================================================
   SERVIDOR EXPRESS PARA RENDER
   ===================================================== */

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
  res.status(200).send(`${APP_NAME} activo ✅`);
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    bot: APP_NAME,
    topic: "Derecho Administrativo Colombiano",
    creator: CREATOR_INFO.nombre,
    uptime: process.uptime(),
    date: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`🌐 Servidor HTTP activo en puerto ${PORT}`);
});

/* =====================================================
   CONFIGURACIÓN GENERAL
   ===================================================== */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_DIR = path.join(__dirname, "logs");
const LOG_FILE = path.join(LOG_DIR, "questions.jsonl");

if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

const stats = {
  startedAt: new Date(),
  totalMessages: 0,
  totalQuestions: 0,
  totalCallbacks: 0,
  totalErrors: 0,
};

const userRateLimit = new Map();
const quizSessions = new Map();

const DISCLAIMER =
  "\n\n📌 Nota importante: Esta respuesta tiene fines informativos y académicos. No constituye asesoría jurídica personalizada ni reemplaza la consulta con un abogado.";

const SHORT_DISCLAIMER =
  "📌 Información académica y orientativa. No reemplaza asesoría jurídica profesional.";

/* =====================================================
   UTILIDADES
   ===================================================== */

function normalizeText(text = "") {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function logQuestion(msg, detectedTopic = null) {
  const log = {
    date: new Date().toISOString(),
    chatId: msg.chat?.id,
    userId: msg.from?.id,
    username: msg.from?.username || null,
    firstName: msg.from?.first_name || null,
    text: msg.text || null,
    detectedTopic,
  };

  fs.appendFileSync(LOG_FILE, JSON.stringify(log) + "\n", "utf8");
}

function isOwner(userId) {
  if (!OWNER_ID) return false;
  return String(userId) === String(OWNER_ID);
}

function checkRateLimit(userId) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxMessages = 18;

  const current = userRateLimit.get(userId) || {
    count: 0,
    start: now,
  };

  if (now - current.start > windowMs) {
    userRateLimit.set(userId, {
      count: 1,
      start: now,
    });
    return true;
  }

  current.count += 1;
  userRateLimit.set(userId, current);

  return current.count <= maxMessages;
}

function buildMainKeyboard() {
  return {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "📚 Ver temas", callback_data: "menu:topics" },
          { text: "📖 Glosario", callback_data: "menu:glossary" },
        ],
        [
          { text: "🧠 Quiz", callback_data: "quiz:start" },
          { text: "⚖️ Caso práctico", callback_data: "menu:case" },
        ],
        [
          { text: "👨‍💻 Creador", callback_data: "menu:creator" },
          { text: "🔎 Fuentes", callback_data: "menu:sources" },
        ],
        [{ text: "ℹ️ Ayuda", callback_data: "menu:help" }],
      ],
    },
  };
}

function buildTopicsKeyboard() {
  const rows = TOPICS.map((topic) => [
    {
      text: topic.button,
      callback_data: `topic:${topic.id}`,
    },
  ]);

  rows.push([{ text: "⬅️ Volver al inicio", callback_data: "menu:home" }]);

  return {
    reply_markup: {
      inline_keyboard: rows,
    },
  };
}

function sendLongMessage(chatId, text, options = {}) {
  const limit = 3900;

  if (text.length <= limit) {
    return bot.sendMessage(chatId, text, options);
  }

  const chunks = [];
  let current = "";

  for (const paragraph of text.split("\n\n")) {
    if ((current + "\n\n" + paragraph).length > limit) {
      chunks.push(current);
      current = paragraph;
    } else {
      current += current ? "\n\n" + paragraph : paragraph;
    }
  }

  if (current) chunks.push(current);

  return chunks.reduce((promise, chunk) => {
    return promise.then(() => bot.sendMessage(chatId, chunk, options));
  }, Promise.resolve());
}

/* =====================================================
   BASE DE CONOCIMIENTO — DERECHO ADMINISTRATIVO
   ===================================================== */

const TOPICS = [
  {
    id: "derecho_administrativo",
    button: "🏛️ Derecho Administrativo",
    title: "Concepto de Derecho Administrativo",
    keywords: [
      "derecho administrativo",
      "administrativo",
      "administracion publica",
      "funcion publica",
      "estado",
    ],
    answer: `🏛️ Derecho Administrativo

El Derecho Administrativo es la rama del derecho público que regula la organización, funcionamiento, actividad y control de la administración pública, así como las relaciones entre el Estado, las entidades públicas y los particulares.

En términos simples, estudia cómo actúan las autoridades administrativas, cuáles son sus límites, qué derechos tienen los ciudadanos frente al Estado y qué mecanismos existen para controlar las decisiones administrativas.

Aspectos clave:
• Regula la actividad de entidades públicas.
• Define competencias de autoridades administrativas.
• Protege derechos de los ciudadanos frente a la administración.
• Establece procedimientos para tomar decisiones estatales.
• Permite controlar actos, omisiones y actuaciones administrativas.

Ejemplo:
Cuando una alcaldía expide una resolución, impone una sanción, responde un derecho de petición o celebra un contrato estatal, actúa dentro del ámbito del Derecho Administrativo.`,
  },
  {
    id: "acto_administrativo",
    button: "📄 Acto administrativo",
    title: "Acto administrativo",
    keywords: [
      "acto administrativo",
      "actos administrativos",
      "resolucion",
      "decreto",
      "decision administrativa",
      "acto particular",
      "acto general",
    ],
    answer: `📄 Acto administrativo

El acto administrativo es una manifestación de voluntad de la administración pública, emitida en ejercicio de una función administrativa, que produce efectos jurídicos.

Puede crear, modificar o extinguir situaciones jurídicas.

Características principales:
• Proviene de una autoridad administrativa.
• Produce efectos jurídicos.
• Debe respetar la Constitución y la ley.
• Puede ser de carácter general o particular.
• Puede ser objeto de recursos o control judicial.

Ejemplos:
• Una resolución que concede o niega una licencia.
• Un decreto expedido por una alcaldía.
• Una sanción administrativa.
• Un acto que nombra a un funcionario.
• Una decisión que resuelve un derecho de petición.

Elementos importantes:
• Competencia.
• Objeto.
• Motivación.
• Finalidad.
• Forma.
• Procedimiento.`,
  },
  {
    id: "procedimiento",
    button: "🧭 Procedimiento administrativo",
    title: "Procedimiento administrativo",
    keywords: [
      "procedimiento administrativo",
      "cpaca",
      "tramite administrativo",
      "actuacion administrativa",
      "debido proceso administrativo",
    ],
    answer: `🧭 Procedimiento administrativo

El procedimiento administrativo es el conjunto de etapas, reglas y actuaciones que debe seguir una entidad pública para adoptar una decisión administrativa.

Su finalidad es garantizar que la administración actúe de manera ordenada, transparente, legal y respetando los derechos de las personas.

Principios importantes:
• Debido proceso.
• Publicidad.
• Eficacia.
• Economía.
• Celeridad.
• Imparcialidad.
• Buena fe.
• Participación.
• Transparencia.

Ejemplo:
Si una entidad inicia un proceso sancionatorio contra un ciudadano o una empresa, debe comunicar los cargos, permitir la defensa, valorar pruebas y tomar una decisión motivada.

El procedimiento administrativo evita que las autoridades decidan de forma arbitraria.`,
  },
  {
    id: "derecho_peticion",
    button: "✉️ Derecho de petición",
    title: "Derecho de petición",
    keywords: [
      "derecho de peticion",
      "peticion",
      "solicitud a entidad",
      "respuesta entidad",
      "termino de respuesta",
      "pqrs",
    ],
    answer: `✉️ Derecho de petición

El derecho de petición es el mecanismo que permite a cualquier persona presentar solicitudes respetuosas ante autoridades públicas o particulares en ciertos casos, y obtener una respuesta oportuna, clara, completa y de fondo.

Sirve para:
• Solicitar información.
• Pedir documentos.
• Presentar quejas.
• Formular reclamos.
• Solicitar actuaciones administrativas.
• Consultar sobre competencias o trámites.

La respuesta no siempre tiene que ser favorable, pero sí debe ser:
• Oportuna.
• Clara.
• De fondo.
• Congruente con lo solicitado.
• Debidamente comunicada.

Ejemplo:
Una persona puede presentar un derecho de petición ante una alcaldía solicitando información sobre una licencia, un trámite, una sanción o un contrato público.`,
  },
  {
    id: "recursos",
    button: "🔁 Recursos administrativos",
    title: "Recursos en vía administrativa",
    keywords: [
      "recurso de reposicion",
      "recurso de apelacion",
      "recurso de queja",
      "recursos administrativos",
      "via gubernativa",
      "impugnar acto",
    ],
    answer: `🔁 Recursos administrativos

Los recursos administrativos son mecanismos que permiten solicitar a la administración que revise una decisión tomada mediante acto administrativo.

Los más conocidos son:
• Recurso de reposición.
• Recurso de apelación.
• Recurso de queja.

Finalidad:
• Corregir errores de hecho o de derecho.
• Solicitar una nueva valoración.
• Garantizar el derecho de defensa.
• Agotar la vía administrativa cuando corresponda.

Ejemplo:
Si una entidad impone una sanción administrativa, la persona afectada puede presentar recurso de reposición ante la misma autoridad y, si procede, apelación ante el superior jerárquico.

Estos recursos son una garantía del debido proceso administrativo.`,
  },
  {
    id: "contratacion_estatal",
    button: "🤝 Contratación estatal",
    title: "Contratación estatal",
    keywords: [
      "contratacion estatal",
      "contrato estatal",
      "licitacion",
      "seleccion abreviada",
      "contratacion directa",
      "secop",
      "contrato publico",
    ],
    answer: `🤝 Contratación estatal

La contratación estatal es el conjunto de reglas que regula la forma en que las entidades públicas celebran contratos para cumplir sus fines institucionales.

Busca garantizar:
• Transparencia.
• Selección objetiva.
• Planeación.
• Responsabilidad.
• Economía.
• Publicidad.
• Igualdad entre oferentes.

Modalidades frecuentes:
• Licitación pública.
• Selección abreviada.
• Concurso de méritos.
• Contratación directa.
• Mínima cuantía.

Ejemplo:
Cuando una alcaldía contrata la construcción de una vía, la compra de equipos, la prestación de servicios profesionales o el suministro de bienes, debe cumplir reglas de contratación estatal.

La contratación estatal es clave porque administra recursos públicos y debe proteger el interés general.`,
  },
  {
    id: "responsabilidad_estado",
    button: "⚖️ Responsabilidad del Estado",
    title: "Responsabilidad patrimonial del Estado",
    keywords: [
      "responsabilidad del estado",
      "daño antijuridico",
      "reparacion directa",
      "falla del servicio",
      "perjuicios",
      "indemnizacion estado",
    ],
    answer: `⚖️ Responsabilidad patrimonial del Estado

La responsabilidad del Estado surge cuando una persona sufre un daño antijurídico imputable a una entidad pública, por acción u omisión de la administración.

Elementos generales:
• Existencia de un daño.
• Que el daño sea antijurídico.
• Que pueda imputarse al Estado.
• Relación entre la actuación u omisión estatal y el daño.

Títulos o fundamentos frecuentes:
• Falla del servicio.
• Daño especial.
• Riesgo excepcional.
• Privación injusta de la libertad, según el caso.
• Omisión administrativa.

Ejemplo:
Si una persona resulta afectada por una omisión grave en el mantenimiento de una vía pública, puede analizarse una posible responsabilidad estatal.

En el ámbito judicial, uno de los medios de control relacionados es la reparación directa.`,
  },
  {
    id: "revocatoria",
    button: "🧾 Revocatoria directa",
    title: "Revocatoria directa",
    keywords: [
      "revocatoria directa",
      "revocar acto",
      "revocacion acto administrativo",
      "acto ilegal",
      "acto contrario a la constitucion",
    ],
    answer: `🧾 Revocatoria directa

La revocatoria directa es un mecanismo mediante el cual la administración puede dejar sin efectos un acto administrativo, bajo ciertas causales y condiciones.

Puede proceder, por ejemplo, cuando:
• El acto es contrario a la Constitución o la ley.
• No está conforme con el interés público o social.
• Causa agravio injustificado a una persona.

Puntos importantes:
• No todos los actos pueden revocarse libremente.
• En actos particulares que reconocen derechos, pueden existir límites y necesidad de consentimiento.
• Deben respetarse el debido proceso y la seguridad jurídica.

Ejemplo:
Una entidad puede revisar un acto administrativo que fue expedido con error evidente o que resulta contrario al ordenamiento jurídico.`,
  },
  {
    id: "silencio",
    button: "🤐 Silencio administrativo",
    title: "Silencio administrativo",
    keywords: [
      "silencio administrativo",
      "silencio positivo",
      "silencio negativo",
      "no respondieron",
      "entidad no responde",
    ],
    answer: `🤐 Silencio administrativo

El silencio administrativo ocurre cuando la administración no responde dentro del término legal una solicitud, recurso o trámite.

Puede tener efectos distintos según la norma aplicable:
• Silencio administrativo negativo.
• Silencio administrativo positivo.

En muchos casos, el silencio negativo permite entender negada la solicitud para acudir a otros mecanismos de defensa. En otros casos específicos, la ley puede reconocer efectos positivos.

Ejemplo:
Si una entidad no responde un recurso dentro del plazo legal, puede analizarse si opera algún efecto jurídico por silencio administrativo.

No todo silencio genera los mismos efectos, por eso debe revisarse el caso concreto y la norma aplicable.`,
  },
  {
    id: "control_judicial",
    button: "🏛️ Control judicial",
    title: "Control judicial de la administración",
    keywords: [
      "control judicial",
      "medio de control",
      "nulidad",
      "nulidad y restablecimiento",
      "reparacion directa",
      "accion administrativa",
      "jurisdiccion contenciosa",
    ],
    answer: `🏛️ Control judicial de la administración

El control judicial permite que los jueces revisen la legalidad de actos, actuaciones, omisiones, operaciones administrativas y contratos de la administración.

Algunos medios de control conocidos:
• Nulidad.
• Nulidad y restablecimiento del derecho.
• Reparación directa.
• Controversias contractuales.
• Protección de derechos e intereses colectivos.
• Cumplimiento de normas con fuerza material de ley o actos administrativos.

Ejemplo:
Si una entidad expide un acto administrativo que afecta a una persona y esta considera que es ilegal, puede estudiar la posibilidad de acudir a la jurisdicción de lo contencioso administrativo.

Este control es fundamental para evitar arbitrariedades y garantizar el sometimiento de la administración a la ley.`,
  },
];

const GLOSSARY = [
  {
    term: "Administración pública",
    definition:
      "Conjunto de entidades, autoridades y organismos encargados de cumplir funciones administrativas del Estado.",
  },
  {
    term: "Acto administrativo",
    definition:
      "Manifestación de voluntad de la administración que produce efectos jurídicos.",
  },
  {
    term: "Procedimiento administrativo",
    definition:
      "Conjunto de etapas y reglas que sigue una entidad pública para adoptar una decisión.",
  },
  {
    term: "Derecho de petición",
    definition:
      "Facultad de presentar solicitudes respetuosas y obtener respuesta oportuna, clara y de fondo.",
  },
  {
    term: "Recurso de reposición",
    definition:
      "Mecanismo para pedir a la misma autoridad que revise su decisión.",
  },
  {
    term: "Recurso de apelación",
    definition:
      "Mecanismo para pedir que el superior jerárquico revise una decisión administrativa.",
  },
  {
    term: "Silencio administrativo",
    definition:
      "Efecto jurídico que puede producirse cuando una entidad no responde dentro del término legal.",
  },
  {
    term: "Contratación estatal",
    definition:
      "Régimen que regula los contratos celebrados por entidades públicas.",
  },
  {
    term: "Daño antijurídico",
    definition:
      "Daño que una persona no está obligada jurídicamente a soportar y que puede generar responsabilidad estatal.",
  },
];

const QUIZ_QUESTIONS = [
  {
    question: "¿Qué regula principalmente el Derecho Administrativo?",
    options: [
      "Las relaciones familiares",
      "La actividad de la administración pública y su relación con los particulares",
      "Únicamente los contratos privados",
      "Solo los delitos cometidos por servidores públicos",
    ],
    correct: 1,
    explanation:
      "El Derecho Administrativo regula la organización y actividad de la administración pública, así como sus relaciones con los ciudadanos.",
  },
  {
    question: "¿Qué es un acto administrativo?",
    options: [
      "Una conversación informal con un funcionario",
      "Una decisión de la administración que produce efectos jurídicos",
      "Un contrato laboral privado",
      "Una opinión sin consecuencias jurídicas",
    ],
    correct: 1,
    explanation:
      "El acto administrativo es una manifestación de voluntad de la administración que produce efectos jurídicos.",
  },
  {
    question: "¿Qué debe garantizar un procedimiento administrativo?",
    options: [
      "Arbitrariedad",
      "Secreto absoluto",
      "Debido proceso y respeto por los derechos de los interesados",
      "Ausencia de motivación",
    ],
    correct: 2,
    explanation:
      "El procedimiento administrativo debe respetar el debido proceso, la defensa, la legalidad y la transparencia.",
  },
  {
    question: "¿Para qué sirve el derecho de petición?",
    options: [
      "Para solicitar información, documentos o actuaciones y recibir respuesta",
      "Para reemplazar una demanda judicial siempre",
      "Para crear una empresa privada",
      "Para eliminar sanciones automáticamente",
    ],
    correct: 0,
    explanation:
      "El derecho de petición permite presentar solicitudes respetuosas y obtener respuesta oportuna y de fondo.",
  },
  {
    question: "¿Cuál es una modalidad común de contratación estatal?",
    options: [
      "Licitación pública",
      "Contrato verbal familiar",
      "Sucesión intestada",
      "Compraventa doméstica informal",
    ],
    correct: 0,
    explanation:
      "La licitación pública es una de las modalidades más reconocidas dentro de la contratación estatal.",
  },
];

/* =====================================================
   DETECCIÓN DE INTENCIONES
   ===================================================== */

function detectTopic(text) {
  const clean = normalizeText(text);
  let bestTopic = null;
  let bestScore = 0;

  for (const topic of TOPICS) {
    let score = 0;

    for (const keyword of topic.keywords) {
      const cleanKeyword = normalizeText(keyword);

      if (clean.includes(cleanKeyword)) {
        score += cleanKeyword.split(" ").length >= 2 ? 3 : 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  return bestScore > 0 ? bestTopic : null;
}

function detectGreeting(text) {
  const clean = normalizeText(text);
  return [
    "hola",
    "buenas",
    "buenos dias",
    "buenas tardes",
    "buenas noches",
    "hey",
    "ola",
  ].some((item) => clean === item || clean.startsWith(`${item} `));
}

function detectThanks(text) {
  const clean = normalizeText(text);
  return ["gracias", "muchas gracias", "ok gracias", "listo gracias"].some(
    (item) => clean.includes(item)
  );
}

function detectCaseRequest(text) {
  const clean = normalizeText(text);
  return (
    clean.includes("caso") ||
    clean.includes("ejemplo") ||
    clean.includes("situacion") ||
    clean.includes("problema legal") ||
    clean.includes("entidad no me responde") ||
    clean.includes("me sancionaron")
  );
}

function detectCreatorRequest(text) {
  const clean = normalizeText(text);

  return (
    clean.includes("creador") ||
    clean.includes("autor") ||
    clean.includes("desarrollador") ||
    clean.includes("quien hizo") ||
    clean.includes("quien creo") ||
    clean.includes("datos del creador") ||
    clean.includes("informacion del creador") ||
    clean.includes("diego alejandro") ||
    clean.includes("escobar carmona")
  );
}

/* =====================================================
   FORMATEADORES
   ===================================================== */

function formatTopicAnswer(topic) {
  return `${topic.answer}${DISCLAIMER}`;
}

function formatTopicsList() {
  return `📚 Temas principales de ${APP_NAME}

Puedes tocar un tema o escribir tu pregunta directamente:

${TOPICS.map((topic, index) => `${index + 1}. ${topic.title}`).join("\n")}

Ejemplos de preguntas:
• ¿Qué es un acto administrativo?
• ¿Qué es el derecho de petición?
• ¿Qué es la contratación estatal?
• ¿Qué es la responsabilidad del Estado?
• ¿Qué recursos administrativos existen?`;
}

function formatGlossary() {
  return `📖 Glosario básico de Derecho Administrativo

${GLOSSARY.map((item) => `• ${item.term}: ${item.definition}`).join("\n\n")}

Puedes preguntarme por cualquiera de estos conceptos.`;
}

function formatSources() {
  return `🔎 Fuentes recomendadas para estudiar Derecho Administrativo Colombiano

Para una versión académica del bot, se recomienda contrastar las respuestas con:

• Constitución Política de Colombia.
• Código de Procedimiento Administrativo y de lo Contencioso Administrativo.
• Ley 1437 de 2011.
• Ley 80 de 1993 y normas de contratación estatal.
• Ley 1755 de 2015 sobre derecho de petición.
• Jurisprudencia del Consejo de Estado.
• Jurisprudencia de la Corte Constitucional.
• SUIN-Juriscol.
• Secretaría del Senado.
• Material de clase o bibliografía entregada por el docente.

${SHORT_DISCLAIMER}`;
}

function formatHelp() {
  return `ℹ️ Cómo usar ${APP_NAME}

Puedes escribirme preguntas normales como:

• ¿Qué es un acto administrativo?
• ¿Qué es el derecho de petición?
• ¿Qué recursos administrativos existen?
• ¿Qué es la contratación estatal?
• ¿Qué es la responsabilidad del Estado?
• ¿Qué es el silencio administrativo?
• ¿Quién es el creador del bot?

Comandos disponibles:
/start - Iniciar el bot
/temas - Ver temas disponibles
/glosario - Ver conceptos clave
/quiz - Practicar con preguntas
/caso - Ver cómo plantear un caso práctico
/fuentes - Ver fuentes recomendadas
/creador - Ver información del creador
/disclaimer - Ver aviso legal

${SHORT_DISCLAIMER}`;
}

function formatCaseGuide() {
  return `⚖️ Análisis orientativo de casos prácticos

Para que pueda ayudarte mejor, escribe tu caso con esta estructura:

1. ¿Qué entidad pública interviene?
2. ¿Qué decisión, trámite, sanción u omisión ocurrió?
3. ¿Existe acto administrativo, resolución, derecho de petición o contrato estatal?
4. ¿Cuándo fue notificada la decisión?
5. ¿Qué necesitas entender: recurso, término, nulidad, responsabilidad, petición o contratación?

Ejemplo:
"Una entidad pública me impuso una sanción mediante resolución y quiero saber qué recursos administrativos puedo presentar."

Yo puedo orientarte sobre conceptos aplicables, posibles rutas de análisis y documentos que deberías revisar.

${SHORT_DISCLAIMER}`;
}

function formatDisclaimer() {
  return `📌 Aviso legal

${APP_NAME} es un bot académico e informativo sobre Derecho Administrativo Colombiano.

Sus respuestas:
• No constituyen asesoría jurídica personalizada.
• No reemplazan la consulta con un abogado.
• No garantizan una solución para casos concretos.
• Deben ser verificadas con fuentes oficiales y normativa vigente.

Para decisiones legales reales, términos procesales, recursos, sanciones, demandas o conflictos con entidades públicas, consulta con un profesional del derecho.`;
}

/* =====================================================
   COMANDOS
   ===================================================== */

bot.onText(/^\/start$/, async (msg) => {
  stats.totalMessages += 1;

  const chatId = msg.chat.id;
  const name = msg.from?.first_name || "bienvenido";

  await bot.sendMessage(
    chatId,
    `👋 Hola, ${name}. Soy ${APP_NAME}.

Soy un asistente académico sobre Derecho Administrativo Colombiano.

Puedo ayudarte con:
• Actos administrativos.
• Procedimiento administrativo.
• Derecho de petición.
• Recursos administrativos.
• Contratación estatal.
• Responsabilidad del Estado.
• Revocatoria directa.
• Silencio administrativo.
• Control judicial de la administración.

También puedes consultar la información del creador con:
/creador

${SHORT_DISCLAIMER}`,
    buildMainKeyboard()
  );
});

bot.onText(/^\/temas$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatTopicsList(), buildTopicsKeyboard());
});

bot.onText(/^\/glosario$/, async (msg) => {
  stats.totalMessages += 1;
  await sendLongMessage(msg.chat.id, formatGlossary(), buildMainKeyboard());
});

bot.onText(/^\/ayuda$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatHelp(), buildMainKeyboard());
});

bot.onText(/^\/fuentes$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatSources(), buildMainKeyboard());
});

bot.onText(/^\/caso$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCaseGuide(), buildMainKeyboard());
});

bot.onText(/^\/creador$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCreatorInfo(), buildMainKeyboard());
});

bot.onText(/^\/autor$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatCreatorInfo(), buildMainKeyboard());
});

bot.onText(/^\/disclaimer$/, async (msg) => {
  stats.totalMessages += 1;
  await bot.sendMessage(msg.chat.id, formatDisclaimer(), buildMainKeyboard());
});

bot.onText(/^\/quiz$/, async (msg) => {
  stats.totalMessages += 1;
  await startQuiz(msg.chat.id);
});

bot.onText(/^\/stats$/, async (msg) => {
  if (!isOwner(msg.from.id)) {
    await bot.sendMessage(
      msg.chat.id,
      "⛔ Este comando solo está disponible para el administrador."
    );
    return;
  }

  const uptimeMs = Date.now() - stats.startedAt.getTime();
  const uptimeMinutes = Math.floor(uptimeMs / 1000 / 60);

  await bot.sendMessage(
    msg.chat.id,
    `📊 Estadísticas del bot

Inicio: ${stats.startedAt.toLocaleString("es-CO")}
Tiempo activo: ${uptimeMinutes} minutos
Mensajes recibidos: ${stats.totalMessages}
Preguntas procesadas: ${stats.totalQuestions}
Botones usados: ${stats.totalCallbacks}
Errores: ${stats.totalErrors}

Archivo de logs:
${LOG_FILE}`
  );
});

/* =====================================================
   QUIZ INTERACTIVO
   ===================================================== */

async function startQuiz(chatId) {
  quizSessions.set(chatId, {
    current: 0,
    score: 0,
    active: true,
  });

  await bot.sendMessage(
    chatId,
    `🧠 Iniciemos un quiz corto de Derecho Administrativo.

Son ${QUIZ_QUESTIONS.length} preguntas. Responde tocando una opción.`
  );

  await sendQuizQuestion(chatId);
}

async function sendQuizQuestion(chatId) {
  const session = quizSessions.get(chatId);

  if (!session || !session.active) {
    await bot.sendMessage(chatId, "No tienes un quiz activo. Usa /quiz para iniciar.");
    return;
  }

  const question = QUIZ_QUESTIONS[session.current];

  const keyboard = question.options.map((option, index) => [
    {
      text: option,
      callback_data: `quiz:answer:${session.current}:${index}`,
    },
  ]);

  await bot.sendMessage(
    chatId,
    `Pregunta ${session.current + 1}/${QUIZ_QUESTIONS.length}

${question.question}`,
    {
      reply_markup: {
        inline_keyboard: keyboard,
      },
    }
  );
}

async function handleQuizAnswer(query) {
  const chatId = query.message.chat.id;
  const userAnswer = Number(query.data.split(":")[3]);
  const session = quizSessions.get(chatId);

  if (!session || !session.active) {
    await bot.answerCallbackQuery(query.id, {
      text: "No tienes un quiz activo.",
    });
    return;
  }

  const question = QUIZ_QUESTIONS[session.current];
  const isCorrect = userAnswer === question.correct;

  if (isCorrect) {
    session.score += 1;
  }

  await bot.answerCallbackQuery(query.id, {
    text: isCorrect ? "✅ Correcto" : "❌ Incorrecto",
  });

  await bot.sendMessage(
    chatId,
    `${isCorrect ? "✅ Correcto." : "❌ Incorrecto."}

${question.explanation}`
  );

  session.current += 1;

  if (session.current >= QUIZ_QUESTIONS.length) {
    session.active = false;

    const result = `🏁 Quiz finalizado

Puntaje: ${session.score}/${QUIZ_QUESTIONS.length}

${
  session.score === QUIZ_QUESTIONS.length
    ? "Excelente dominio de los conceptos básicos."
    : session.score >= 3
      ? "Buen resultado. Puedes reforzar algunos conceptos con /temas."
      : "Te recomiendo repasar el glosario y los temas principales."
}`;

    quizSessions.delete(chatId);

    await bot.sendMessage(chatId, result, buildMainKeyboard());
    return;
  }

  quizSessions.set(chatId, session);
  await sendQuizQuestion(chatId);
}

/* =====================================================
   BOTONES INLINE
   ===================================================== */

bot.on("callback_query", async (query) => {
  try {
    stats.totalCallbacks += 1;

    const chatId = query.message.chat.id;
    const data = query.data;

    if (data === "menu:home") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(
        chatId,
        `🏠 Menú principal de ${APP_NAME}

Selecciona una opción o escribe tu pregunta directamente.`,
        buildMainKeyboard()
      );
      return;
    }

    if (data === "menu:topics") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatTopicsList(), buildTopicsKeyboard());
      return;
    }

    if (data === "menu:glossary") {
      await bot.answerCallbackQuery(query.id);
      await sendLongMessage(chatId, formatGlossary(), buildMainKeyboard());
      return;
    }

    if (data === "menu:help") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatHelp(), buildMainKeyboard());
      return;
    }

    if (data === "menu:sources") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatSources(), buildMainKeyboard());
      return;
    }

    if (data === "menu:case") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatCaseGuide(), buildMainKeyboard());
      return;
    }

    if (data === "menu:creator") {
      await bot.answerCallbackQuery(query.id);
      await bot.sendMessage(chatId, formatCreatorInfo(), buildMainKeyboard());
      return;
    }

    if (data === "quiz:start") {
      await bot.answerCallbackQuery(query.id);
      await startQuiz(chatId);
      return;
    }

    if (data.startsWith("quiz:answer")) {
      await handleQuizAnswer(query);
      return;
    }

    if (data.startsWith("topic:")) {
      const topicId = data.replace("topic:", "");
      const topic = TOPICS.find((item) => item.id === topicId);

      await bot.answerCallbackQuery(query.id);

      if (!topic) {
        await bot.sendMessage(chatId, "No encontré ese tema. Usa /temas para ver la lista.");
        return;
      }

      await sendLongMessage(chatId, formatTopicAnswer(topic), buildTopicsKeyboard());
      return;
    }

    await bot.answerCallbackQuery(query.id, {
      text: "Opción no reconocida.",
    });
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error en callback_query:", error);
  }
});

/* =====================================================
   RESPUESTAS A MENSAJES LIBRES
   ===================================================== */

bot.on("message", async (msg) => {
  try {
    stats.totalMessages += 1;

    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    const text = msg.text;

    if (!text || text.startsWith("/")) return;

    if (!checkRateLimit(userId)) {
      await bot.sendMessage(
        chatId,
        "⏳ Estás enviando muchas preguntas muy rápido. Espera un momento y vuelve a intentarlo."
      );
      return;
    }

    if (detectCreatorRequest(text)) {
      stats.totalQuestions += 1;
      logQuestion(msg, "creador");
      await bot.sendMessage(chatId, formatCreatorInfo(), buildMainKeyboard());
      return;
    }

    if (detectGreeting(text)) {
      await bot.sendMessage(
        chatId,
        `👋 Hola. Soy ${APP_NAME}. Puedes preguntarme sobre Derecho Administrativo Colombiano o usar /temas para ver las categorías.

También puedes preguntarme:
¿Quién es el creador del bot?`,
        buildMainKeyboard()
      );
      return;
    }

    if (detectThanks(text)) {
      await bot.sendMessage(
        chatId,
        "Con gusto. Puedes seguir preguntando o usar /quiz para practicar conceptos."
      );
      return;
    }

    if (detectCaseRequest(text)) {
      stats.totalQuestions += 1;
      logQuestion(msg, "caso_practico");

      await bot.sendMessage(
        chatId,
        `Puedo ayudarte a ordenar el caso desde una perspectiva académica.

${formatCaseGuide()}`
      );
      return;
    }

    const topic = detectTopic(text);

    if (topic) {
      stats.totalQuestions += 1;
      logQuestion(msg, topic.id);

      await sendLongMessage(chatId, formatTopicAnswer(topic), buildTopicsKeyboard());
      return;
    }

    stats.totalQuestions += 1;
    logQuestion(msg, "sin_clasificar");

    await bot.sendMessage(
      chatId,
      `No identifiqué con claridad el tema de tu pregunta.

Puedes intentar con palabras clave como:
• acto administrativo
• procedimiento administrativo
• derecho de petición
• recurso administrativo
• contratación estatal
• responsabilidad del Estado
• silencio administrativo
• revocatoria directa
• creador del bot

También puedes tocar “Ver temas”.`,
      buildMainKeyboard()
    );
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error procesando mensaje:", error);

    await bot.sendMessage(
      msg.chat.id,
      "Ocurrió un error procesando tu mensaje. Intenta nuevamente."
    );
  }
});

/* =====================================================
   CONFIGURACIÓN DE COMANDOS EN TELEGRAM
   ===================================================== */

async function setupBotCommands() {
  await bot.setMyCommands([
    { command: "start", description: "Iniciar el asistente" },
    { command: "temas", description: "Ver temas disponibles" },
    { command: "glosario", description: "Consultar conceptos clave" },
    { command: "quiz", description: "Practicar con preguntas" },
    { command: "caso", description: "Aprender a plantear un caso práctico" },
    { command: "fuentes", description: "Ver fuentes recomendadas" },
    { command: "creador", description: "Ver información del creador" },
    { command: "ayuda", description: "Ver cómo usar el bot" },
    { command: "disclaimer", description: "Ver aviso legal" },
  ]);
}

/* =====================================================
   MANEJO DE ERRORES Y APAGADO
   ===================================================== */

bot.on("polling_error", (error) => {
  stats.totalErrors += 1;
  console.error("Polling error:", error.message);
});

process.on("unhandledRejection", (reason) => {
  stats.totalErrors += 1;
  console.error("Unhandled Rejection:", reason);
});

process.on("uncaughtException", (error) => {
  stats.totalErrors += 1;
  console.error("Uncaught Exception:", error);
});

process.once("SIGINT", async () => {
  console.log("\nApagando bot...");
  await bot.stopPolling();
  process.exit(0);
});

process.once("SIGTERM", async () => {
  console.log("\nApagando bot...");
  await bot.stopPolling();
  process.exit(0);
});

/* =====================================================
   INICIO
   ===================================================== */

async function bootstrap() {
  try {
    await setupBotCommands();

    console.log("=====================================");
    console.log(`✅ ${APP_NAME} activo`);
    console.log("📚 Tema: Derecho Administrativo Colombiano");
    console.log(`👨‍💻 Creador: ${CREATOR_INFO.nombre}`);
    console.log("🤖 Bot conectado con Telegram");
    console.log(`🕒 Inicio: ${new Date().toLocaleString("es-CO")}`);
    console.log("=====================================");
  } catch (error) {
    stats.totalErrors += 1;
    console.error("Error iniciando el bot:", error);
  }
}

bootstrap();