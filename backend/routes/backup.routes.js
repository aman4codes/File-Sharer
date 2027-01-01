import { Router } from "express";
import { backupUpload, createBackup } from "../controller/backup.controller.js";

const router = Router();
router.post("/", (req, res) => {
    backupUpload(req, res, (error) => {
        if (error) return res.status(400).json({ success: false, message: "Backup must be 20 MB or smaller" });
        void createBackup(req, res);
    });
});
export default router;
