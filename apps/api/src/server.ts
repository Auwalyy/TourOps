import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import { connectDB } from './config/database';
import { logger } from './utils/logger';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { enforceSubscription } from './middleware/enforceSubscription';
import { recordAudit } from './middleware/recordAudit';
import { registerRoutes } from './routes';
import { startJobs } from './jobs/scheduler';

const app = express();

// Requests reach us through the Next.js proxy and the host's load balancer.
// Without trusting those hops, req.ip is the proxy's address, so every user of
// every agency would share one rate-limit bucket. Override with TRUST_PROXY_HOPS.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 2));

// Security
app.use(helmet());
app.use(
  cors({
    origin: config.clientUrl,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  })
);

// Rate limiting
// General ceiling — generous enough that a small office sharing one public IP
// (common for agencies operating behind a single ISP connection) won't get
// throttled during ordinary multi-staff use of the dashboard.
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 2000,
    message: 'Too many requests, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
// Strips $-operators and dotted keys from body, query and params. It must run
// after the body parsers — before them there is no body to clean, and
// operator payloads like { "$gt": "" } would reach the queries untouched.
app.use(mongoSanitize());
app.use(compression());

// Logging
if (config.env !== 'test') {
  app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
}

// Trial / subscription gate. Mounted before the routes so every API path is
// covered by default rather than each route having to remember to opt in.
app.use('/api/v1', enforceSubscription);

// Audit trail — records every successful change across all routes.
app.use('/api/v1', recordAudit);

// Routes
registerRoutes(app);

// Error handling
app.use(notFound);
app.use(errorHandler);

async function bootstrap() {
  await connectDB();
  app.listen(config.port, () => {
    logger.info(`TourOps API running on port ${config.port} [${config.env}]`);
  });
  startJobs();
}

bootstrap().catch((err) => {
  logger.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
