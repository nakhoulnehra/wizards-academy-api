// server.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth.routes");
const programsRoutes = require("./routes/programs.routes");
const academiesRoutes = require("./routes/academy.routes");
const supportRoutes = require("./routes/support.routes");
const meRoutes = require("./routes/me.routes");

const app = express();
app.use(cors());
app.use(express.json());

// routes
app.use("/auth", authRoutes);
app.use("/programs", programsRoutes);
app.use("/academies", academiesRoutes);
app.use("/support", supportRoutes); 
app.use("/me", meRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API listening on ${PORT}`));
