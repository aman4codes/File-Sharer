import crypto from "crypto"

const generatePIN = () => {
    return crypto.randomInt(100000, 1000000).toString();
};

export default generatePIN;