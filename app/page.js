"use client";
import { useEffect, useState } from "react";

const SAVED_ACCOUNTS_KEY = "ai_thegiang_saved_accounts_v3";
const ACTIVE_SESSION_KEY = "ai_thegiang_active_session_v3";
const AI_CHAT_PREFIX = "ai_thegiang_ai_chat_24h_";
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function defaultAiGreeting() {
  return [
    {
      role: "ai",
      text: "Chào bạn! Mình là Trợ Lý AI của AI-TheGiang. Lịch sử hội thoại tự động làm mới sau 24 giờ. Bạn có thể nhắn tin hỏi đáp, gửi ảnh giải bài tập hoặc hỗ trợ ghép/xử lý ảnh nhé.",
      image: "",
    },
  ];
}

function loadAiHistoryForUser(username) {
  if (!username || typeof window === "undefined") return defaultAiGreeting();
  try {
    const raw = localStorage.getItem(`${AI_CHAT_PREFIX}${username}`);
    if (!raw) return defaultAiGreeting();
    const parsed = JSON.parse(raw);
    if (!parsed?.createdAt || Date.now() - parsed.createdAt >= TWENTY_FOUR_HOURS_MS) {
      const fresh = { createdAt: Date.now(), messages: defaultAiGreeting() };
      localStorage.setItem(`${AI_CHAT_PREFIX}${username}`, JSON.stringify(fresh));
      return fresh.messages;
    }
    return Array.isArray(parsed.messages) && parsed.messages.length > 0
      ? parsed.messages
      : defaultAiGreeting();
  } catch {
    return defaultAiGreeting();
  }
}

function saveAiHistoryForUser(username, messages) {
  if (!username || typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(`${AI_CHAT_PREFIX}${username}`);
    let createdAt = Date.now();
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.createdAt && Date.now() - parsed.createdAt < TWENTY_FOUR_HOURS_MS) {
        createdAt = parsed.createdAt;
      }
    }
    localStorage.setItem(
      `${AI_CHAT_PREFIX}${username}`,
      JSON.stringify({ createdAt, messages })
    );
  } catch {}
}

function fileToDataUrl(file, maxSize = 900) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function Page() {
  const [authMode, setAuthMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberCreds, setRememberCreds] = useState(true);
  const [savedAccounts, setSavedAccounts] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [currentPass, setCurrentPass] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMsg, setAuthMsg] = useState("");
  const [booting, setBooting] = useState(true);

  const [tab, setTab] = useState("ai");
  const [store, setStore] = useState({
    chatMutedAll: false,
    announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
    users: {},
    publicMessages: [],
    directMessages: [],
  });

  // Trợ lý AI dạng chat hội thoại (tự động reset sau 24h)
  const [aiMessages, setAiMessages] = useState(defaultAiGreeting);
  const [aiInput, setAiInput] = useState("");
  const [aiImage, setAiImage] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  // Kênh chat chung
  const [pubText, setPubText] = useState("");
  const [pubImage, setPubImage] = useState("");
  const [pubLocation, setPubLocation] = useState(null);
  const [chatErr, setChatErr] = useState("");

  // Chat riêng 1-1 với Admin
  const [selectedRoomUser, setSelectedRoomUser] = useState("");
  const [dmText, setDmText] = useState("");
  const [dmImage, setDmImage] = useState("");
  const [dmLocation, setDmLocation] = useState(null);

  // Admin panel
  const [fullUsers, setFullUsers] = useState([]);
  const [adminNotice, setAdminNotice] = useState("");
  const [announcementText, setAnnouncementText] = useState("");

  async function syncServer(userName = currentUser?.username || "") {
    try {
      const q = userName ? `?user=${encodeURIComponent(userName)}` : "";
      const res = await fetch(`/api/server${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setStore(data);
    } catch {}
  }

  async function loadAdminSecrets(uName = currentUser?.username, pWord = currentPass) {
    if (!uName || !pWord) return;
    try {
      const res = await fetch("/api/server", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "admin_panel",
          adminUser: uName,
          adminPass: pWord,
          op: "list_secrets",
        }),
      });
      const data = await res.json();
      if (res.ok && data.fullUsers) setFullUsers(data.fullUsers);
    } catch {}
  }

  function saveAccountToList(u, p) {
    setSavedAccounts((prev) => {
      const next = [{ username: u, password: p }, ...prev.filter((x) => x.username !== u)];
      localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
      return next;
    });
  }

  useEffect(() => {
    let alive = true;
    async function init() {
      try {
        const listRaw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
        if (listRaw) {
          const parsedList = JSON.parse(listRaw);
          if (Array.isArray(parsedList) && alive) setSavedAccounts(parsedList);
        }

        const activeRaw = localStorage.getItem(ACTIVE_SESSION_KEY);
        if (activeRaw) {
          const act = JSON.parse(activeRaw);
          if (act?.username && act?.password) {
            const res = await fetch("/api/server", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "login",
                username: act.username,
                password: act.password,
              }),
            });
            const data = await res.json();
            if (alive && res.ok && data.ok) {
              setCurrentUser(data.user);
              setCurrentPass(act.password);
              setStore(data.store);
              setAiMessages(loadAiHistoryForUser(data.user.username));
              if (data.user.role === "admin") {
                loadAdminSecrets(data.user.username, act.password);
              }
              setBooting(false);
              return;
            }
            localStorage.removeItem(ACTIVE_SESSION_KEY);
          }
        }
      } catch {}
      await syncServer("");
      if (alive) setBooting(false);
    }
    init();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(async () => {
      await syncServer(currentUser.username);
      setAiMessages(loadAiHistoryForUser(currentUser.username));
      if (currentUser.role === "admin") {
        loadAdminSecrets(currentUser.username, currentPass);
      }
    }, 3500);
    return () => clearInterval(interval);
  }, [currentUser, currentPass]);

  useEffect(() => {
    if (!currentUser) return;
    const meLive = store.users?.[currentUser.username];
    if (meLive?.banned) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      setCurrentUser(null);
      setAuthError("Tài khoản của bạn đã bị Admin khóa (BAN).");
      return;
    }
    if (meLive?.kickedAt && meLive.kickedAt > (currentUser.joinedAt || 0)) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      setCurrentUser(null);
      setAuthError("Bạn đã bị Admin kick khỏi server!");
    }
  }, [store, currentUser]);

  async function doLogin(uName, pWord, shouldSave = rememberCreds) {
    setAuthError("");
    setAuthMsg("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", username: uName, password: pWord }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || "Đăng nhập thất bại.");
      return;
    }

    const userObj = { ...data.user, joinedAt: Date.now() };
    setCurrentUser(userObj);
    setCurrentPass(pWord);
    setStore(data.store);
    setAiMessages(loadAiHistoryForUser(userObj.username));
    localStorage.setItem(
      ACTIVE_SESSION_KEY,
      JSON.stringify({ username: userObj.username, password: pWord })
    );
    if (shouldSave) {
      saveAccountToList(userObj.username, pWord);
    }
    if (userObj.role === "admin") {
      loadAdminSecrets(userObj.username, pWord);
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError("");
    setAuthMsg("");
    const u = username.trim();
    const p = password.trim();
    if (!u || !p) {
      setAuthError("Vui lòng nhập đầy đủ tên tài khoản và mật khẩu.");
      return;
    }

    if (authMode === "register") {
      const res = await fetch("/api/server", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", username: u, password: p }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Tạo tài khoản thất bại.");
        return;
      }
      setAuthMsg("Tạo tài khoản thành công! Đang đăng nhập...");
      await doLogin(u, p, rememberCreds);
      return;
    }

    await doLogin(u, p, rememberCreds);
  }

  function handleLogout() {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    setCurrentUser(null);
    setCurrentPass("");
    setPassword("");
    setTab("ai");
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    const dataUrl = await fileToDataUrl(file, 260);
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_avatar",
        username: currentUser.username,
        avatar: dataUrl,
      }),
    });
    const data = await res.json();
    if (res.ok && data.store) setStore(data.store);
  }

  function pickLocation(setter) {
    if (!navigator.geolocation) {
      alert("Trình duyệt không hỗ trợ định vị.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setter({
          lat,
          lng,
          url: `https://www.google.com/maps?q=${lat},${lng}`,
        });
      },
      () => alert("Không lấy được vị trí GPS. Hãy kiểm tra quyền vị trí.")
    );
  }

  async function handleSendPublic(e) {
    e.preventDefault();
    setChatErr("");
    if (!pubText.trim() && !pubImage && !pubLocation) return;

    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_public",
        sender: currentUser.username,
        text: pubText,
        image: pubImage,
        location: pubLocation,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setChatErr(data.error || "Không gửi được tin nhắn.");
      return;
    }
    setPubText("");
    setPubImage("");
    setPubLocation(null);
    if (data.store) setStore(data.store);
  }

  async function handleSendDirect(e) {
    e.preventDefault();
    if (!dmText.trim() && !dmImage && !dmLocation) return;
    const roomTarget =
      currentUser.role === "admin" ? selectedRoomUser : currentUser.username;
    if (!roomTarget) return;

    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_direct",
        sender: currentUser.username,
        roomUser: roomTarget,
        text: dmText,
        image: dmImage,
        location: dmLocation,
      }),
    });
    const data = await res.json();
    if (res.ok && data.store) {
      setDmText("");
      setDmImage("");
      setDmLocation(null);
      setStore(data.store);
    }
  }

  async function markDirectAsRead(roomTarget = "") {
    if (!currentUser) return;
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark_read",
        reader: currentUser.username,
        roomUser: roomTarget,
      }),
    });
    const data = await res.json();
    if (res.ok && data.store) setStore(data.store);
  }

  useEffect(() => {
    if (currentUser && tab === "dm") {
      markDirectAsRead(currentUser.role === "admin" ? selectedRoomUser : currentUser.username);
    }
  }, [tab, selectedRoomUser, store.directMessages?.length]);

  async function handleAskAi(e) {
    e.preventDefault();
    if ((!aiInput.trim() && !aiImage) || aiBusy) return;

    const baseHistory = loadAiHistoryForUser(currentUser.username);
    const userMsg = {
      role: "user",
      text: aiInput.trim(),
      image: aiImage,
    };
    const nextHistory = [...baseHistory, userMsg];
    setAiMessages(nextHistory);
    saveAiHistoryForUser(currentUser.username, nextHistory);

    setAiInput("");
    setAiImage("");
    setAiBusy(true);

    try {
      const res = await fetch("/api/server", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ask_ai",
          username: currentUser.username,
          prompt: userMsg.text,
          imageData: userMsg.image,
          history: nextHistory,
        }),
      });
      const data = await res.json();
      const replyText = !res.ok
        ? data.error || "Không nhận được phản hồi từ AI."
        : data.reply || "Không có phản hồi.";

      const finalHistory = [...nextHistory, { role: "ai", text: replyText, image: "" }];
      setAiMessages(finalHistory);
      saveAiHistoryForUser(currentUser.username, finalHistory);
      if (res.ok) await syncServer(currentUser.username);
    } catch {
      const errHistory = [
        ...nextHistory,
        { role: "ai", text: "Lỗi kết nối máy chủ khi gọi AI.", image: "" },
      ];
      setAiMessages(errHistory);
      saveAiHistoryForUser(currentUser.username, errHistory);
    } finally {
      setAiBusy(false);
    }
  }

  async function handleAdminOp(op, target = "", value = "") {
    setAdminNotice("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "admin_panel",
        adminUser: currentUser.username,
        adminPass: currentPass,
        op,
        target,
        value,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAdminNotice(data.error || "Thao tác thất bại.");
      return;
    }
    if (data.store) setStore(data.store);
    if (data.fullUsers) setFullUsers(data.fullUsers);
    setAdminNotice("Đã cập nhật thành công.");
  }

  const styles = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: #070b14; color: #f1f5f9; }
    .wrap { max-width: 780px; margin: 0 auto; padding: 14px; min-height: 100vh; }
    .auth-center { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; background: radial-gradient(circle at top, #172554 0%, #070b14 65%); }
    .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; padding: 16px; box-shadow: 0 12px 30px rgba(0,0,0,0.45); }
    .auth-card { width: 100%; max-width: 420px; padding: 22px; }
    .title { margin: 0 0 6px; font-size: 21px; font-weight: 800; color: #fff; }
    .sub { margin: 0 0 14px; font-size: 13px; color: #94a3b8; }
    .mode-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #070b14; padding: 4px; border-radius: 12px; margin-bottom: 14px; }
    .mode-btn { border: none; padding: 9px; border-radius: 9px; font-weight: 700; font-size: 13px; cursor: pointer; background: transparent; color: #94a3b8; }
    .mode-btn.active { background: #2563eb; color: #fff; }
    .field { margin-bottom: 12px; }
    .label { display: block; font-size: 12px; color: #cbd5e1; margin-bottom: 5px; font-weight: 600; }
    .input { width: 100%; padding: 11px 13px; border-radius: 12px; border: 1px solid #334155; background: #070b14; color: #fff; font-size: 14px; outline: none; }
    .input:focus { border-color: #3b82f6; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .btn { border: none; border-radius: 12px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; color: #fff; background: #2563eb; }
    .btn:hover { opacity: 0.92; }
    .btn-green { background: #059669; }
    .btn-red { background: #dc2626; }
    .btn-amber { background: #d97706; }
    .btn-gray { background: #1e293b; color: #e2e8f0; }
    .btn-sm { padding: 6px 10px; font-size: 11px; border-radius: 9px; }
    .err { background: rgba(153,27,27,0.35); border: 1px solid #ef4444; color: #fecaca; padding: 9px 12px; border-radius: 11px; font-size: 12px; margin-bottom: 12px; }
    .ok { background: rgba(6,95,70,0.35); border: 1px solid #10b981; color: #a7f3d0; padding: 9px 12px; border-radius: 11px; font-size: 12px; margin-bottom: 12px; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .user-meta { display: flex; align-items: center; gap: 10px; }
    .avt { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; background: #1e293b; border: 2px solid #38bdf8; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px; flex-shrink: 0; overflow: hidden; }
    .avt-sm { width: 32px; height: 32px; font-size: 12px; }
    .tick { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: #0ea5e9; color: #fff; font-size: 10px; font-weight: 900; margin-left: 5px; }
    .online-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: #34d399; font-weight: 700; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; display: inline-block; }
    .notice { background: #111c33; border: 1px solid #1e3a8a; color: #bfdbfe; padding: 10px 14px; border-radius: 14px; font-size: 13px; margin-bottom: 12px; }
    .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .tab-btn { padding: 10px 6px; border-radius: 12px; border: 1px solid #1e293b; background: #0f172a; color: #cbd5e1; font-weight: 700; font-size: 12px; cursor: pointer; }
    .tab-btn.active { background: #2563eb; border-color: #3b82f6; color: #fff; }
    .tab-btn.admin-tab.active { background: #dc2626; border-color: #ef4444; }
    .chat-box { max-height: 380px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; padding-right: 4px; }
    .bubble { max-width: 85%; padding: 10px 13px; border-radius: 15px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
    .bubble.ai { background: #1e293b; color: #f8fafc; align-self: flex-start; border-bottom-left-radius: 4px; }
    .bubble.user { background: #2563eb; color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }
    .msg-item { background: #070b14; border: 1px solid #1e293b; border-radius: 14px; padding: 10px 12px; }
    .msg-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 12px; }
    .chat-img { max-width: 220px; max-height: 220px; border-radius: 10px; margin-top: 6px; display: block; object-fit: cover; }
    .map-link { display: inline-block; margin-top: 6px; color: #38bdf8; font-weight: 700; font-size: 12px; text-decoration: none; }
    .online-list { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 4px; }
    .user-chip { background: #070b14; border: 1px solid #1e293b; border-radius: 999px; padding: 5px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
    .secret-box { background: #070b14; border: 1px solid #334155; border-radius: 12px; padding: 10px; margin-bottom: 8px; font-size: 12px; }
    .saved-item { display: flex; justify-content: space-between; align-items: center; background: #070b14; border: 1px solid #1e293b; border-radius: 11px; padding: 8px 12px; margin-top: 8px; font-size: 12px; }
    .composer-dock { border-top: 1px solid #1e293b; padding-top: 10px; margin-top: 4px; }
  `;

  if (booting) {
    return (
      <>
        <style>{styles}</style>
        <div className="auth-center">
          <div className="card auth-card" style={{ textAlign: "center" }}>
            Đang tải hệ thống AI-TheGiang...
          </div>
        </div>
      </>
    );
  }

  if (!currentUser) {
    return (
      <>
        <style>{styles}</style>
        <div className="auth-center">
          <div className="card auth-card">
            <h1 className="title">AI-TheGiang</h1>
            <p className="sub">Đăng nhập hoặc tạo tài khoản để truy cập máy chủ</p>

            <div className="mode-switch">
              <button
                type="button"
                className={`mode-btn ${authMode === "login" ? "active" : ""}`}
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                  setAuthMsg("");
                }}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                className={`mode-btn ${authMode === "register" ? "active" : ""}`}
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                  setAuthMsg("");
                }}
              >
                Tạo tài khoản
              </button>
            </div>

            {authError && <div className="err">{authError}</div>}
            {authMsg && <div className="ok">{authMsg}</div>}

            <form onSubmit={handleAuthSubmit}>
              <div className="field">
                <label className="label">Tên tài khoản</label>
                <input
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên tài khoản"
                />
              </div>
              <div className="field">
                <label className="label">Mật khẩu</label>
                <input
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                />
              </div>

              <div className="field">
                <label className="label" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={rememberCreds}
                    onChange={(e) => setRememberCreds(e.target.checked)}
                  />
                  <span>Lưu tài khoản & mật khẩu</span>
                </label>
              </div>

              <button type="submit" className="btn" style={{ width: "100%" }}>
                {authMode === "login" ? "Đăng nhập" : "Tạo tài khoản & vào ngay"}
              </button>
            </form>

            {savedAccounts.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div className="label">Tài khoản đã lưu (chuyển nhanh):</div>
                {savedAccounts.map((acc) => (
                  <div key={acc.username} className="saved-item">
                    <span>
                      <strong>{acc.username}</strong>
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm btn-gray"
                      onClick={() => doLogin(acc.username, acc.password, true)}
                    >
                      Vào nhanh
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  const liveMe = store.users?.[currentUser.username] || currentUser;
  const isAdmin = currentUser.role === "admin";
  const onlineUsers = Object.values(store.users || {}).filter((u) => u.online);
  const usedToday = liveMe.aiCount || 0;
  const quotaText = liveMe.verified ? "Không giới hạn (Tick Xanh)" : `${usedToday}/20 lượt hôm nay`;

  const roomList = Object.values(store.users || {}).filter(
    (u) => u.username !== currentUser.username
  );
  const activeDmRoom = isAdmin ? selectedRoomUser || roomList[0]?.username || "" : currentUser.username;
  const filteredDms = (store.directMessages || []).filter((m) => m.roomUser === activeDmRoom);

  return (
    <>
      <style>{styles}</style>
      <div className="wrap">
        <div className="card top-bar">
          <div className="user-meta">
            <label style={{ cursor: "pointer" }} title="Đổi Avatar">
              <div className="avt">
                {liveMe.avatar ? (
                  <img src={liveMe.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  currentUser.username.slice(0, 2).toUpperCase()
                )}
              </div>
              <input type="file" accept="image/*" onChange={handleAvatarChange} style={{ display: "none" }} />
            </label>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {currentUser.username}
                {liveMe.verified && <span className="tick">✓</span>}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                AI: {quotaText} • <span className="online-pill"><span className="dot" />online</span>
              </div>
            </div>
          </div>

          <div className="row">
            <button type="button" className="btn btn-sm btn-gray" onClick={handleLogout}>
              Chuyển TK / Đăng xuất
            </button>
          </div>
        </div>

        <div className="notice">📢 {store.announcement}</div>

        <div className="card" style={{ marginBottom: 12, padding: 12 }}>
          <div className="label">Thành viên đang hoạt động:</div>
          <div className="online-list">
            {onlineUsers.map((u) => (
              <span key={u.username} className="user-chip">
                {u.avatar ? (
                  <img src={u.avatar} alt="" style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }} />
                ) : null}
                <span>{u.username}</span>
                {u.verified && <span className="tick" style={{ width: 13, height: 13, fontSize: 8 }}>✓</span>}
                <span className="online-pill"><span className="dot" />online</span>
              </span>
            ))}
          </div>
        </div>

        <div className="tabs">
          <button type="button" className={`tab-btn ${tab === "ai" ? "active" : ""}`} onClick={() => setTab("ai")}>
            🤖 Hỏi AI
          </button>
          <button type="button" className={`tab-btn ${tab === "chat" ? "active" : ""}`} onClick={() => setTab("chat")}>
            💬 Kênh Chat
          </button>
          <button type="button" className={`tab-btn ${tab === "dm" ? "active" : ""}`} onClick={() => setTab("dm")}>
            ✉️ Chat Admin
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`tab-btn admin-tab ${tab === "admin" ? "active" : ""}`}
              onClick={() => {
                setTab("admin");
                loadAdminSecrets();
              }}
            >
              🛡️ Admin
            </button>
          )}
        </div>

        {tab === "ai" && (
          <div className="card">
            <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>
              Hạn mức: <strong>{quotaText}</strong> • Tự động reset lịch sử sau 24 giờ • Luôn hiển thị
            </div>
            <div className="chat-box">
              {aiMessages.map((m, idx) => (
                <div key={idx} className={`bubble ${m.role === "user" ? "user" : "ai"}`}>
                  {m.image && <img src={m.image} alt="" className="chat-img" />}
                  {m.text && <div>{m.text}</div>}
                </div>
              ))}
            </div>

            {aiImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={aiImage} alt="" className="chat-img" />
                <button type="button" className="btn btn-sm btn-gray" style={{ marginTop: 4 }} onClick={() => setAiImage("")}>
                  Bỏ ảnh
                </button>
              </div>
            )}

            <form onSubmit={handleAskAi} className="composer-dock">
              <div className="row" style={{ marginBottom: 8 }}>
                <label className="btn btn-sm btn-gray" style={{ cursor: "pointer" }}>
                  📷 Chọn ảnh (bài tập / ghép ảnh)
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setAiImage(await fileToDataUrl(f));
                    }}
                  />
                </label>
              </div>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder="Nhắn tin cho AI hoặc mô tả yêu cầu..."
                />
                <button type="submit" className="btn btn-green" disabled={aiBusy}>
                  {aiBusy ? "..." : "Gửi"}
                </button>
              </div>
            </form>
          </div>
        )}

        {tab === "chat" && (
          <div className="card">
            {store.chatMutedAll && !isAdmin && (
              <div className="err">Admin đang tắt quyền chat của toàn bộ thành viên trong kênh chung.</div>
            )}
            {chatErr && <div className="err">{chatErr}</div>}

            <div className="chat-box">
              {(store.publicMessages || []).map((m) => {
                const senderObj = store.users?.[m.sender] || {};
                return (
                  <div key={m.id} className="msg-item">
                    <div className="msg-head">
                      <div className="user-meta" style={{ gap: 7 }}>
                        <div className="avt avt-sm">
                          {senderObj.avatar ? (
                            <img src={senderObj.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                          ) : (
                            (m.sender || "U").slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <strong>{m.sender}</strong>
                        {senderObj.verified && <span className="tick">✓</span>}
                        {senderObj.online && <span className="online-pill"><span className="dot" />online</span>}
                      </div>
                      <span style={{ color: "#64748b", fontSize: 11 }}>{m.time}</span>
                    </div>
                    {m.text && <div style={{ fontSize: 14 }}>{m.text}</div>}
                    {m.image && <img src={m.image} alt="" className="chat-img" />}
                    {m.location?.url && (
                      <a href={m.location.url} target="_blank" rel="noreferrer" className="map-link">
                        📍 Xem vị trí trên Google Maps ({m.location.lat}, {m.location.lng})
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {pubImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={pubImage} alt="" className="chat-img" />
                <button type="button" className="btn btn-sm btn-gray" style={{ marginTop: 4 }} onClick={() => setPubImage("")}>
                  Xóa ảnh
                </button>
              </div>
            )}
            {pubLocation && (
              <div className="ok" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>📍 Đã chọn vị trí: {pubLocation.lat}, {pubLocation.lng}</span>
                <button type="button" className="btn btn-sm btn-gray" onClick={() => setPubLocation(null)}>Hủy</button>
              </div>
            )}

            <form onSubmit={handleSendPublic} className="composer-dock">
              <div className="row" style={{ marginBottom: 8 }}>
                <label className="btn btn-sm btn-gray" style={{ cursor: "pointer" }}>
                  🖼️ Gửi ảnh
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setPubImage(await fileToDataUrl(f));
                    }}
                  />
                </label>
                <button type="button" className="btn btn-sm btn-gray" onClick={() => pickLocation(setPubLocation)}>
                  📍 Gửi vị trí (Google Maps)
                </button>
              </div>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={pubText}
                  onChange={(e) => setPubText(e.target.value)}
                  placeholder="Nhập tin nhắn kênh chung..."
                />
                <button type="submit" className="btn">Gửi</button>
              </div>
            </form>
          </div>
        )}

        {tab === "dm" && (
          <div className="card">
            <div className="sub" style={{ marginBottom: 10 }}>
              Hộp thư riêng 1-1: chỉ bạn và Admin (NGUYỄN THẾ GIANG) mới nhìn thấy.
            </div>

            {isAdmin && (
              <div className="field">
                <label className="label">Chọn hội thoại thành viên:</label>
                <select
                  className="input"
                  value={activeDmRoom}
                  onChange={(e) => setSelectedRoomUser(e.target.value)}
                >
                  {roomList.map((u) => (
                    <option key={u.username} value={u.username}>
                      {u.username} {u.online ? "(online)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="chat-box">
              {filteredDms.map((m) => (
                <div key={m.id} className={`bubble ${m.sender === currentUser.username ? "user" : "ai"}`}>
                  <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 3 }}>
                    <strong>{m.sender}</strong> • {m.time}
                  </div>
                  {m.image && <img src={m.image} alt="" className="chat-img" />}
                  {m.location?.url && (
                    <a href={m.location.url} target="_blank" rel="noreferrer" className="map-link">
                      📍 Mở Google Maps
                    </a>
                  )}
                  {m.text && <div>{m.text}</div>}
                  {m.sender === currentUser.username && (
                    <div style={{ fontSize: 10, textAlign: "right", marginTop: 4, opacity: 0.85 }}>
                      {m.read ? "✓✓ Đã đọc" : "✓ Đã gửi"}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {dmImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={dmImage} alt="" className="chat-img" />
                <button type="button" className="btn btn-sm btn-gray" style={{ marginTop: 4 }} onClick={() => setDmImage("")}>
                  Xóa ảnh
                </button>
              </div>
            )}
            {dmLocation && (
              <div className="ok">📍 Vị trí đã gắn: {dmLocation.lat}, {dmLocation.lng}</div>
            )}

            <form onSubmit={handleSendDirect} className="composer-dock">
              <div className="row" style={{ marginBottom: 8 }}>
                <label className="btn btn-sm btn-gray" style={{ cursor: "pointer" }}>
                  🖼️ Gửi ảnh
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setDmImage(await fileToDataUrl(f));
                    }}
                  />
                </label>
                <button type="button" className="btn btn-sm btn-gray" onClick={() => pickLocation(setDmLocation)}>
                  📍 Vị trí
                </button>
              </div>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={dmText}
                  onChange={(e) => setDmText(e.target.value)}
                  placeholder="Nhắn tin riêng cho Admin..."
                />
                <button type="submit" className="btn btn-green">Gửi</button>
              </div>
            </form>
          </div>
        )}

        {tab === "admin" && isAdmin && (
          <div className="card">
            <h2 className="title" style={{ fontSize: 17 }}>Bảng quản trị Admin</h2>
            {adminNotice && <div className="ok">{adminNotice}</div>}

            <div className="row" style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-amber" onClick={() => handleAdminOp("toggle_mute_all")}>
                {store.chatMutedAll ? "Mở chat cho toàn server" : "Cấm chat toàn bộ thành viên"}
              </button>
            </div>

            <div className="field">
              <label className="label">Đổi thông báo hệ thống:</label>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={announcementText}
                  onChange={(e) => setAnnouncementText(e.target.value)}
                  placeholder="Nhập thông báo mới..."
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleAdminOp("announcement", "", announcementText)}
                >
                  Cập nhật
                </button>
              </div>
            </div>

            <div className="label" style={{ marginTop: 14 }}>
              Danh sách toàn bộ thành viên trong server (Chỉ Admin mới thấy Tài khoản & Mật khẩu):
            </div>

            {fullUsers.map((u) => (
              <div key={u.username} className="secret-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <div>
                    <strong>{u.username}</strong>
                    {u.verified && <span className="tick">✓</span>}
                    {u.online && <span className="online-pill" style={{ marginLeft: 8 }}><span className="dot" />online</span>}
                    <div style={{ color: "#94a3b8", marginTop: 3 }}>
                      TK: <code>{u.username}</code> | MK: <code>{u.password}</code> | Lượt AI hôm nay: {u.aiCount || 0}
                    </div>
                    <div style={{ fontSize: 11, color: "#fbbf24", marginTop: 2 }}>
                      {u.banned ? "Đang bị BAN" : ""} {u.muted ? "• Đang bị cấm chat" : ""}
                    </div>
                  </div>

                  {u.username !== currentUser.username && (
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleAdminOp("toggle_verify", u.username)}
                      >
                        {u.verified ? "Gỡ Tick Xanh" : "Tặng Tick Xanh"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-amber"
                        onClick={() => handleAdminOp("toggle_mute_user", u.username)}
                      >
                        {u.muted ? "Mở chat" : "Cấm chat"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-red"
                        onClick={() => handleAdminOp("toggle_ban", u.username)}
                      >
                        {u.banned ? "Mở nick" : "BAN nick"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-gray"
                        onClick={() => handleAdminOp("kick_user", u.username)}
                      >
                        Kick
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
