import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Root route — clean response
app.get("/", (req, res) => {
  res.json({ message: "Wizards Academy API is ready." });
});

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => console.log(`✅ API running on http://localhost:${PORT}`));
