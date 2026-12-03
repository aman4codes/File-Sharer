import uploadCloudinary from "../utils/cloudinaryUpload.js";
import userUpload from "../models/user.upload.model.js";
import generatePIN from "../utils/randomPinGenerate.js";

export const uploadImage = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an image"
            });
        }

        const result = await uploadCloudinary(req.file.buffer);
        const pin = await generatePIN();

        const newUpload = await userUpload.create({
            fileName: req.file.originalname,
            fileUrl: result.secure_url,
            pin: pin,
            publicId: result.public_id,
            fileSize: req.file.size,
            fileType: req.file.mimetype
        });

        return res.status(201).json({
            success: true,
            message: "Image uploaded successfully",
            pin: newUpload.pin,
            image: {
                public_id: result.public_id,
                asset_id: result.asset_id,
                url: result.secure_url,
                format: result.format,
                width: result.width,
                height: result.height
            }
        });

    } catch (error) {
        console.error("Image upload error:", error);

        return res.status(500).json({
            success: false,
            message: "Image upload failed"
        });
    }
};

export const downloadImage = async (req, res) => {
    try {
        const pin = req.params.pin;

        const file = await userUpload.findOne({ pin });

        if (!file) {
            return res.status(404).json({
                success: false,
                message: "Invalid PIN"
            });
        }

        return res.status(200).json({
            success: true,
            url: file.fileUrl
        });

    } catch (error) {
        console.error("Image Download error:", error);

        return res.status(500).json({
            success: false,
            message: "Image download failed"
        });
    }
};