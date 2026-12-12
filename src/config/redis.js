import Redis from "ioredis";

const redisClient = new Redis(process.env.REDIS_URI || "redis://127.0.0.1:6379", {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 10) {
      return null;
    }

    return Math.min(times * 500, 5000);
  },
});

redisClient.on("connect", () => {
  console.log("Redis connected successfully");
});

redisClient.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

export default redisClient;