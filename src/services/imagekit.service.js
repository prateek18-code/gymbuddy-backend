import ImageKit, { toFile } from "@imagekit/nodejs";
import ApiError from "../utils/ApiError.js";

const requiredEnv = ["IMAGEKIT_PRIVATE_KEY", "IMAGEKIT_PUBLIC_KEY", "IMAGEKIT_URL_ENDPOINT"];
for (const key of requiredEnv) {
  if (!process.env[key]) {
    // Keep app bootable for deployments that do not enable photo uploads.
    console.warn(`${key} is not configured; profile photo upload will be unavailable.`);
  }
}

const imagekit = process.env.IMAGEKIT_PRIVATE_KEY
  ? new ImageKit({ privateKey: process.env.IMAGEKIT_PRIVATE_KEY })
  : null;

export const uploadImage = async (fileBuffer, fileName, folder = "/gymbuddy/profiles") => {
  if (!imagekit) throw new ApiError(503, "Profile photo upload is not configured");
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new ApiError(400, "A valid image file is required");
  }

  const file = await toFile(fileBuffer, fileName);
  const uploaded = await imagekit.files.upload({
    file,
    fileName,
    folder,
    useUniqueFileName: true,
  });

  return {
    fileId: uploaded.fileId,
    url: uploaded.url,
    fileName: uploaded.name,
  };
};

export const deleteImage = async (fileId) => {
  if (!fileId || !imagekit) return;
  await imagekit.files.delete(fileId);
};

export default imagekit;
