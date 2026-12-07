import { NextResponse } from "next/server";

// Bộ nhớ đồng bộ trên máy chủ
let serverStore = {
  maintenance: false,
  announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
  users: {
    "NGUYỄN THẾ GIANG": {
      role: "admin",
      verified: true,
      tier: "VIP 80K",
      online: true,
      lastSeen: new Date().toISOString(),
    },
  },
  messages: [
    {
      id: 1,
      sender: "NGUYỄN THẾ GIANG",
      verified: true,
      text: "Máy chủ AI-TheGiang đã sẵn sàng đồng bộ đa thiết bị!",
      time: "Hệ thống",
    },
  ],
};

export async function GET() {
  return NextResponse.json(serverStore);
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. Đăng nhập / Đồng bộ trạng thái người dùng (Có kiểm tra mật khẩu cho Admin)
    if (action === "login") {
      const name = (body.username || "").trim();
      const password = (body.password || "").trim();
      if (!name) {
        return NextResponse.json({ error: "Thiếu tên tài khoản" }, { status: 400 });
      }

      const isAdmin = name.toUpperCase() === "NGUYỄN THẾ GIANG";
      const requiredAdminPass = (process.env.ADMIN_PASS || "thegiang2026").trim();

      if (isAdmin && password !== requiredAdminPass) {
        return NextResponse.json(
          { error: "Sai mật khẩu tài khoản NGUYỄN THẾ GIANG!" },
          { status: 401 }
        );
      }

      if (serverStore.maintenance && !isAdmin) {
        return NextResponse.json(
          { error: "Máy chủ đang bảo trì, chỉ Admin được truy cập!" },
          { status: 403 }
        );
      }

      if (!serverStore.users[name]) {
        serverStore.users[name] = {
          role: isAdmin ? "admin" : "member",
          verified: isAdmin,
          tier: isAdmin ? "VIP 80K" : "FREE",
          online: true,
          lastSeen: new Date().toISOString(),
        };
      } else {
        serverStore.users[name].online = true;
        serverStore.users[name].lastSeen = new Date().toISOString();
      }

      return NextResponse.json({
        ok: true,
        user: serverStore.users[name],
        store: serverStore,
      });
    }

    // 2. Gửi tin nhắn đồng bộ chung
    if (action === "send_message") {
      const { sender, text } = body;
      const user = serverStore.users[sender] || { verified: false };
      serverStore.messages.push({
        id: Date.now(),
        sender,
        verified: user.verified,
        text,
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      });
      if (serverStore.messages.length > 50) serverStore.messages.shift();
      return NextResponse.json({ ok: true, store: serverStore });
    }

    // 3. Quyền Admin: Bật/tắt bảo trì, cấp tick xanh, đổi thông báo
    if (action === "admin_update") {
      const { adminKey, type, targetUser, value } = body;
      if (adminKey !== (process.env.ADMIN_PASS || "thegiang2026")) {
        return NextResponse.json({ error: "Sai mã bảo mật Admin!" }, { status: 401 });
      }

      if (type === "toggle_maintenance") serverStore.maintenance = !serverStore.maintenance;
      if (type === "announcement") serverStore.announcement = value;
      if (type === "toggle_verify" && serverStore.users[targetUser]) {
        serverStore.users[targetUser].verified = !serverStore.users[targetUser].verified;
      }
      if (type === "set_tier" && serverStore.users[targetUser]) {
        serverStore.users[targetUser].tier = value;
      }

      return NextResponse.json({ ok: true, store: serverStore });
    }

    // 4. Hỏi AI qua máy chủ (Giấu kín GEMINI_API_KEY trên Vercel)
    if (action === "ask_ai") {
      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!apiKey) {
        return NextResponse.json({
          reply: "Máy chủ đã nhận câu hỏi! Hãy thêm biến GEMINI_API_KEY trong phần Environment Variables trên Vercel để kích hoạt AI trả lời tự động.",
        });
      }

      const modelName = "models/gemini-3.5-flash-lite";
      const endpoint = apiKey.startsWith("AIza")
        ? `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`
        : `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`;

      const headers = { "Content-Type": "application/json" };
      if (!apiKey.startsWith("AIza")) {
        headers["x-goog-api-key"] = apiKey;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          contents: [{ parts: [{ text: body.prompt }] }],
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return NextResponse.json({
          reply: `Lỗi từ Google AI (${res.status}): ${data?.error?.message || "Kiểm tra lại GEMINI_API_KEY trên Vercel"}`,
        });
      }

      const reply =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ||
        data?.candidates?.[0]?.finishReason ||
        "AI không xuất ra nội dung văn bản.";
      return NextResponse.json({ reply });
    }

    return NextResponse.json({ error: "Hành động không hợp lệ" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
