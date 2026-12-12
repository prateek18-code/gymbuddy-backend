import mongoose from "mongoose";

const errorMiddleware = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  let statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
  let message = err.message || "Internal server error";
  let errors = Array.isArray(err.errors) ? err.errors : [];

  if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = "Invalid resource identifier";
  } else if (err?.code === 11000) {
    statusCode = 409;
    message = "A record with this value already exists";
  } else if (err?.type === "entity.too.large") {
    statusCode = 413;
    message = "Request payload is too large";
  } else if (err?.message === "Origin is not allowed by CORS") {
    statusCode = 403;
    message = "Origin is not allowed";
  } else if (statusCode >= 500) {
    message = process.env.NODE_ENV === "production" ? "Internal server error" : message;
  }

  if (statusCode >= 500) {
    console.error({
      message: err.message,
      stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
      path: req.originalUrl,
      method: req.method,
    });
  }

  return res.status(statusCode).json({
    success: false,
    message,
    errors,
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
};

export default errorMiddleware;
