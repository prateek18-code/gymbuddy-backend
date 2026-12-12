import multer from "multer";
import ApiError from "../utils/ApiError.js";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

const buildUpload = (field, maxMb) => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      if (!ALLOWED.includes(file.mimetype)) {
        return cb(new ApiError(400, "Only JPEG, PNG and WebP images are allowed"));
      }
      cb(null, true);
    },
  }).single(field);

  // Turn multer's own errors into clean 400s
  return (req, res, next) => {
    upload(req, res, (error) => {
      if (!error) return next();

      if (error instanceof multer.MulterError) {
        const message =
          error.code === "LIMIT_FILE_SIZE"
            ? `Image must be smaller than ${maxMb} MB`
            : "Invalid upload";
        return next(new ApiError(400, message));
      }

      return next(error);
    });
  };
};

export const postImageUpload = buildUpload("postImage", 5);
export const instantImageUpload = buildUpload("instant", 2);
