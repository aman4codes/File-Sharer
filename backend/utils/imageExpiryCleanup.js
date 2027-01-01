import cloudinary from "../config/cloudinary.js";
import userUpload from "../models/user.upload.model.js";

let running = false;

async function removeExpiredImages() {
    if (running) return;
    running = true;
    try {
        const now = new Date();
        const legacyCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const expired = await userUpload.find({
            $or: [
                { expiresAt: { $lte: now } },
                { expiresAt: { $exists: false }, uploadedAt: { $lte: legacyCutoff } }
            ]
        }).limit(100);
        for (const file of expired) {
            try {
                if (file.publicId) {
                    const result = await cloudinary.uploader.destroy(file.publicId, { resource_type: file.resourceType || "image" });
                    if (!["ok", "not found"].includes(result.result)) continue;
                }
                await userUpload.deleteOne({ _id: file._id });
            } catch (error) {
                console.error("Expired image cleanup failed:", error.message);
            }
        }
    } catch (error) {
        console.error("Expiry cleanup failed:", error.message);
    } finally {
        running = false;
    }
}

export function startImageExpiryCleanup() {
    void removeExpiredImages();
    const timer = setInterval(removeExpiredImages, 60_000);
    timer.unref();
}
