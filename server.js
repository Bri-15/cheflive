const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
    cors: { origin: "*" },
});

// “DB” temporal en memoria
let orders = [];
let nextId = 1;

// REST opcional: ver en navegador
app.get("/orders", (req, res) => {
    res.json(orders);
});

// REST opcional: comprobar que el server está vivo
app.get("/health", (req, res) => {
    res.json({ ok: true, orders: orders.length });
});

io.on("connection", (socket) => {
    console.log("✅ Cliente conectado:", socket.id);

    // Join por rol (rooms)
    socket.on("join", ({ role, name }) => {
        socket.data.role = role;
        socket.data.name = name;

        if (role === "CHEF") socket.join("kitchen");
        if (role === "MESERO") socket.join("waiters");

        console.log(`👥 JOIN: ${role} | ${name} | ${socket.id}`);

        // Enviar backlog al que se conecta
        socket.emit("orders:init", orders);
    });

    // Mesero crea orden
    socket.on("order:new", (payload) => {
        console.log("🆕 order:new recibido:", payload);

        const order = {
            id: String(nextId++),
            tableNumber: payload.tableNumber,
            items: payload.items,
            notes: payload.notes ?? "",
            status: "PENDIENTE",
            createdByName: payload.createdByName ?? "Mesero",
            createdAt: new Date().toISOString(),
        };

        orders.unshift(order);

        // ✅ Emitir a chef y meseros (para historial)
        io.to("kitchen").emit("order:created", order);
        io.to("waiters").emit("order:created", order);

        // Confirmación al mesero que envió
        socket.emit("order:ok", { id: order.id });

        console.log("✅ order guardada y emitida:", order.id);
    });

    // Chef actualiza estado
    socket.on("order:updateStatus", ({ id, status }) => {
        console.log("🔁 order:updateStatus:", { id, status });

        const idx = orders.findIndex((o) => o.id === id);
        if (idx === -1) {
            socket.emit("order:error", { message: "Orden no encontrada" });
            return;
        }

        orders[idx].status = status;
        orders[idx].updatedAt = new Date().toISOString();

        // ✅ Emitir a chef y meseros (para que mesero vea estados)
        io.to("kitchen").emit("order:updated", orders[idx]);
        io.to("waiters").emit("order:updated", orders[idx]);

        console.log("✅ order actualizada y emitida:", orders[idx].id);
    });

    socket.on("disconnect", () => {
        console.log("❌ Cliente desconectado:", socket.id);
    });
});

const PORT = process.env.PORT || 3000;

// Escuchar en toda la red local (para que el cel conecte)
server.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Server corriendo en http://0.0.0.0:${PORT}`);
    console.log(`🌐 En tu PC puedes probar: http://localhost:${PORT}/orders`);
});
