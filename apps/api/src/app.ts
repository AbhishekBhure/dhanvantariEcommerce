import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import rateLimit from "express-rate-limit";
import logger from "./lib/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

// ─── Route imports ────────────────────────────────────────────
import authRoutes from "./routes/auth.routes.js";
import userRoutes from "./routes/user.routes.js";
import productRoutes from "./routes/product.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import cartRoutes from "./routes/cart.routes.js";
import orderRoutes from "./routes/order.routes.js";
import checkoutRoutes from "./routes/checkout.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import couponRoutes from "./routes/coupon.routes.js";
import bannerRoutes from "./routes/banner.routes.js";
import pageRoutes from "./routes/page.routes.js";
import postRoutes from "./routes/post.routes.js";
import settingRoutes from "./routes/setting.routes.js";
import wishlistRoutes from "./routes/wishlist.routes.js";
import reviewRoutes from "./routes/review.routes.js";
import adminRoutes from "./routes/admin/index.routes.js";

// ─── App Setup ────────────────────────────────────────────────

const app: express.Express = express();

// ─── Trust proxy (for Vercel/reverse proxies) ────────────────
app.set("trust proxy", 1);

// ─── Security headers ─────────────────────────────────────────
app.use(helmet());

// ─── CORS ─────────────────────────────────────────────────────
function configuredOrigins(value: string | undefined, fallback: string): string[] {
  return (value ?? fallback).split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean);
}

const allowedOrigins = [
  ...configuredOrigins(process.env["STOREFRONT_URL"], "http://localhost:3000"),
  ...configuredOrigins(process.env["ADMIN_URL"], "http://localhost:3001"),
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-session-id"],
  })
);

// ─── Request logging ──────────────────────────────────────────
app.use(
  pinoHttp({
    logger,
    customLogLevel(_req, res) {
      if (res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    serializers: {
      req(req) {
        return {
          method: req.method,
          url: req.url,
        };
      },
    },
  })
);

// ─── Body parsing ─────────────────────────────────────────────
// Note: /api/payment/webhook needs raw body for signature verification
app.use((req, res, next) => {
  if (req.path === "/api/payment/webhook") {
    express.raw({ type: "application/json" })(req, res, next);
  } else {
    express.json({ limit: "10mb" })(req, res, next);
  }
});
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

// ─── Global rate limiting ─────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: Number(process.env["RATE_LIMIT_WINDOW_MS"] ?? 300000),
  max: Number(process.env["RATE_LIMIT_MAX"] ?? 100),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
    code: "RATE_LIMIT_EXCEEDED",
  },
});
app.use("/api", globalLimiter);

// Stricter rate limit for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
    code: "RATE_LIMIT_EXCEEDED",
  },
});

const checkoutOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many verification requests. Please try again later.",
    code: "RATE_LIMIT_EXCEEDED",
  },
});

// ─── Health Check ─────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    data: {
      status: "ok",
      timestamp: new Date().toISOString(),
      environment: process.env["NODE_ENV"] ?? "unknown",
      version: "1.0.0",
    },
  });
});

// ─── Routes ───────────────────────────────────────────────────
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/checkout", checkoutOtpLimiter, checkoutRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/banners", bannerRoutes);
app.use("/api/pages", pageRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/settings", settingRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/admin", adminRoutes);

// ─── Error Handling ───────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
