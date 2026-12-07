import { NextResponse } from "next/server";

const ADMIN_NAME = "NGUYỄN THẾ GIANG";
const DEFAULT_ADMIN_PASS = (process.env.ADMIN_PASS || "thegiang2026").trim();

let db = {
  publicMutedAll: false,
  dmMutedAll: false,
  announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
  users: {
    [ADMIN_NAME]: {
      username: ADMIN_NAME,
      password: DEFAULT_ADMIN_PASS,
      role: "admin",
      verified: true,
      banned: false,
      mutedPublic: false,
      mutedDm: false,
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
  // Tin nhắn 1-1 giữa bất kỳ 2 tài khoản nào (userA <-> userB)
  directMessages: [],
  // Nhóm chat nhiều người: [{ id, name, creator, members: [], messages: [] }]
  groups: [],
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

function makePairKey(a, b) {
  return [a.trim(), b.trim()].sort((x, y) => x.localeCompare(y)).join("::");
}

function sanitizePublic(requesterName) {
  const reqClean = (requesterName || "").trim();
  const isReqAdmin = reqClean.toUpperCase() === ADMIN_NAME;

  const usersPublic = {};
  Object.values(db.users).forEach((u) => {
    usersPublic[u.username] = {
      username: u.username,
      role: u.role,
      verified: u.verified,
      banned: u.banned,
      mutedPublic: u.mutedPublic,
      mutedDm: u.mutedDm,
      kickedAt: u.kickedAt,
      avatar: u.avatar,
      aiCount: u.aiDate === todayKey() ? u.aiCount : 0,
      online: isOnline(u),
    };
  });

  // Admin xem được toàn bộ đoạn chat 1-1 của mọi thành viên; thành viên chỉ xem cuộc trò chuyện có mặt mình
  const visibleDirect = db.directMessages.filter((m) =>
    isReqAdmin ? true : m.from === reqClean || m.to === reqClean
  );

  // Admin xem được mọi nhóm; thành viên xem nhóm mình tham gia
  const visibleGroups = db.groups.filter((g) =>
    isReqAdmin ? true : g.members.includes(reqClean)
  );

  return {
    publicMutedAll: db.publicMutedAll,
    dmMutedAll: db.dmMutedAll,
    announcement: db.announcement,
    users: usersPublic,
    publicMessages: db.publicMessages,
    directMessages: visibleDirect,
    groups: visibleGroups,
  };
}

async function callGeminiSmart(apiKey, payload) {
  const models = [
    "models/gemini-2.5-pro",
    "models/gemini-2.5-flash",
    "models/gemini-3.5-flash-lite",
    "models/gemini-2.0-flash",
  ];

  let lastStatus = 503;
  let lastMsg = "Máy chủ Google AI đang bận.";

  for (const modelName of models) {
    const endpoint = apiKey.startsWith("AIza")
      ? `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`
      : `https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`;

    const headers = { "Content-Type": "application/json" };
    if (!apiKey.startsWith("AIza")) headers["x-goog-api-key"] = apiKey;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...payload,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 4096,
            },
          }),
        });
        const data = await res.json();

        if (res.ok) {
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const text = parts
            .map((p) => p.text || "")
            .join("\n")
            .trim();
          if (text) return { ok: true, text };
        }

        lastStatus = res.status;
        lastMsg = data?.error?.message || `Lỗi ${res.status}`;

        if (res.status === 503 || res.status === 429) {
          await new Promise((r) => setTimeout(r, 650));
          continue;
        }
        break;
      } catch (err) {
        lastMsg = err.message;
      }
    }
  }

  return {
    ok: false,
    errorText: `Lỗi từ Google AI (${lastStatus}): ${lastMsg}`,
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
        mutedPublic: false,
        mutedDm: false,
        kickedAt: 0,
        avatar: body.avatar || "",
        aiCount: 0,
        aiDate: todayKey(),
        lastActive: Date.now(),
      };

      return NextResponse.json({
        ok: true,
        user: { ...db.users[username], password: "" },
        store: sanitizePublic(username),
      });
    }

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

    if (action === "update_avatar") {
      const { username, avatar } = body;
      if (!db.users[username]) {
        return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
      }
      db.users[username].avatar = avatar || "";
      db.users[username].lastActive = Date.now();
      return NextResponse.json({ ok: true, store: sanitizePublic(username) });
    }

    // Gửi tin nhắn Kênh Chat chung
    if (action === "send_public") {
      const { sender, text, image, location } = body;
      const user = db.users[sender];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "Tài khoản đang bị BAN." }, { status: 403 });

      const isAd = user.role === "admin";
      if (!isAd && (db.publicMutedAll || user.mutedPublic)) {
        return NextResponse.json(
          { error: "Admin đã cấm bạn nhắn tin ở Kênh Chat chung!" },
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
      if (db.publicMessages.length > 100) db.publicMessages.shift();

      return NextResponse.json({ ok: true, store: sanitizePublic(user.username) });
    }

    // Gửi tin nhắn riêng 1-1 (giữa Admin <-> Thành viên hoặc Thành viên <-> Thành viên)
    if (action === "send_direct") {
      const { sender, recipient, text, image, location } = body;
      const user = db.users[sender];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "Tài khoản đang bị BAN." }, { status: 403 });

      const toUser = (recipient || "").trim();
      if (!toUser || !db.users[toUser]) {
        return NextResponse.json({ error: "Người nhận không tồn tại." }, { status: 400 });
      }

      const isAd = user.role === "admin";
      if (!isAd && (db.dmMutedAll || user.mutedDm)) {
        return NextResponse.json(
          { error: "Admin đã cấm bạn nhắn tin riêng / chat với Admin!" },
          { status: 403 }
        );
      }

      user.lastActive = Date.now();
      db.directMessages.push({
        id: Date.now(),
        pairKey: makePairKey(user.username, toUser),
        from: user.username,
        to: toUser,
        text: (text || "").trim(),
        image: image || "",
        location: location || null,
        read: false,
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      });
      if (db.directMessages.length > 300) db.directMessages.shift();

      return NextResponse.json({ ok: true, store: sanitizePublic(user.username) });
    }

    if (action === "mark_read") {
      const { reader, partner } = body;
      const rClean = (reader || "").trim();
      const pClean = (partner || "").trim();
      if (rClean && pClean) {
        db.directMessages.forEach((m) => {
          if (m.from === pClean && m.to === rClean) {
            m.read = true;
          }
        });
      }
      return NextResponse.json({ ok: true, store: sanitizePublic(rClean) });
    }

    // Tạo nhóm chat nhiều người
    if (action === "create_group") {
      const { creator, groupName, members } = body;
      const user = db.users[creator];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
      const cleanName = (groupName || "").trim();
      if (!cleanName) {
        return NextResponse.json({ error: "Vui lòng nhập tên nhóm." }, { status: 400 });
      }

      const uniqueMembers = Array.from(
        new Set([user.username, ...(Array.isArray(members) ? members : [])])
      ).filter((m) => Boolean(db.users[m]));

      if (uniqueMembers.length < 2) {
        return NextResponse.json(
          { error: "Cần chọn ít nhất 1 thành viên khác để tạo nhóm." },
          { status: 400 }
        );
      }

      const newGroup = {
        id: `grp_${Date.now()}`,
        name: cleanName,
        creator: user.username,
        members: uniqueMembers,
        messages: [
          {
            id: Date.now(),
            sender: user.username,
            text: `Đã tạo nhóm "${cleanName}" (${uniqueMembers.join(", ")})`,
            image: "",
            location: null,
            time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
          },
        ],
      };

      db.groups.unshift(newGroup);
      return NextResponse.json({
        ok: true,
        groupId: newGroup.id,
        store: sanitizePublic(user.username),
      });
    }

    // Gửi tin nhắn trong nhóm chat
    if (action === "send_group") {
      const { sender, groupId, text, image, location } = body;
      const user = db.users[sender];
      if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
      if (user.banned) return NextResponse.json({ error: "Tài khoản đang bị BAN." }, { status: 403 });

      const group = db.groups.find((g) => g.id === groupId);
      if (!group) return NextResponse.json({ error: "Không tìm thấy nhóm." }, { status: 404 });

      const isAd = user.role === "admin";
      if (!isAd && !group.members.includes(user.username)) {
        return NextResponse.json({ error: "Bạn không thuộc nhóm này." }, { status: 403 });
      }
      if (!isAd && (db.dmMutedAll || user.mutedDm)) {
        return NextResponse.json({ error: "Admin đã tạm khóa quyền nhắn nhóm của bạn!" }, { status: 403 });
      }

      user.lastActive = Date.now();
      group.messages.push({
        id: Date.now(),
        sender: user.username,
        text: (text || "").trim(),
        image: image || "",
        location: location || null,
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
      });
      if (group.messages.length > 120) group.messages.shift();

      return NextResponse.json({ ok: true, store: sanitizePublic(user.username) });
    }

    // Bảng điều khiển Admin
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

      if (op === "toggle_mute_public_all") db.publicMutedAll = !db.publicMutedAll;
      if (op === "toggle_mute_dm_all") db.dmMutedAll = !db.dmMutedAll;
      if (op === "announcement") db.announcement = (body.value || "").trim();

      const tUser = target ? db.users[target] : null;
      if (tUser && tUser.username !== ADMIN_NAME) {
        if (op === "toggle_verify") tUser.verified = !tUser.verified;
        if (op === "toggle_ban") tUser.banned = !tUser.banned;
        if (op === "toggle_mute_public") tUser.mutedPublic = !tUser.mutedPublic;
        if (op === "toggle_mute_dm") tUser.mutedDm = !tUser.mutedDm;
        if (op === "kick_user") tUser.kickedAt = Date.now();
      }

      return NextResponse.json({
        ok: true,
        store: sanitizePublic(ADMIN_NAME),
        fullUsers: Object.values(db.users).map((u) => ({ ...u, online: isOnline(u) })),
      });
    }

    // Hỏi AI giải câu khó + ảnh + giới hạn 20 lượt/ngày nếu chưa có tick xanh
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
        return NextResponse.json({ reply: "Chưa cấu hình GEMINI_API_KEY trên Vercel." });
      }

      const parts = [];
      if (prompt?.trim()) {
        parts.push({ text: prompt.trim() });
      } else if (imageData) {
        parts.push({
          text: "Hãy phân tích, giải chi tiết bài tập hoặc hỗ trợ xử lý bức ảnh này từng bước một bằng tiếng Việt.",
        });
      }

      if (imageData && imageData.startsWith("data:image/")) {
        const [meta, base64] = imageData.split(",");
        const mimeType = meta.replace("data:", "").replace(";base64", "");
        parts.push({ inline_data: { mime_type: mimeType, data: base64 } });
      }

      const contents = [];
      if (Array.isArray(history)) {
        history.slice(-10).forEach((h) => {
          if (h.text) {
            contents.push({
              role: h.role === "ai" ? "model" : "user",
              parts: [{ text: h.text }],
            });
          }
        });
      }
      contents.push({ role: "user", parts });

      const result = await callGeminiSmart(apiKey, {
        systemInstruction: {
          parts: [
            {
              text: "Bạn là trợ lý AI cao cấp của hệ thống AI-TheGiang. Với mọi câu hỏi khó (toán nâng cao, vật lý, hóa học, văn học, lập trình, suy luận logic, phân tích ảnh), hãy trình bày lời giải từng bước rõ ràng, lập luận chặt chẽ và đưa ra đáp án chính xác nhất bằng tiếng Việt.",
            },
          ],
        },
        contents,
      });

      if (!result.ok) {
        return NextResponse.json({ reply: result.errorText });
      }

      user.aiCount += 1;
      user.lastActive = Date.now();

      return NextResponse.json({
        reply: result.text,
        aiCount: user.aiCount,
        verified: user.verified,
      });
    }

    return NextResponse.json({ error: "Hành động không hợp lệ" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
