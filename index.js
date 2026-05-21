const express = require("express");
const app = express();
const mongoose = require("mongoose");
const path = require("path");
const methodOveride = require("method-override");
const { v4: uuidv4 } = require("uuid");
const session = require('express-session');
const flash = require('connect-flash');
const bcrypt = require('bcrypt');


app.use(methodOveride("_method"));
app.use(express.urlencoded({ extended: true }))
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

app.use(session({
    secret: 'internship_secret_key_123',
    resave: false,
    saveUninitialized: false
}));
app.use(flash());
app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId;
    res.locals.success = req.flash('success');
    res.locals.error = req.flash('error');
    next();
});

const isLoggedIn = (req, res, next) => {
    if (!req.session.userId) {
        req.flash('error', 'You must be signed in to access the dashboard.');
        return res.redirect('/login');
    }
    next();
};



mongoose.connect("mongodb://localhost:27017/prac_app")
    .then(() => console.log("Connected to MongoDB"))
    .catch((err) => console.log("MongoDB connection error:", err));


const userSchema = new mongoose.Schema({
    _id: String,
    username: { type: String, unique: true },
    email: { type: String, unique: true, required: true },
    password: { type: String, required: true },
    role: { type: String, default: "User" }
});

const User = mongoose.model("User", userSchema);

const taskSchema = new mongoose.Schema({
    _id: String,
    title: { type: String, required: true },
    description: String,
    status: { type: String, enum: ['Pending', 'In Progress', 'Completed'], default: 'Pending' },
    assignedTo: { type: String, ref: 'User' }
});

const Task = mongoose.model("Task", taskSchema);

app.get('/login', (req, res) => res.render('login.ejs'));

app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (user && await bcrypt.compare(password, user.password)) {
        req.session.userId = user._id;
        req.flash('success', 'Welcome back!');
        res.redirect('/');
    } else {
        req.flash('error', 'Invalid email or password.');
        res.redirect('/login');
    }
});

app.get('/register', (req, res) => res.render('register.ejs'));

app.post('/register', async (req, res) => {
    let id = uuidv4();
    const { username, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({ _id: id, username, email, password: hashedPassword, role: 'Admin' });
        await user.save();
        req.session.userId = user._id;
        req.flash('success', 'Account created successfully!');
        res.redirect('/');
    } catch (e) {
        req.flash('error', 'Email or username already exists.');
        res.redirect('/register');
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

app.get('/', isLoggedIn, async (req, res) => {
    try {
        const count = await User.countDocuments({ _id: { $ne: req.session.userId } });
        const taskCount = await Task.countDocuments();
        const pendingCount = await Task.countDocuments({ status: 'Pending' });
        const completedCount = await Task.countDocuments({ status: 'Completed' });
        const recentTasks = await Task.find().sort({_id: -1}).limit(5).populate('assignedTo');
        res.render("home.ejs", { count, taskCount, pendingCount, completedCount, recentTasks });
    } catch (err) {
        console.log(err);
        res.send("Some error in DB");
    }
});

app.get("/users", isLoggedIn, async (req, res) => {
    try {
        let query = { _id: { $ne: req.session.userId } };
        if (req.query.search) {
            query.$or = [
                { username: new RegExp(req.query.search, 'i') }, 
                { email: new RegExp(req.query.search, 'i') }
            ];
        }
        const allUser = await User.find(query);
        res.render("users.ejs", { allUser, search: req.query.search || '' });
    } catch (err) {
        console.log(err);
        res.send("Some error in DB");
    }
});

app.get("/users/:id/edit", isLoggedIn, async (req, res) => {
    let { id } = req.params;
    try {
        const user = await User.findById(id);
        res.render("editUser.ejs", { user });
    } catch (err) {
        console.log(err);
        res.send("Some error in DB");
    }
});

app.patch("/users/:id", isLoggedIn, async (req, res) => {
    let { id } = req.params;
    let { username: newUsername, role: newRole } = req.body;
    try {
        let updateData = { username: newUsername };
        if (req.session.userId !== id && newRole) {
            updateData.role = newRole;
        }
        await User.findByIdAndUpdate(id, updateData);
        req.flash('success', 'User updated successfully!');
        res.redirect("/users");
    } catch (err) {
        req.flash('error', 'Error updating user.');
        res.redirect("/users");
    }
});

app.get("/newuser", isLoggedIn, (req, res) => {
    res.render("newUser.ejs");
});


app.put("/newuser", isLoggedIn, async (req, res) => {
    let id = uuidv4();
    let { username, email, password, role } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ _id: id, username, email, password: hashedPassword, role: role || 'User' });
        await newUser.save();
        req.flash('success', 'User created successfully!');
        res.redirect("/users");
    } catch (err) {
        if (err.code === 11000) {
            req.flash('error', 'Username or Email already exists!');
        } else {
            req.flash('error', 'Something went wrong while creating user.');
        }
        res.redirect("/newuser");
    }
});

app.delete("/users/:id", isLoggedIn, async (req, res) => {
    let { id } = req.params;
    try {
        await User.findByIdAndDelete(id);
        req.flash('success', 'User deleted successfully!');
        res.redirect("/users");
    } catch (err) {
        req.flash('error', 'Error deleting user.');
        res.redirect("/users");
    }
});

app.get("/tasks", isLoggedIn, async (req, res) => {
    try {
        const tasks = await Task.find().populate('assignedTo');
        res.render("tasks.ejs", { tasks });
    } catch (err) {
        req.flash('error', 'Error fetching tasks');
        res.redirect('/');
    }
});

app.get("/tasks/new", isLoggedIn, async (req, res) => {
    try {
        const users = await User.find();
        res.render("newTask.ejs", { users });
    } catch (err) {
        req.flash('error', 'Error loading form');
        res.redirect('/tasks');
    }
});

app.post("/tasks", isLoggedIn, async (req, res) => {
    let id = uuidv4();
    let { title, description, assignedTo } = req.body;
    try {
        const newTask = new Task({ _id: id, title, description, assignedTo });
        await newTask.save();
        req.flash('success', 'Task created successfully!');
        res.redirect("/tasks");
    } catch (err) {
        req.flash('error', 'Error creating task');
        res.redirect("/tasks/new");
    }
});

app.patch("/tasks/:id/status", isLoggedIn, async (req, res) => {
    let { id } = req.params;
    let { status } = req.body;
    try {
        await Task.findByIdAndUpdate(id, { status });
        req.flash('success', 'Task status updated!');
        res.redirect("/tasks");
    } catch (err) {
        req.flash('error', 'Error updating status');
        res.redirect("/tasks");
    }
});

app.delete("/tasks/:id", isLoggedIn, async (req, res) => {
    let { id } = req.params;
    try {
        await Task.findByIdAndDelete(id);
        req.flash('success', 'Task deleted successfully!');
        res.redirect("/tasks");
    } catch (err) {
        req.flash('error', 'Error deleting task');
        res.redirect("/tasks");
    }
});


app.listen(8080, () => {
    console.log("server is running at port 8080");
});

