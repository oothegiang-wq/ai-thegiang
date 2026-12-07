"use client";
import { useEffect, useState } from "react";

const STORAGE_KEY = "ai_thegiang_session_v1";

export default function HomePage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [restoring, setRestoring] = useState(true);

  const [activeTab, setActiveTab] = useState("chat");
  const [store, setStore] = useState({
    maintenance: false,
    announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
    users: {},
    messages: [],
  });

  const [chatInput, setChatInput] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiReply, setAiReply] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);

  const [adminPassInput, setAdminPassInput] = useState("");
  const [announcementInput, setAnnouncementInput] = useState("");
  const [targetUser, setTargetUser] = useState("");
  const [targetTier, setTargetTier] = useState("VIP 80K");
  const [adminStatus, setAdminStatus] = useState("");

  async function refreshStore() {
    try {
      const res = await fetch("/api/server", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setStore(data);
    } catch {}
  }

  useEffect(() => {
    let active = true;
    async function initSession() {
      await refreshStore();
      try {
        const savedRaw = localStorage.getItem(STORAGE_KEY);
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (saved?.username) {
            const res = await fetch("/api/server", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "login",
                username: saved.username,
                password: saved.password || "",
              }),
            });
            const data = await res.json();
            if (active && res.ok && data.ok) {
              setCurrentUser({ name: saved.username, ...data.user });
              setStore(data.store);
              if (saved.password) setAdminPassInput(saved.password);
              setRestoring(false);
              return;
            }
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } catch {}
      if (active) setRestoring(false);
    }

    initSession();
    const timer = setInterval(refreshStore, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError("");
    const cleanName = username.trim();
    const cleanPass = password.trim();
    if (!cleanName) {
      setAuthError("Vui lòng nhập tên tài khoản.");
      return;
    }

    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        username: cleanName,
        password: cleanPass,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error || "Đăng nhập thất bại.");
      return;
    }

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ username: cleanName, password: cleanPass })
    );
    setCurrentUser({ name: cleanName, ...data.user });
    setStore(data.store);
    if (cleanPass) setAdminPassInput(cleanPass);
    setPassword("");
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_KEY);
    setCurrentUser(null);
    setUsername("");
    setPassword("");
    setActiveTab("chat");
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!chatInput.trim() || !currentUser) return;
    const text = chatInput.trim();
    setChatInput("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_message",
        sender: currentUser.name,
        text,
      }),
    });
    const data = await res.json();
    if (data.store) setStore(data.store);
  }

  async function handleAskAi(e) {
    e.preventDefault();
    if (!aiPrompt.trim() || loadingAi) return;
    setLoadingAi(true);
    setAiReply("Đang xử lý từ máy chủ...");
    try {
      const res = await fetch("/api/server", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ask_ai",
          prompt: aiPrompt.trim(),
        }),
      });
      const data = await res.json();
      setAiReply(data.reply || data.error || "Không nhận được phản hồi từ AI.");
    } catch {
      setAiReply("Lỗi kết nối tới máy chủ.");
    } finally {
      setLoadingAi(false);
    }
  }

  async function handleAdminAction(type, extra = {}) {
    setAdminStatus("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "admin_update",
        adminKey: adminPassInput,
        type,
        ...extra,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAdminStatus(data.error || "Thao tác thất bại.");
      return;
    }
    setStore(data.store);
    setAdminStatus("Đã cập nhật máy chủ thành công.");
  }

  if (restoring) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-4">
        <div className="text-sm text-slate-400">Đang khôi phục phiên đăng nhập...</div>
      </main>
    );
  }

  if (!currentUser) {
    const needsPassword = username.trim().toUpperCase() === "NGUYỄN THẾ GIANG";
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl"
        >
          <h1 className="text-xl font-bold text-white">Đăng nhập AI-TheGiang</h1>
          <p className="text-xs text-slate-400">
            Phiên đăng nhập sẽ được lưu tự động trên trình duyệt khi tải lại trang.
          </p>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Tên tài khoản</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nhập tên tài khoản (VD: NGUYỄN THẾ GIANG)"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Mật khẩu {needsPassword ? "(Bắt buộc cho tài khoản Admin)" : "(Tùy chọn cho thành viên)"}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsPassword ? "Nhập mật khẩu Admin" : "Nhập mật khẩu nếu có"}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white outline-none focus:border-blue-500"
            />
          </div>
          {authError && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-800 px-3 py-2 text-xs text-rose-300">
              {authError}
            </div>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition"
          >
            Vào hệ thống
          </button>
        </form>
      </main>
    );
  }

  const liveUser = store.users?.[currentUser.name] || currentUser;
  const isAdmin = liveUser.role === "admin" || currentUser.name.toUpperCase() === "NGUYỄN THẾ GIANG";

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 max-w-2xl mx-auto space-y-4">
      <header className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 font-bold text-white">
            <span>{currentUser.name}</span>
            {liveUser.verified && (
              <span
                title="Đã xác minh"
                className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-sky-500 text-white text-[10px]"
              >
                ✓
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400">
            Gói: {liveUser.tier || "FREE"} • Đồng bộ trực tiếp
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200"
        >
          Đăng xuất
        </button>
      </header>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-200">
        📢 {store.announcement}
      </div>

      <nav className="grid grid-cols-3 gap-2">
        <button
          onClick={() => setActiveTab("chat")}
          className={`rounded-xl py-2.5 text-xs font-semibold ${
            activeTab === "chat" ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300 border border-slate-800"
          }`}
        >
          💬 Kênh Chung
        </button>
        <button
          onClick={() => setActiveTab("ai")}
          className={`rounded-xl py-2.5 text-xs font-semibold ${
            activeTab === "ai" ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300 border border-slate-800"
          }`}
        >
          🤖 Trợ Lý AI
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab("admin")}
            className={`rounded-xl py-2.5 text-xs font-semibold ${
              activeTab === "admin" ? "bg-rose-600 text-white" : "bg-slate-900 text-rose-300 border border-slate-800"
            }`}
          >
            🛡️ Admin
          </button>
        )}
      </nav>

      {activeTab === "chat" && (
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {(store.messages || []).map((m) => (
              <div key={m.id} className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-white flex items-center gap-1">
                    {m.sender}
                    {m.verified && (
                      <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-sky-500 text-white text-[9px]">
                        ✓
                      </span>
                    )}
                  </span>
                  <span className="text-slate-500">{m.time}</span>
                </div>
                <p className="text-sm text-slate-200 whitespace-pre-wrap">{m.text}</p>
              </div>
            ))}
          </div>
          <form onSubmit={handleSendMessage} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Nhập tin nhắn đồng bộ..."
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-sm text-white outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white"
            >
              Gửi
            </button>
          </form>
        </section>
      )}

      {activeTab === "ai" && (
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <form onSubmit={handleAskAi} className="space-y-3">
            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Nhập câu hỏi cho Trợ Lý AI..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-sm text-white outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={loadingAi}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 py-2.5 text-sm font-semibold text-white"
            >
              {loadingAi ? "Đang gửi..." : "Gửi yêu cầu AI"}
            </button>
          </form>
          {aiReply && (
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 text-sm text-slate-100 whitespace-pre-wrap">
              {aiReply}
            </div>
          )}
        </section>
      )}

      {activeTab === "admin" && isAdmin && (
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-white">Bảng điều khiển Admin</h2>
          <input
            type="password"
            value={adminPassInput}
            onChange={(e) => setAdminPassInput(e.target.value)}
            placeholder="Nhập mã bảo mật Admin (ADMIN_PASS)"
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => handleAdminAction("toggle_maintenance")}
            className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 py-2 text-xs font-semibold text-white"
          >
            {store.maintenance ? "Tắt chế độ bảo trì" : "Bật chế độ bảo trì"}
          </button>
          <div className="flex gap-2">
            <input
              type="text"
              value={announcementInput}
              onChange={(e) => setAnnouncementInput(e.target.value)}
              placeholder="Nội dung thông báo mới..."
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => handleAdminAction("announcement", { value: announcementInput })}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Lưu thông báo
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={targetUser}
              onChange={(e) => setTargetUser(e.target.value)}
              placeholder="Tên người dùng mục tiêu"
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={targetTier}
              onChange={(e) => setTargetTier(e.target.value)}
              placeholder="Gói (VD: VIP 80K)"
              className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleAdminAction("toggle_verify", { targetUser })}
              className="rounded-xl bg-sky-600 py-2 text-xs font-semibold text-white"
            >
              Đổi Tick Xanh
            </button>
            <button
              type="button"
              onClick={() => handleAdminAction("set_tier", { targetUser, value: targetTier })}
              className="rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white"
            >
              Cập nhật Gói
            </button>
          </div>
          {adminStatus && <div className="text-xs text-emerald-400">{adminStatus}</div>}
        </section>
      )}
    </main>
  );
}
