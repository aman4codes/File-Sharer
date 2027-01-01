import multer from "multer";
import uploadCloudinary from "../utils/cloudinaryUpload.js";
import generatePIN from "../utils/randomPinGenerate.js";
import userUpload from "../models/user.upload.model.js";

export const backupUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024, files: 1 }
}).single("file");

export async function createBackup(req, res) {
    if (!req.file) return res.status(400).json({ success: false, message: "Choose a file" });
    try {
        const result = await uploadCloudinary(req.file.buffer);
        const pin = await generatePIN();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await userUpload.create({
            fileName: req.file.originalname,
            fileUrl: result.secure_url,
            publicId: result.public_id,
            resourceType: result.resource_type,
            fileSize: req.file.size,
            fileType: req.file.mimetype,
            pin,
            expiresAt
        });
        return res.status(201).json({ success: true, pin, expiresAt });
    } catch (error) {
        console.error("Backup upload failed:", error.message);
        return res.status(500).json({ success: false, message: "Could not prepare cloud backup" });
    }
}
