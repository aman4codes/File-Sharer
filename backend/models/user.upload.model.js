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
    fileSize: Number,
    fileType: String,
    uploadedAt: {
        type: Date,
        default: Date.now
    }
})

const userUpload = mongoose.model("userUpload", userUploadSchema);

export default userUpload;