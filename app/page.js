"use client";
import { useState, useEffect } from "react";

export default function Home() {
  const [username, setUsername] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [store, setStore] = useState({ maintenance: false, announcement: "", users: {}, messages: [] });
  const [tab, setTab] = useState("chat"); // chat | ai | admin
  const [msgInput, setMsgInput] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiReply, setAiReply] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [adminKey, setAdminKey] = useState("thegiang2026");
  const [newNotice, setNewNotice] = useState("");
  const [error, setError] = useState("");

  // Tự động đồng bộ dữ liệu từ máy chủ mỗi 3 giây
  const syncServer = async () => {
    try {
      const res = await fetch("/api/server");
      const data = await res.json();
      setStore(data);
    } catch {}
  };

  useEffect(() => {
    syncServer();
    const timer = setInterval(syncServer, 3000);
    return () => clearInterval(timer);
  }, []);

  const handleLogin = async () => {
    setError("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", username }),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error || "Lỗi đăng nhập");
    setCurrentUser(username.trim());
    setStore(data.store);
  };

  const sendMessage = async () => {
    if (!msgInput.trim()) return;
    const text = msgInput;
    setMsgInput("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send_message", sender: currentUser, text }),
    });
    const data = await res.json();
    if (data.store) setStore(data.store);
  };

  const askAI = async () => {
    if (!aiPrompt.trim()) return;
    setLoadingAi(true);
    setAiReply("");
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ask_ai", prompt: aiPrompt }),
    });
    const data = await res.json();
    setAiReply(data.reply || data.error);
    setLoadingAi(false);
  };

  const adminAction = async (type, targetUser = "", value = "") => {
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "admin_update", adminKey, type, targetUser, value }),
    });
    const data = await res.json();
    if (!res.ok) alert(data.error);
    else setStore(data.store);
  };

  const BlueTick = () => (
    <span style={{ display: "inline-block", marginLeft: 5, background: "#1d9bf0", color: "#fff", borderRadius: "50%", width: 16, height: 16, fontSize: 11, textAlign: "center", lineHeight: "16px", fontWeight: "bold" }}>
      ✓
    </span>
  );

  if (!currentUser) {
    return (
      <main style={{ minHeight: "100vh", background: "#090d16", color: "#fff", fontFamily: "system-ui", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div style={{ width: "100%", maxWidth: 380, background: "#111827", padding: 24, borderRadius: 16, border: "1px solid #1f2937" }}>
          <h2 style={{ margin: "0 0 8px", textAlign: "center" }}>AI-THEGIANG SERVER</h2>
          <p style={{ color: "#9ca3af", fontSize: 13, textAlign: "center", marginBottom: 20 }}>
            {store.maintenance ? "⚠️ Hệ thống đang bảo trì" : "🟢 Máy chủ đang hoạt động trực tuyến"}
          </p>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Nhập tên tài khoản (VD: NGUYỄN THẾ GIANG)"
            style={{ width: "100%", padding: 12, borderRadius: 10, border: "1px solid #374151", background: "#1f2937", color: "#fff", marginBottom: 12, boxSizing: "border-box" }}
          />
          {error && <p style={{ color: "#f87171", fontSize: 13, margin: "0 0 12px" }}>{error}</p>}
          <button
            onClick={handleLogin}
            style={{ width: "100%", padding: 12, borderRadius: 10, border: "none", background: "#2563eb", color: "#fff", fontWeight: "bold", cursor: "pointer" }}
          >
            Vào Hệ Thống
          </button>
        </div>
      </main>
    );
  }

  const me = store.users[currentUser] || {};

  return (
    <main style={{ minHeight: "100vh", background: "#090d16", color: "#fff", fontFamily: "system-ui", maxWidth: 600, margin: "0 auto", padding: 14 }}>
      {/* Header */}
      <div style={{ background: "#111827", padding: 14, borderRadius: 14, border: "1px solid #1f2937", marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: "bold", fontSize: 15 }}>
            {currentUser} {me.verified && <BlueTick />}
          </div>
          <div style={{ fontSize: 12, color: "#60a5fa" }}>Gói: {me.tier || "FREE"} • Đồng bộ trực tiếp</div>
        </div>
        <button onClick={() => setCurrentUser(null)} style={{ background: "#374151", color: "#fff", border: "none", padding: "6px 12px", borderRadius: 8, cursor: "pointer", fontSize: 12 }}>
          Đăng xuất
        </button>
      </div>

      {/* Thông báo máy chủ */}
      <div style={{ background: "#1e293b", padding: "10px 14px", borderRadius: 10, fontSize: 13, color: "#fbbf24", marginBottom: 12 }}>
        📢 {store.announcement}
      </div>

      {/* Thanh chuyển tab */}
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setTab("chat")} style={{ flex: 1, padding: 10, borderRadius: 10, border: "none", background: tab === "chat" ? "#2563eb" : "#1f2937", color: "#fff", fontWeight: "bold" }}>
          💬 Kênh Chung
        </button>
        <button onClick={() => setTab("ai")} style={{ flex: 1, padding: 10, borderRadius: 10, border: "none", background: tab === "ai" ? "#2563eb" : "#1f2937", color: "#fff", fontWeight: "bold" }}>
          🤖 Trợ Lý AI
        </button>
        {me.role === "admin" && (
          <button onClick={() => setTab("admin")} style={{ flex: 1, padding: 10, borderRadius: 10, border: "none", background: tab === "admin" ? "#dc2626" : "#1f2937", color: "#fff", fontWeight: "bold" }}>
            🛡️ Admin
          </button>
        )}
      </div>

      {/* Tab 1: Chat đồng bộ đa thiết bị */}
      {tab === "chat" && (
        <div style={{ background: "#111827", borderRadius: 14, padding: 14, border: "1px solid #1f2937" }}>
          <div style={{ height: 340, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, marginBottom: 12 }}>
            {store.messages.map((m) => (
              <div key={m.id} style={{ background: "#1f2937", padding: 10, borderRadius: 10 }}>
                <div style={{ fontSize: 12, fontWeight: "bold", color: "#93c5fd", marginBottom: 4 }}>
                  {m.sender} {m.verified && <BlueTick />} <span style={{ color: "#6b7280", fontWeight: "normal" }}>• {m.time}</span>
                </div>
                <div style={{ fontSize: 14 }}>{m.text}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={msgInput}
              onChange={(e) => setMsgInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              placeholder="Nhắn tin đồng bộ tới tất cả thiết bị..."
              style={{ flex: 1, padding: 10, borderRadius: 10, border: "1px solid #374151", background: "#1f2937", color: "#fff" }}
            />
            <button onClick={sendMessage} style={{ padding: "0 16px", borderRadius: 10, border: "none", background: "#2563eb", color: "#fff", fontWeight: "bold" }}>
              Gửi
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: AI Server ẩn API Key */}
      {tab === "ai" && (
        <div style={{ background: "#111827", borderRadius: 14, padding: 14, border: "1px solid #1f2937" }}>
          <textarea
            rows={3}
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Nhập câu hỏi cho AI xử lý trên máy chủ Vercel..."
            style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #374151", background: "#1f2937", color: "#fff", marginBottom: 10, boxSizing: "border-box" }}
          />
          <button onClick={askAI} disabled={loadingAi} style={{ width: "100%", padding: 10, borderRadius: 10, border: "none", background: "#10b981", color: "#fff", fontWeight: "bold" }}>
            {loadingAi ? "Máy chủ đang xử lý..." : "Gửi yêu cầu AI"}
          </button>
          {aiReply && (
            <div style={{ marginTop: 14, background: "#1f2937", padding: 12, borderRadius: 10, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
              {aiReply}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Bảng điều khiển Admin */}
      {tab === "admin" && me.role === "admin" && (
        <div style={{ background: "#111827", borderRadius: 14, padding: 14, border: "1px solid #1f2937", display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, color: "#9ca3af" }}>Mã xác thực Admin (ADMIN_PASS):</label>
            <input value={adminKey} onChange={(e) => setAdminKey(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 8, border: "1px solid #374151", background: "#1f2937", color: "#fff", marginTop: 4, boxSizing: "border-box" }} />
          </div>

          <button
            onClick={() => adminAction("toggle_maintenance")}
            style={{ padding: 10, borderRadius: 10, border: "none", background: store.maintenance ? "#16a34a" : "#dc2626", color: "#fff", fontWeight: "bold" }}
          >
            {store.maintenance ? "🟢 Tắt chế độ bảo trì" : "🔴 Bật bảo trì (Chặn thành viên thường)"}
          </button>

          <div style={{ display: "flex", gap: 8 }}>
            <input value={newNotice} onChange={(e) => setNewNotice(e.target.value)} placeholder="Nội dung thông báo mới..." style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #374151", background: "#1f2937", color: "#fff" }} />
            <button onClick={() => adminAction("announcement", "", newNotice)} style={{ padding: "0 12px", borderRadius: 8, border: "none", background: "#2563eb", color: "#fff" }}>
              Đổi
            </button>
          </div>

          <div>
            <div style={{ fontWeight: "bold", fontSize: 14, marginBottom: 8 }}>Danh sách thành viên ({Object.keys(store.users).length})</div>
            {Object.entries(store.users).map(([name, info]) => (
              <div key={name} style={{ background: "#1f2937", padding: 10, borderRadius: 10, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <div>
                  <span style={{ fontWeight: "bold", fontSize: 13 }}>{name}</span> {info.verified && <BlueTick />}
                  <div style={{ fontSize: 11, color: "#9ca3af" }}>Gói: {info.tier}</div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => adminAction("toggle_verify", name)} style={{ padding: "4px 8px", borderRadius: 6, border: "none", background: "#0284c7", color: "#fff", fontSize: 11 }}>
                    {info.verified ? "Gỡ Tick" : "Cấp Tick"}
                  </button>
                  <button onClick={() => adminAction("set_tier", name, info.tier === "VIP 50K" ? "FREE" : "VIP 50K")} style={{ padding: "4px 8px", borderRadius: 6, border: "none", background: "#d97706", color: "#fff", fontSize: 11 }}>
                    Đổi VIP 50K
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
