// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const programsRoutes = require('./routes/programs.routes');
const academiesRoutes = require("./routes/academies.routes");
const { requireAuth, requireRoles } = require("../middleware/auth");

const app = express();
app.use(cors());
app.use(express.json());

// routes
app.use('/auth', authRoutes);
app.use("/programs", programsRoutes);
app.use("/academies", academiesRoutes);

app.get("/", (req, res) => {
  res.json({ message: "Backend is working!" });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API listening on ${PORT}`));
