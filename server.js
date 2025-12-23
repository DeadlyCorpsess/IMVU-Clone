const express = require("express");
const app = express();
const http = require("http").createServer(app);
const io = require("socket.io")(http);
const fs = require("fs");
const bodyParser = require("body-parser");

app.use(express.static("public"));
app.use(bodyParser.json());

// DATABASE (For Login)
const DB_FILE = "./users.json";
function getUsers() { try { return JSON.parse(fs.readFileSync(DB_FILE)); } catch (e) { return []; } }
function saveUsers(u) { fs.writeFileSync(DB_FILE, JSON.stringify(u, null, 2)); }

// ACTIVE PLAYERS (For 3D Movement)
let activePlayers = {}; // { socketId: { username, x, z, color } }

// WEB ROUTES
app.get("/", (req, res) => res.sendFile(__dirname + "/index.html"));

// API: REGISTER
app.post("/register", (req, res) => {
    const { username, password } = req.body;
    const users = getUsers();
    if (users.find(u => u.username === username)) return res.json({ success: false, msg: "Taken!" });
    users.push({ username, password });
    saveUsers(users);
    res.json({ success: true, msg: "Registered!" });
});

// API: LOGIN
app.post("/login", (req, res) => {
    const { username, password } = req.body;
    const user = getUsers().find(u => u.username === username && u.password === password);
    res.json(user ? { success: true, username: user.username } : { success: false, msg: "Invalid!" });
});

// REAL-TIME SOCKET
io.on("connection", (socket) => {
    console.log("Connected:", socket.id);

    socket.on("join game", (username) => {
        socket.username = username;
        
        // Random Start Position on a Node
        const startX = (Math.random() * 10) - 5;
        const startZ = (Math.random() * 10) - 5;
        
        // 1. Add to active list
        activePlayers[socket.id] = { 
            id: socket.id,
            username: username, 
            x: startX, 
            z: startZ,
            action: 'Idle'
        };

        // 2. Send EXISTING players to the NEW person
        socket.emit("init players", activePlayers);

        // 3. Tell EVERYONE ELSE about the NEW person
        socket.broadcast.emit("new player", activePlayers[socket.id]);
        io.emit("system message", `${username} has entered the room.`);
    });

    socket.on("move", (target) => {
        if (activePlayers[socket.id]) {
            activePlayers[socket.id].x = target.x;
            activePlayers[socket.id].z = target.z;
            activePlayers[socket.id].action = 'Walking';
            // Broadcast move
            io.emit("player moved", { id: socket.id, x: target.x, z: target.z });
        }
    });

    socket.on("stop move", () => {
        if(activePlayers[socket.id]) {
            activePlayers[socket.id].action = 'Idle';
            io.emit("player stop", socket.id);
        }
    });

    socket.on("chat message", (data) => socket.broadcast.emit("chat message", data));

    socket.on("disconnect", () => {
        if (socket.username) {
            io.emit("system message", `${socket.username} left.`);
            io.emit("remove player", socket.id);
            delete activePlayers[socket.id];
        }
    });
});

http.listen(process.env.PORT || 3000);