import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import apiRoutes from "./routes/index.routes.js";
import authRoutes from "./routes/auth.routes.js";
import openApiDocument from "./docs/openapi.js";
import { apiLimiter } from "./middlewares/rateLimiter.middleware.js";
import notFoundMiddleware from "./middlewares/notFound.middleware.js";
import errorMiddleware from "./middlewares/error.middleware.js";

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Render runs the app behind a proxy, so trust it (needed for secure cookies,
// req.protocol and correct client IPs in the rate limiter)
app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.set("trust proxy", 2);   // Vercel proxy + Render proxy
// Who may call the API from a browser:
//  - the frontend(s) in CLIENT_URL (one address, or several separated by commas). A trailing slash is ignored.
//  - the backend itself. The forgot-password and reset-password pages are served by this server, so their
//    requests carry this server's own address as Origin (for example http://localhost:3000).
const toOrigin = (url) => {
  try { return new URL(String(url).trim()).origin; } catch { return null; }
};

const allowedOrigins = new Set(
  [
    ...(process.env.CLIENT_URL ?? "").split(","),
    process.env.API_URL,
    process.env.APP_URL,
  ].map(toOrigin).filter(Boolean),
);

app.use(cors((req, callback) => {
  const origin = req.header("Origin");
  const ownOrigin = `${req.protocol}://${req.get("host")}`;

  if (origin && origin !== ownOrigin && !allowedOrigins.has(origin)) {
    return callback(new Error("Origin is not allowed by CORS"));
  }

  callback(null, {
    origin: true, // only reached for allowed origins (or no Origin header at all)
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
}));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: true, limit: "20kb" }));
app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => res.status(200).json({
  success: true,
  message: "GymBuddy API is running",
}));

app.get("/api/docs/openapi.json", (req, res) => res.json(openApiDocument));
app.get("/api/docs", (req, res) => {
  res.type("html").send(`<!doctype html><html><head><title>GymBuddy API Docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: "/api/docs/openapi.json", dom_id: "#swagger-ui" });</script>
</body></html>`);
});

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api", apiRoutes);

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;