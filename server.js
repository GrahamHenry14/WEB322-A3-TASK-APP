/********************************************************************************
 * WEB322 – Assignment 03
 *
 * I declare that this assignment is my own work in accordance with Seneca's
 * Academic Integrity Policy:
 *
 * https://www.senecapolytechnic.ca/about/policies/academic-integrity-policy.html
 *
 * Name: Graham Henry Student ID: 133607242 Date: 2026-04-09
 *
 ********************************************************************************/
require("dotenv").config();
require("pg");

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const clientSessions = require("client-sessions");

const User = require("./models/user");
const { Task, sequelize } = require("./models/task");
const authMiddleware = require("./middleware/auth");

const app = express();
const HTTP_PORT = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.use(
  clientSessions({
    cookieName: "session",
    secret: process.env.SESSION_SECRET,
    duration: 30 * 60 * 1000,
    activeDuration: 5 * 60 * 1000,
  }),
);

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

mongoose
  .connect(process.env.MONGODB_URI, {
    dbName: "taskapp",
  })
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.log("MongoDB connection error:", err));

sequelize
  .sync()
  .then(() => console.log("PostgreSQL synced"))
  .catch((err) => console.log("PostgreSQL sync error:", err));

app.get("/", (req, res) => {
  res.render("index");
});

app.get("/register", (req, res) => {
  res.render("register", { error: null });
});

app.post("/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.render("register", { error: "All fields are required." });
    }

    const existingUser = await User.findOne({
      $or: [{ username }, { email: email.toLowerCase() }],
    });

    if (existingUser) {
      return res.render("register", {
        error: "Username or email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await User.create({
      username,
      email: email.toLowerCase(),
      password: hashedPassword,
    });

    res.redirect("/login");
  } catch (err) {
    res.render("register", { error: "Registration failed." });
  }
});

app.get("/login", (req, res) => {
  res.render("login", { error: null });
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      return res.render("login", { error: "Invalid credentials." });
    }

    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.render("login", { error: "Invalid credentials." });
    }

    req.session.user = {
      id: user._id.toString(),
      email: user.email,
      username: user.username,
    };

    res.redirect("/dashboard");
  } catch (err) {
    res.render("login", { error: "Login failed." });
  }
});

app.get("/logout", (req, res) => {
  req.session.reset();
  res.redirect("/login");
});

app.get("/dashboard", authMiddleware, async (req, res) => {
  try {
    const tasks = await Task.findAll({
      where: { userId: req.session.user.id },
      order: [["createdAt", "DESC"]],
    });

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === "completed").length;
    const pendingTasks = tasks.filter((t) => t.status === "pending").length;

    res.render("dashboard", {
      tasks,
      totalTasks,
      completedTasks,
      pendingTasks,
    });
  } catch (err) {
    res.status(500).send("Unable to load dashboard.");
  }
});

app.get("/tasks", authMiddleware, async (req, res) => {
  try {
    const tasks = await Task.findAll({
      where: { userId: req.session.user.id },
      order: [["createdAt", "DESC"]],
    });

    res.render("tasks", { tasks });
  } catch (err) {
    res.status(500).send("Unable to load tasks.");
  }
});

app.get("/tasks/add", authMiddleware, (req, res) => {
  res.render("addTask", { error: null });
});

app.post("/tasks/add", authMiddleware, async (req, res) => {
  try {
    const { title, description, dueDate, status } = req.body;

    if (!title) {
      return res.render("addTask", { error: "Title is required." });
    }

    await Task.create({
      title,
      description,
      dueDate: dueDate || null,
      status: status || "pending",
      userId: req.session.user.id,
    });

    res.redirect("/tasks");
  } catch (err) {
    res.render("addTask", { error: "Could not create task." });
  }
});

app.get("/tasks/edit/:id", authMiddleware, async (req, res) => {
  try {
    const task = await Task.findOne({
      where: {
        id: req.params.id,
        userId: req.session.user.id,
      },
    });

    if (!task) {
      return res.status(404).send("Task not found.");
    }

    res.render("editTask", { task, error: null });
  } catch (err) {
    res.status(500).send("Unable to load task.");
  }
});

app.post("/tasks/edit/:id", authMiddleware, async (req, res) => {
  try {
    const { title, description, dueDate, status } = req.body;

    const task = await Task.findOne({
      where: {
        id: req.params.id,
        userId: req.session.user.id,
      },
    });

    if (!task) {
      return res.status(404).send("Task not found.");
    }

    await task.update({
      title,
      description,
      dueDate: dueDate || null,
      status,
    });

    res.redirect("/tasks");
  } catch (err) {
    res.status(500).send("Unable to update task.");
  }
});

app.post("/tasks/delete/:id", authMiddleware, async (req, res) => {
  try {
    await Task.destroy({
      where: {
        id: req.params.id,
        userId: req.session.user.id,
      },
    });

    res.redirect("/tasks");
  } catch (err) {
    res.status(500).send("Unable to delete task.");
  }
});

app.post("/tasks/status/:id", authMiddleware, async (req, res) => {
  try {
    const task = await Task.findOne({
      where: {
        id: req.params.id,
        userId: req.session.user.id,
      },
    });

    if (!task) {
      return res.status(404).send("Task not found.");
    }

    const newStatus = task.status === "completed" ? "pending" : "completed";
    await task.update({ status: newStatus });

    res.redirect("/tasks");
  } catch (err) {
    res.status(500).send("Unable to update task status.");
  }
});

app.use((req, res) => {
  res.status(404).render("404");
});

app.listen(HTTP_PORT, () => {
  console.log(`Server listening on port ${HTTP_PORT}`);
});
