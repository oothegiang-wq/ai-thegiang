import { NextResponse } from "next/server";

const ADMIN_NAME = "NGUYỄN THẾ GIANG";
const DEFAULT_ADMIN_PASS = (process.env.ADMIN_PASS || "thegiang2026").trim();

let db = {
  chatMutedAll: false,
  announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
  users: {
    [ADMIN_NAME]: {
      username: ADMIN_NAME,
      password: DEFAULT_ADMIN_PASS,
      role: "admin",
      verified: true,
      banned: false,
      muted: false,
      kickedAt: 0,
      avatar: "",
      aiCount: 0,
      aiDate: "",
      lastActive: Date.now(),
    },
  },
  publicMessages: [
    {
      id: 1,
      sender: ADMIN_NAME,
      text: "Hệ thống AI-TheGiang đã sẵn sàng!",
      image: "",
      location: null,
      time: "Hệ thống",
    },
  ],
  directMessages: [],
};

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function isOnline(u) {
  return Date.now() - (u.lastActive || 0) < 25000;
}

function isAdminUser(name, pass) {
  return (
    name.trim().toUpperCase() === ADMIN_NAME &&
    pass === (db.users[ADMIN_NAME]?.password || DEFAULT_ADMIN_PASS)
  );
}

function sanitizePublic(requesterName) {
  const usersPublic = {};
  Object.values(db.users).forEach((u) => {
    usersPublic[u.username] = {
      username: u.username,
      role: u.role,
      verified: u.verified,
      banned: u.banned,
      muted: u.muted,
      kickedAt: u.kickedAt,
      avatar: u.avatar,
      aiCount: u.aiDate === todayKey() ? u.aiCount : 0,
      online: isOnline(u),
    };
  });

  const isReqAdmin = requesterName?.trim().toUpperCase() === ADMIN_NAME;
  const visibleDirect = db.directMessages.filter((m) =>
    isReqAdmin ? true : m.roomUser === requesterName
  );

  return {
    chatMutedAll: db.chatMutedAll,
    announcement: db.announcement,
    users: usersPublic,
    publicMessages: db.publicMessages,
    directMessages: visibleDirect,
  };
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const viewer = (searchParams.get("user") || "").trim();
  if (viewer && db.users[viewer]) {
    db.users[viewer].lastActive = Date.now();
  }
  return NextResponse.json(sanitizePublic(viewer));
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. Đăng ký tài khoản mới
    if (action === "register") {
      const username = (body.username || "").trim();
      const password = (body.password || "").trim();
      if (username.length < 3 || password.length < 4) {
        return NextResponse.json(
          { error: "Tên tài khoản tối thiểu 3 ký tự và mật khẩu tối thiểu 4 ký tự." },
          { status: 400 }
        );
      }
      const exists = Object.keys(db.users).some(
        (k) => k.toUpperCase() === username.toUpperCase()
      );
      if (exists) {
        return NextResponse.json({ error: "Tên tài khoản đã tồn tại!" }, { status: 400 });
      }

      db.users[username] = {
        username,
        password,
        role: "member",
        verified: false,
        banned: false,
        muted: false,
        kickedAt: 0,
        avatar: body.avatar || "",
        aiCount: 0,
        aiDate: todayKey(),
        lastActive: Date.now(),
      };

      return NextResponse.json({
        ok: true,
        user: db.users[username],
        store: sanitizePublic(username),
      });
    }

    // 2. Đăng nhập bắt buộc đúng tài khoản + mật khẩu
    if (action === "login") {
      const username = (body.username || "").trim();
      const password = (body.password || "").trim();
      const foundKey = Object.keys(db.users).find(
        (k) => k.toUpperCase() === username.toUpperCase()
      );
      const user = foundKey ? db.users[foundKey] : null;

      if (!user || user.password !== password) {
        return NextResponse.json(
          { error: "Sai tên tài khoản hoặc mật khẩu!" },
          { status: 401 }
        );
      }
      if (user.banned) {
        return NextResponse.json(
          { error: "Tài khoản của bạn đã bị Admin khóa (BAN)!" },
          { status: 403 }
        );
      }

      user.lastActive = Date.now();
      return NextResponse.json({
        ok: true,
        user: { ...user, password: "" },
        store: sanitizePublic(user.username),
      });
    }

    // 3. Cập nhật Avatar
    if (action === "update_avatar") {
      const { username, avatar } = body;
      if (!db.users[username]) {
        return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
      }
      db.users[username].avatar = avatar || "";
      db.users[username].lastActive = Date.now();
      return NextResponse.json({ ok: true, store: sanitizePublic(username) });
    }

    // 4. Gửi tin nhắn kênh chung (Chữ / Ảnh / Vị trí GPS)
    if (action === "send_public") {
      const { sender, text, image, location } = body;
      const user = db.users[sender];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "Tài khoản đang bị BAN." }, { status: 403 });

      const isAd = user.role === "admin";
      if (!isAd && (db.chatMutedAll || user.muted)) {
        return NextResponse.json(
          { error: "Admin đã tạm khóa tính năng chat của bạn!" },
          { status: 403 }
        );
      }

      user.lastActive = Date.now();
      db.publicMessages.push({
        id: Date.now(),
        sender: user.username,
        text: (text || "").trim(),
        image: image || "",
        location: location || null,
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      });
      if (db.publicMessages.length > 80) db.publicMessages.shift();

      return NextResponse.json({ ok: true, store: sanitizePublic(user.username) });
    }

    // 5. Chat riêng 1-1 với Admin + Trạng thái Đã đọc
    if (action === "send_direct") {
      const { sender, roomUser, text, image, location } = body;
      const user = db.users[sender];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });

      const targetRoom = user.role === "admin" ? roomUser : user.username;
      if (!targetRoom) return NextResponse.json({ error: "Thiếu người nhận." }, { status: 400 });

      user.lastActive = Date.now();
      db.directMessages.push({
        id: Date.now(),
        roomUser: targetRoom,
        sender: user.username,
        text: (text || "").trim(),
        image: image || "",
        location: location || null,
        read: false,
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      });
      if (db.directMessages.length > 150) db.directMessages.shift();

      return NextResponse.json({ ok: true, store: sanitizePublic(user.username) });
    }

    if (action === "mark_read") {
      const { reader, roomUser } = body;
      const isAd = reader?.trim().toUpperCase() === ADMIN_NAME;
      db.directMessages.forEach((m) => {
        const matchRoom = isAd ? (!roomUser || m.roomUser === roomUser) : m.roomUser === reader;
        if (matchRoom && m.sender !== reader) {
          m.read = true;
        }
      });
      return NextResponse.json({ ok: true, store: sanitizePublic(reader) });
    }

    // 6. Bảng điều khiển Admin (Xem toàn bộ TK + MK, Ban/Mở, Kick, Cấm chat, Cấp tick xanh)
    if (action === "admin_panel") {
      const { adminUser, adminPass, op, target } = body;
      if (!isAdminUser(adminUser || "", adminPass || "")) {
        return NextResponse.json({ error: "Không có quyền Admin!" }, { status: 401 });
      }

      if (op === "list_secrets") {
        return NextResponse.json({
          ok: true,
          fullUsers: Object.values(db.users).map((u) => ({
            ...u,
            online: isOnline(u),
          })),
        });
      }

      if (op === "toggle_mute_all") db.chatMutedAll = !db.chatMutedAll;
      if (op === "announcement") db.announcement = (body.value || "").trim();

      const tUser = target ? db.users[target] : null;
      if (tUser && tUser.username !== ADMIN_NAME) {
        if (op === "toggle_verify") tUser.verified = !tUser.verified;
        if (op === "toggle_ban") tUser.banned = !tUser.banned;
        if (op === "toggle_mute_user") tUser.muted = !tUser.muted;
        if (op === "kick_user") tUser.kickedAt = Date.now();
      }

      return NextResponse.json({
        ok: true,
        store: sanitizePublic(ADMIN_NAME),
        fullUsers: Object.values(db.users).map((u) => ({ ...u, online: isOnline(u) })),
      });
    }

    // 7. Hỏi AI dạng hội thoại + hỗ trợ đọc/giải bài tập/ghép mô tả ảnh + giới hạn 20 lượt/ngày nếu chưa có tick xanh
    if (action === "ask_ai") {
      const { username, prompt, imageData, history } = body;
      const user = db.users[username];
      if (!user) return NextResponse.json({ error: "Vui lòng đăng nhập để dùng AI." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "Tài khoản đã bị khóa." }, { status: 403 });

      const today = todayKey();
      if (user.aiDate !== today) {
        user.aiDate = today;
        user.aiCount = 0;
      }

      if (!user.verified && user.aiCount >= 20) {
        return NextResponse.json(
          {
            error: "Bạn đã dùng hết 20 lượt hỏi AI miễn phí hôm nay! Hãy liên hệ Admin cấp Tick Xanh để hỏi AI không giới hạn.",
          },
          { status: 429 }
        );
      }

      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!apiKey) {
        return NextResponse.json({
          reply: "Chưa cấu hình GEMINI_API_KEY trên Vercel.",
        });
      }

      const parts = [];
      if (prompt?.trim()) {
        parts.push({ text: prompt.trim() });
      } else if (imageData) {
        parts.push({ text: "Hãy phân tích, giải bài tập hoặc hỗ trợ xử lý chi tiết bức ảnh này bằng tiếng Việt." });
      }

      if (imageData && imageData.startsWith("data:image/")) {
        const [meta, base64] = imageData.split(",");
        const mimeType = meta.replace("data:", "").replace(";base64", "");
        parts.push({ inline_data: { mime_type: mimeType, data: base64 } });
      }

      const contents = [];
      if (Array.isArray(history)) {
        history.slice(-8).forEach((h) => {
          if (h.text) {
            contents.push({
              role: h.role === "ai" ? "model" : "user",
              parts: [{ text: h.text }],
            });
          }
        });
      }
      contents.push({ role: "user", parts });

      const modelName = "models/gemini-3.5-flash-lite";
      const endpoint = apiKey.startsWith("AIza")
        ? `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`
        : `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`;

      const headers = { "Content-Type": "application/json" };
      if (!apiKey.startsWith("AIza")) headers["x-goog-api-key"] = apiKey;

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: "Bạn là trợ lý AI thông minh của hệ thống AI-TheGiang. Trả lời tự nhiên, rõ ràng bằng tiếng Việt, hỗ trợ giải mọi bài tập, viết nội dung, phân tích ảnh và hướng dẫn chi tiết ý tưởng ghép/chỉnh sửa ảnh.",
              },
            ],
          },
          contents,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return NextResponse.json({
          reply: `Lỗi từ Google AI (${res.status}): ${data?.error?.message || "Kiểm tra lại API Key"}`,
        });
      }

      user.aiCount += 1;
      user.lastActive = Date.now();

      const reply =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ||
        "AI không xuất ra nội dung văn bản.";

      return NextResponse.json({
        reply,
        aiCount: user.aiCount,
        verified: user.verified,
      });
    }

    return NextResponse.json({ error: "Hành động không hợp lệ" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
