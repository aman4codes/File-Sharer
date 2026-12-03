import express from "express";
import upload from "../middleware/multer.js";
import { uploadImage, downloadImage } from "../controller/image.controller.js";

const router = express.Router();

router.post("/upload", upload.single("image"), uploadImage);

router.get("/download/:pin", downloadImage);

export default router;