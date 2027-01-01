import mongoose from "mongoose";

const userUploadSchema = new mongoose.Schema({
    fileName: {
        type: String,
        required: true
    },
    fileUrl: {
        type: String,
        required: true
    },
    pin: {
        type: String,
        required: true,
        unique: true
    },
    publicId: String,
    resourceType: String,
    fileSize: Number,
    fileType: String,
    expiresAt: { type: Date, index: true },
    uploadedAt: {
        type: Date,
        default: Date.now
    }
})

const userUpload = mongoose.model("userUpload", userUploadSchema);

export default userUpload;
