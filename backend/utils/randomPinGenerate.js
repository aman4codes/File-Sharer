import crypto from "crypto";
import userUpload from "../models/user.upload.model.js";

const generatePIN = async () => {
    let pin;

    while (true) {
        pin = crypto.randomInt(10000000, 100000000).toString();

        const exists = await userUpload.findOne({ pin });

        if (!exists) {
            return pin;
        }
    }
};

export default generatePIN;