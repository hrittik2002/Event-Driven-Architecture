import mongoose from "mongoose";

/**
 * Central Mongo connection settings — avoids silent "buffering" when the DB is flaky.
 *
 * What "buffering timed out" means: Mongoose queues DB ops while disconnected. If the
 * server never comes back (or connect never succeeded), those ops expire after bufferTimeoutMS.
 */
export async function connectMongoose(
  uri: string,
  label: string
): Promise<void> {
  mongoose.connection.on("disconnected", () => {
    console.warn(
      `[${label}] MongoDB disconnected — writes may buffer or fail until reconnect`
    );
  });
  mongoose.connection.on("error", (err) => {
    console.error(`[${label}] MongoDB driver error`, err);
  });

  await mongoose.connect(uri, {
    /** Fail startup fast if host/port wrong (instead of hanging forever). */
    serverSelectionTimeoutMS: 15_000,
    socketTimeoutMS: 45_000,
    maxPoolSize: 10,
  });

  console.log(
    `[${label}] MongoDB connected (${mongoose.connection.host}:${mongoose.connection.port})`
  );
}
