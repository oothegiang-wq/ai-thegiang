"use client";
import { useEffect, useRef, useState } from "react";

const SAVED_ACCOUNTS_KEY = "ai_thegiang_saved_accounts_v5";
const ACTIVE_SESSION_KEY = "ai_thegiang_active_session_v5";
const AI_CHAT_PREFIX = "ai_thegiang_ai_chat_24h_";
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function defaultAiGreeting() {
  return [
    {
      role: "ai",
      text: "Chào bạn! Mình là Trợ Lý AI của AI-TheGiang. Lịch sử hội thoại tự động làm mới sau 24 giờ. Bạn có thể hỏi các câu khó, gửi ảnh giải bài tập hoặc yêu cầu ghép/xử lý ảnh nhé.",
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
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function pairKeyOf(a, b) {
  return [String(a || "").trim(), String(b || "").trim()]
    .sort((x, y) => x.localeCompare(y))
    .join("::");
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
    maintenance: false,
    publicMutedAll: false,
    dmMutedAll: false,
    announcement: "Chào mừng đến với hệ thống AI-TheGiang!",
    users: {},
    publicMessages: [],
    directMessages: [],
    groups: [],
  });

  // Thông báo tin nhắn mới / cập nhật
  const [toastBanner, setToastBanner] = useState("");
  const [unreadPublic, setUnreadPublic] = useState(0);
  const [unreadDm, setUnreadDm] = useState(0);
  const [unreadGroup, setUnreadGroup] = useState(0);
  const seenIdsRef = useRef({ pub: null, dm: null, grp: null });

  // Xem & lưu ảnh phóng to
  const [previewImg, setPreviewImg] = useState("");

  // Hỏi AI dạng hội thoại (tự động reset sau 24h)
  const [aiMessages, setAiMessages] = useState(defaultAiGreeting);
  const [aiInput, setAiInput] = useState("");
  const [aiImage, setAiImage] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  // Kênh Chat chung
  const [pubText, setPubText] = useState("");
  const [pubImage, setPubImage] = useState("");
  const [pubLocation, setPubLocation] = useState(null);
  const [chatErr, setChatErr] = useState("");

  // Chat riêng 1-1: tự gõ tìm tên
  const [dmSearchQuery, setDmSearchQuery] = useState("");
  const [dmPersonA, setDmPersonA] = useState("");
  const [dmPersonB, setDmPersonB] = useState("");
  const [dmText, setDmText] = useState("");
  const [dmImage, setDmImage] = useState("");
  const [dmLocation, setDmLocation] = useState(null);

  // Nhóm chat nhiều người
  const [activeGroupId, setActiveGroupId] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [groupMemberSearch, setGroupMemberSearch] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [grpText, setGrpText] = useState("");
  const [grpImage, setGrpImage] = useState("");
  const [grpLocation, setGrpLocation] = useState(null);

  // Admin panel
  const [fullUsers, setFullUsers] = useState([]);
  const [adminNotice, setAdminNotice] = useState("");
  const [announcementText, setAnnouncementText] = useState("");

  function showToast(msg) {
    setToastBanner(msg);
    try {
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification("AI-TheGiang", { body: msg });
      }
    } catch {}
  }

  function processIncomingStore(nextStore, activeUsername) {
    if (nextStore?.lockedOut) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      setCurrentUser(null);
      setAuthError(nextStore.error || "Hệ thống đang bảo trì!");
      setStore((prev) => ({ ...prev, maintenance: true }));
      return;
    }

    setStore(nextStore);

    const pubList = nextStore.publicMessages || [];
    const lastPub = pubList[pubList.length - 1];
    if (seenIdsRef.current.pub === null) {
      seenIdsRef.current.pub = lastPub?.id || 0;
    } else if (lastPub && lastPub.id > seenIdsRef.current.pub) {
      seenIdsRef.current.pub = lastPub.id;
      if (lastPub.sender !== activeUsername && tab !== "chat") {
        setUnreadPublic((c) => c + 1);
      }
      if (lastPub.sender !== activeUsername) {
        showToast(
          `Tin nhắn Kênh Chat từ ${lastPub.sender}: ${lastPub.text || "[Đã gửi ảnh/vị trí]"}`
        );
      }
    }

    const dmList = nextStore.directMessages || [];
    const lastDm = dmList[dmList.length - 1];
    if (seenIdsRef.current.dm === null) {
      seenIdsRef.current.dm = lastDm?.id || 0;
    } else if (lastDm && lastDm.id > seenIdsRef.current.dm) {
      seenIdsRef.current.dm = lastDm.id;
      if (lastDm.from !== activeUsername && tab !== "dm") {
        setUnreadDm((c) => c + 1);
      }
      if (lastDm.from !== activeUsername) {
        showToast(
          `Tin nhắn riêng từ ${lastDm.from}: ${lastDm.text || "[Đã gửi ảnh/vị trí]"}`
        );
      }
    }

    const allGrpMsgs = (nextStore.groups || []).flatMap((g) =>
      (g.messages || []).map((m) => ({ ...m, groupName: g.name }))
    );
    allGrpMsgs.sort((a, b) => a.id - b.id);
    const lastGrp = allGrpMsgs[allGrpMsgs.length - 1];
    if (seenIdsRef.current.grp === null) {
      seenIdsRef.current.grp = lastGrp?.id || 0;
    } else if (lastGrp && lastGrp.id > seenIdsRef.current.grp) {
      seenIdsRef.current.grp = lastGrp.id;
      if (lastGrp.sender !== activeUsername && tab !== "group") {
        setUnreadGroup((c) => c + 1);
      }
      if (lastGrp.sender !== activeUsername) {
        showToast(
          `Nhóm "${lastGrp.groupName}" • ${lastGrp.sender}: ${lastGrp.text || "[Đã gửi ảnh/vị trí]"}`
        );
      }
    }
  }

  async function syncServer(userName = currentUser?.username || "") {
    try {
      const q = userName ? `?user=${encodeURIComponent(userName)}` : "";
      const res = await fetch(`/api/server${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      processIncomingStore(data, userName);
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
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "default"
        ) {
          Notification.requestPermission().catch(() => {});
        }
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
              processIncomingStore(data.store, data.user.username);
              setAiMessages(loadAiHistoryForUser(data.user.username));
              if (data.user.role === "admin") {
                loadAdminSecrets(data.user.username, act.password);
              }
              setBooting(false);
              return;
            }
            if (alive && data?.error && act.username.toUpperCase() !== "NGUYỄN THẾ GIANG") {
              setAuthError(data.error);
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
    }, 3000);
    return () => clearInterval(interval);
  }, [currentUser, currentPass, tab]);

  useEffect(() => {
    if (!currentUser) return;
    const meLive = store.users?.[currentUser.username];
    if (store.maintenance && currentUser.role !== "admin") {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      setCurrentUser(null);
      setAuthError("Máy chủ đang BẢO TRÌ! Tất cả thành viên tạm thời không đăng nhập được.");
      return;
    }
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

  useEffect(() => {
    if (!currentUser) return;
    const others = Object.keys(store.users || {}).filter((n) => n !== currentUser.username);
    if (currentUser.role === "admin") {
      if (!dmPersonA) setDmPersonA(currentUser.username);
      if (!dmPersonB && others.length > 0) setDmPersonB(others[0]);
    } else {
      setDmPersonA(currentUser.username);
      if (!dmPersonB) {
        const adminKey =
          others.find((n) => n.toUpperCase() === "NGUYỄN THẾ GIANG") ||
          others[0] ||
          "NGUYỄN THẾ GIANG";
        setDmPersonB(adminKey);
      }
    }
  }, [currentUser, store.users, dmPersonA, dmPersonB]);

  useEffect(() => {
    if (!activeGroupId && (store.groups || []).length > 0) {
      setActiveGroupId(store.groups[0].id);
    }
  }, [store.groups, activeGroupId]);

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
    processIncomingStore(data.store, userObj.username);
    setAiMessages(loadAiHistoryForUser(userObj.username));
    localStorage.setItem(
      ACTIVE_SESSION_KEY,
      JSON.stringify({ username: userObj.username, password: pWord })
    );
    if (shouldSave) saveAccountToList(userObj.username, pWord);
    if (userObj.role === "admin") loadAdminSecrets(userObj.username, pWord);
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
    if (res.ok && data.store) processIncomingStore(data.store, currentUser.username);
  }

  function pickLocation(setter) {
    if (!navigator.geolocation) {
      showToast("Trình duyệt không hỗ trợ định vị.");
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
      () => showToast("Không lấy được vị trí GPS. Hãy bật quyền vị trí.")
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
    if (data.store) processIncomingStore(data.store, currentUser.username);
  }

  async function handleSendDirect(e) {
    e.preventDefault();
    setChatErr("");
    if (!dmText.trim() && !dmImage && !dmLocation) return;

    const senderName =
      currentUser.role === "admin" ? dmPersonA || currentUser.username : currentUser.username;
    const recipientName = dmPersonB;
    if (!recipientName) {
      setChatErr("Hãy gõ và chọn tên người muốn nhắn tin.");
      return;
    }

    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_direct",
        sender: senderName,
        recipient: recipientName,
        text: dmText,
        image: dmImage,
        location: dmLocation,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setChatErr(data.error || "Không gửi được tin nhắn riêng.");
      return;
    }
    setDmText("");
    setDmImage("");
    setDmLocation(null);
    if (data.store) processIncomingStore(data.store, currentUser.username);
  }

  async function markDirectReadNow() {
    if (!currentUser || !dmPersonB) return;
    try {
      const res = await fetch("/api/server", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_read",
          reader: currentUser.username,
          partner: dmPersonB,
        }),
      });
      const data = await res.json();
      if (res.ok && data.store) processIncomingStore(data.store, currentUser.username);
    } catch {}
  }

  useEffect(() => {
    if (currentUser && tab === "dm" && dmPersonB) {
      setUnreadDm(0);
      markDirectReadNow();
    }
  }, [tab, dmPersonA, dmPersonB, store.directMessages?.length]);

  async function handleCreateGroup(e) {
    e.preventDefault();
    setChatErr("");
    if (!newGroupName.trim()) {
      setChatErr("Vui lòng nhập tên nhóm chat.");
      return;
    }
    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_group",
        creator: currentUser.username,
        groupName: newGroupName.trim(),
        members: selectedMembers,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setChatErr(data.error || "Không tạo được nhóm.");
      return;
    }
    setNewGroupName("");
    setSelectedMembers([]);
    setGroupMemberSearch("");
    if (data.groupId) setActiveGroupId(data.groupId);
    if (data.store) processIncomingStore(data.store, currentUser.username);
    showToast(
      `Đã tạo nhóm "${data.store?.groups?.find((g) => g.id === data.groupId)?.name || "mới"}"!`
    );
  }

  async function handleSendGroup(e) {
    e.preventDefault();
    setChatErr("");
    if ((!grpText.trim() && !grpImage && !grpLocation) || !activeGroupId) return;

    const res = await fetch("/api/server", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_group",
        sender: currentUser.username,
        groupId: activeGroupId,
        text: grpText,
        image: grpImage,
        location: grpLocation,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setChatErr(data.error || "Không gửi được tin nhắn nhóm.");
      return;
    }
    setGrpText("");
    setGrpImage("");
    setGrpLocation(null);
    if (data.store) processIncomingStore(data.store, currentUser.username);
  }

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
    if (data.store) processIncomingStore(data.store, currentUser.username);
    if (data.fullUsers) setFullUsers(data.fullUsers);
    setAdminNotice("Đã cập nhật thành công.");
  }

  function toggleMemberSelect(name) {
    setSelectedMembers((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  }

  const styles = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: #070b14; color: #f1f5f9; }
    .wrap { max-width: 820px; margin: 0 auto; padding: 14px; min-height: 100vh; }
    .auth-center { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; background: radial-gradient(circle at top, #172554 0%, #070b14 65%); }
    .card { background: #0f172a; border: 1px solid #1e293b; border-radius: 18px; padding: 16px; box-shadow: 0 12px 30px rgba(0,0,0,0.45); }
    .auth-card { width: 100%; max-width: 420px; padding: 22px; }
    .title { margin: 0 0 6px; font-size: 21px; font-weight: 800; color: #fff; }
    .sub { margin: 0 0 14px; font-size: 13px; color: #94a3b8; }
    .mode-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #070b14; padding: 4px; border-radius: 12px; margin-bottom: 14px; }
    .mode-btn { border: none; padding: 9px; border-radius: 9px; font-weight: 700; font-size: 13px; cursor: pointer; background: transparent; color: #94a3b8; }
    .mode-btn.active { background: #2563eb; color: #fff; }
    .field { margin-bottom: 12px; }
    .label { display: block; font-size: 12px; color: #cbd5e1; margin-bottom: 5px; font-weight: 700; }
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
    .toast-bar { background: linear-gradient(90deg, #1d4ed8, #0284c7); color: #fff; padding: 10px 14px; border-radius: 14px; font-size: 13px; font-weight: 700; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .top-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .user-meta { display: flex; align-items: center; gap: 10px; }
    .avt { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; background: #1e293b; border: 2px solid #38bdf8; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px; flex-shrink: 0; overflow: hidden; }
    .avt-sm { width: 32px; height: 32px; font-size: 12px; }
    .tick { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: #0ea5e9; color: #fff; font-size: 10px; font-weight: 900; margin-left: 5px; }
    .online-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: #34d399; font-weight: 700; }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; display: inline-block; }
    .server-banner { background: linear-gradient(135deg, #172554, #1e1b4b); border: 2px solid #3b82f6; color: #f8fafc; padding: 16px 18px; border-radius: 18px; font-size: 18px; font-weight: 800; line-height: 1.4; margin-bottom: 12px; text-align: center; }
    .tabs { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
    @media (max-width: 600px) { .tabs { grid-template-columns: repeat(3, 1fr); } }
    .tab-btn { padding: 10px 6px; border-radius: 12px; border: 1px solid #1e293b; background: #0f172a; color: #cbd5e1; font-weight: 700; font-size: 12px; cursor: pointer; position: relative; }
    .tab-btn.active { background: #2563eb; border-color: #3b82f6; color: #fff; }
    .tab-btn.admin-tab.active { background: #dc2626; border-color: #ef4444; }
    .badge-num { background: #ef4444; color: #fff; font-size: 10px; border-radius: 999px; padding: 1px 6px; margin-left: 4px; }
    .chat-box { max-height: 400px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; padding-right: 4px; }
    .bubble { max-width: 85%; padding: 10px 13px; border-radius: 15px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
    .bubble.ai { background: #1e293b; color: #f8fafc; align-self: flex-start; border-bottom-left-radius: 4px; }
    .bubble.user { background: #2563eb; color: #fff; align-self: flex-end; border-bottom-right-radius: 4px; }
    .msg-item { background: #070b14; border: 1px solid #1e293b; border-radius: 14px; padding: 10px 12px; }
    .msg-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 12px; }
    .chat-img { max-width: 220px; max-height: 220px; border-radius: 10px; margin-top: 6px; display: block; object-fit: cover; cursor: zoom-in; }
    .map-link { display: inline-block; margin-top: 6px; color: #38bdf8; font-weight: 700; font-size: 12px; text-decoration: none; }
    .online-list { display: flex; flex-wrap: wrap; gap: 8px; }
    .user-chip { background: #070b14; border: 1px solid #1e293b; border-radius: 999px; padding: 5px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    .user-chip.selected { border-color: #38bdf8; background: #172554; }
    .secret-box { background: #070b14; border: 1px solid #334155; border-radius: 12px; padding: 10px; margin-bottom: 8px; font-size: 12px; }
    .saved-item { display: flex; justify-content: space-between; align-items: center; background: #070b14; border: 1px solid #1e293b; border-radius: 11px; padding: 8px 12px; margin-top: 8px; font-size: 12px; }
    .composer-dock { border-top: 1px solid #1e293b; padding-top: 10px; margin-top: 4px; }
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.85); z-index: 99; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .modal-card { background: #0f172a; border: 1px solid #334155; border-radius: 16px; padding: 14px; max-width: 92vw; max-height: 90vh; display: flex; flex-direction: column; gap: 10px; align-items: center; }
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

            {store.maintenance && (
              <div className="err">
                🚧 Hệ thống đang trong chế độ BẢO TRÌ. Chỉ tài khoản Admin mới đăng nhập được!
              </div>
            )}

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
                <label
                  className="label"
                  style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}
                >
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
  const allUsersList = Object.values(store.users || {});
  const onlineUsers = allUsersList.filter((u) => u.online);
  const usedToday = liveMe.aiCount || 0;
  const quotaText = liveMe.verified ? "Không giới hạn (Tick Xanh)" : `${usedToday}/20 lượt hôm nay`;

  const candidatePartners = allUsersList.filter(
    (u) =>
      u.username !== (isAdmin ? dmPersonA || currentUser.username : currentUser.username) &&
      (!dmSearchQuery.trim() ||
        u.username.toLowerCase().includes(dmSearchQuery.trim().toLowerCase()))
  );

  const currentPairKey = pairKeyOf(dmPersonA, dmPersonB);
  const filteredDms = (store.directMessages || []).filter((m) => m.pairKey === currentPairKey);
  const activeGroup =
    (store.groups || []).find((g) => g.id === activeGroupId) || (store.groups || [])[0] || null;

  return (
    <>
      <style>{styles}</style>

      {previewImg && (
        <div className="modal-backdrop" onClick={() => setPreviewImg("")}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <img
              src={previewImg}
              alt=""
              style={{ maxWidth: "85vw", maxHeight: "72vh", borderRadius: 12, objectFit: "contain" }}
            />
            <div className="row">
              <a
                href={previewImg}
                download={`ai-thegiang-${Date.now()}.jpg`}
                className="btn btn-green btn-sm"
                style={{ textDecoration: "none" }}
              >
                ⬇️ Lưu ảnh về máy
              </a>
              <button type="button" className="btn btn-gray btn-sm" onClick={() => setPreviewImg("")}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="wrap">
        {store.maintenance && isAdmin && (
          <div className="err" style={{ fontWeight: 800 }}>
            🚧 ĐANG BẬT CHẾ ĐỘ BẢO TRÌ: Tất cả thành viên bị chặn, chỉ Admin hoạt động bình thường.
          </div>
        )}

        {toastBanner && (
          <div className="toast-bar">
            <span>🔔 {toastBanner}</span>
            <button type="button" className="btn btn-sm btn-gray" onClick={() => setToastBanner("")}>
              Tắt
            </button>
          </div>
        )}

        <div className="card top-bar">
          <div className="user-meta">
            <label style={{ cursor: "pointer" }} title="Đổi Avatar">
              <div className="avt">
                {liveMe.avatar ? (
                  <img
                    src={liveMe.avatar}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  currentUser.username.slice(0, 2).toUpperCase()
                )}
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                style={{ display: "none" }}
              />
            </label>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {currentUser.username}
                {liveMe.verified && <span className="tick">✓</span>}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                AI: {quotaText} •{" "}
                <span className="online-pill">
                  <span className="dot" />
                  online
                </span>
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-sm btn-gray" onClick={handleLogout}>
            Chuyển TK / Đăng xuất
          </button>
        </div>

        <div className="server-banner">📢 THÔNG BÁO SERVER: {store.announcement}</div>

        <div className="card" style={{ marginBottom: 12, padding: 12 }}>
          <div className="label">Thành viên đang hoạt động:</div>
          <div className="online-list">
            {onlineUsers.map((u) => (
              <span key={u.username} className="user-chip">
                {u.avatar && (
                  <img
                    src={u.avatar}
                    alt=""
                    style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }}
                  />
                )}
                <span>{u.username}</span>
                {u.verified && (
                  <span className="tick" style={{ width: 13, height: 13, fontSize: 8 }}>
                    ✓
                  </span>
                )}
                <span className="online-pill">
                  <span className="dot" />
                  online
                </span>
              </span>
            ))}
          </div>
        </div>

        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${tab === "ai" ? "active" : ""}`}
            onClick={() => setTab("ai")}
          >
            🤖 Hỏi AI
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "chat" ? "active" : ""}`}
            onClick={() => {
              setTab("chat");
              setUnreadPublic(0);
            }}
          >
            💬 Kênh Chat {unreadPublic > 0 && <span className="badge-num">{unreadPublic}</span>}
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "dm" ? "active" : ""}`}
            onClick={() => {
              setTab("dm");
              setUnreadDm(0);
            }}
          >
            ✉️ Chat 1-1 {unreadDm > 0 && <span className="badge-num">{unreadDm}</span>}
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "group" ? "active" : ""}`}
            onClick={() => {
              setTab("group");
              setUnreadGroup(0);
            }}
          >
            👥 Nhóm Chat {unreadGroup > 0 && <span className="badge-num">{unreadGroup}</span>}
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

        {chatErr && <div className="err">{chatErr}</div>}

        {tab === "ai" && (
          <div className="card">
            <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>
              Hạn mức: <strong>{quotaText}</strong> • Lịch sử tự reset sau 24h • Luôn hiển thị
            </div>
            <div className="chat-box">
              {aiMessages.map((m, idx) => (
                <div key={idx} className={`bubble ${m.role === "user" ? "user" : "ai"}`}>
                  {m.image && (
                    <img
                      src={m.image}
                      alt=""
                      className="chat-img"
                      onClick={() => setPreviewImg(m.image)}
                    />
                  )}
                  {m.text && <div>{m.text}</div>}
                </div>
              ))}
            </div>

            {aiImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={aiImage} alt="" className="chat-img" onClick={() => setPreviewImg(aiImage)} />
                <button
                  type="button"
                  className="btn btn-sm btn-gray"
                  style={{ marginTop: 4 }}
                  onClick={() => setAiImage("")}
                >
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
                  placeholder="Nhắn tin cho AI hoặc hỏi bài khó..."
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
            {(store.publicMutedAll || liveMe.mutedPublic) && !isAdmin && (
              <div className="err">Bạn đang bị cấm nhắn tin ở Kênh Chat chung.</div>
            )}

            <div className="chat-box">
              {(store.publicMessages || []).map((m) => {
                const senderObj = store.users?.[m.sender] || {};
                return (
                  <div key={m.id} className="msg-item">
                    <div className="msg-head">
                      <div className="user-meta" style={{ gap: 7 }}>
                        <div className="avt avt-sm">
                          {senderObj.avatar ? (
                            <img
                              src={senderObj.avatar}
                              alt=""
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          ) : (
                            (m.sender || "U").slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <strong>{m.sender}</strong>
                        {senderObj.verified && <span className="tick">✓</span>}
                        {senderObj.online && (
                          <span className="online-pill">
                            <span className="dot" />
                            online
                          </span>
                        )}
                      </div>
                      <span style={{ color: "#64748b", fontSize: 11 }}>{m.time}</span>
                    </div>
                    {m.text && <div style={{ fontSize: 14 }}>{m.text}</div>}
                    {m.image && (
                      <div style={{ marginTop: 6 }}>
                        <img
                          src={m.image}
                          alt=""
                          className="chat-img"
                          onClick={() => setPreviewImg(m.image)}
                        />
                        <div className="row" style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-gray"
                            onClick={() => setPreviewImg(m.image)}
                          >
                            🔍 Xem ảnh
                          </button>
                          <a
                            href={m.image}
                            download={`chat-${m.id}.jpg`}
                            className="btn btn-sm btn-gray"
                            style={{ textDecoration: "none" }}
                          >
                            ⬇️ Lưu ảnh
                          </a>
                        </div>
                      </div>
                    )}
                    {m.location?.url && (
                      <a
                        href={m.location.url}
                        target="_blank"
                        rel="noreferrer"
                        className="map-link"
                      >
                        📍 Mở vị trí trên Google Maps ({m.location.lat}, {m.location.lng})
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {pubImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={pubImage} alt="" className="chat-img" onClick={() => setPreviewImg(pubImage)} />
                <button
                  type="button"
                  className="btn btn-sm btn-gray"
                  style={{ marginTop: 4 }}
                  onClick={() => setPubImage("")}
                >
                  Xóa ảnh
                </button>
              </div>
            )}
            {pubLocation && (
              <div className="ok">
                📍 Vị trí đã chọn: {pubLocation.lat}, {pubLocation.lng}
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
                <button
                  type="button"
                  className="btn btn-sm btn-gray"
                  onClick={() => pickLocation(setPubLocation)}
                >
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
                <button type="submit" className="btn">
                  Gửi
                </button>
              </div>
            </form>
          </div>
        )}

        {tab === "dm" && (
          <div className="card">
            <div className="sub" style={{ marginBottom: 10 }}>
              Chat riêng 1-1: Gõ tên để tìm người cần nhắn hoặc xem đoạn chat riêng.
            </div>

            {(store.dmMutedAll || liveMe.mutedDm) && !isAdmin && (
              <div className="err">Bạn đang bị cấm nhắn tin riêng / chat với Admin.</div>
            )}

            <div className="field">
              <label className="label">
                {isAdmin
                  ? `Tìm tên người cần nhắn / soi chat (Đang chọn: ${dmPersonA || currentUser.username} ↔ ${dmPersonB || "chưa chọn"}):`
                  : `Tìm tên người cần nhắn riêng (Đang chọn: ${dmPersonB || "chưa chọn"}):`}
              </label>
              <input
                className="input"
                value={dmSearchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setDmSearchQuery(val);
                  const exactOrFirst = allUsersList.find(
                    (u) =>
                      u.username !== currentUser.username &&
                      u.username.toLowerCase().includes(val.trim().toLowerCase())
                  );
                  if (val.trim() && exactOrFirst) {
                    setDmPersonB(exactOrFirst.username);
                  }
                }}
                placeholder="Gõ tên để tìm (VD: NGUYỄN THẾ GIANG hoặc tên thành viên)..."
              />
              <div className="online-list" style={{ marginTop: 8 }}>
                {candidatePartners.map((u) => (
                  <button
                    key={u.username}
                    type="button"
                    className={`user-chip ${dmPersonB === u.username ? "selected" : ""}`}
                    onClick={() => {
                      setDmPersonB(u.username);
                      setDmSearchQuery(u.username);
                    }}
                  >
                    <span>{u.username}</span>
                    {u.verified && (
                      <span className="tick" style={{ width: 13, height: 13, fontSize: 8 }}>
                        ✓
                      </span>
                    )}
                    {u.online && (
                      <span className="online-pill">
                        <span className="dot" />
                        online
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {isAdmin && (
              <div className="field">
                <label className="label">Gõ tên bên A (để xem chat riêng giữa 2 thành viên):</label>
                <input
                  className="input"
                  value={dmPersonA}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDmPersonA(val);
                    const matched = allUsersList.find((u) =>
                      u.username.toLowerCase().includes(val.trim().toLowerCase())
                    );
                    if (matched) setDmPersonA(matched.username);
                  }}
                  placeholder="Gõ tên bên A (mặc định NGUYỄN THẾ GIANG)..."
                />
              </div>
            )}

            <div className="chat-box">
              {filteredDms.map((m) => {
                const mine = m.from === currentUser.username;
                return (
                  <div key={m.id} className={`bubble ${mine ? "user" : "ai"}`}>
                    <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 3 }}>
                      <strong>{m.from}</strong> → <strong>{m.to}</strong> • {m.time}
                    </div>
                    {m.text && <div>{m.text}</div>}
                    {m.image && (
                      <div style={{ marginTop: 6 }}>
                        <img
                          src={m.image}
                          alt=""
                          className="chat-img"
                          onClick={() => setPreviewImg(m.image)}
                        />
                        <div className="row" style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-gray"
                            onClick={() => setPreviewImg(m.image)}
                          >
                            🔍 Xem ảnh
                          </button>
                          <a
                            href={m.image}
                            download={`dm-${m.id}.jpg`}
                            className="btn btn-sm btn-gray"
                            style={{ textDecoration: "none" }}
                          >
                            ⬇️ Lưu ảnh
                          </a>
                        </div>
                      </div>
                    )}
                    {m.location?.url && (
                      <a
                        href={m.location.url}
                        target="_blank"
                        rel="noreferrer"
                        className="map-link"
                      >
                        📍 Mở Google Maps
                      </a>
                    )}
                    {mine && (
                      <div style={{ fontSize: 10, textAlign: "right", marginTop: 4, opacity: 0.9 }}>
                        {m.read ? "✓✓ Đã đọc" : "✓ Đã gửi"}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {dmImage && (
              <div style={{ marginBottom: 8 }}>
                <img src={dmImage} alt="" className="chat-img" onClick={() => setPreviewImg(dmImage)} />
                <button
                  type="button"
                  className="btn btn-sm btn-gray"
                  style={{ marginTop: 4 }}
                  onClick={() => setDmImage("")}
                >
                  Xóa ảnh
                </button>
              </div>
            )}
            {dmLocation && (
              <div className="ok">
                📍 Vị trí đã chọn: {dmLocation.lat}, {dmLocation.lng}
              </div>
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
                <button
                  type="button"
                  className="btn btn-sm btn-gray"
                  onClick={() => pickLocation(setDmLocation)}
                >
                  📍 Vị trí
                </button>
              </div>
              <div className="row">
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={dmText}
                  onChange={(e) => setDmText(e.target.value)}
                  placeholder={`Nhắn tin tới ${dmPersonB || "..."}...`}
                />
                <button type="submit" className="btn btn-green">
                  Gửi
                </button>
              </div>
            </form>
          </div>
        )}

        {tab === "group" && (
          <div className="card">
            <form
              onSubmit={handleCreateGroup}
              style={{ marginBottom: 14, paddingBottom: 12, borderBottom: "1px solid #1e293b" }}
            >
              <div className="label">Tạo nhóm chat nhiều người:</div>
              <div className="row" style={{ marginBottom: 8 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Tên nhóm (VD: Team Giải Bài Tập)"
                />
                <button type="submit" className="btn">
                  Tạo nhóm
                </button>
              </div>
              <input
                className="input"
                style={{ marginBottom: 8 }}
                value={groupMemberSearch}
                onChange={(e) => setGroupMemberSearch(e.target.value)}
                placeholder="Gõ tên để lọc thành viên thêm vào nhóm..."
              />
              <div className="row">
                {allUsersList
                  .filter(
                    (u) =>
                      u.username !== currentUser.username &&
                      (!groupMemberSearch.trim() ||
                        u.username.toLowerCase().includes(groupMemberSearch.trim().toLowerCase()))
                  )
                  .map((u) => (
                    <label
                      key={u.username}
                      className={`user-chip ${selectedMembers.includes(u.username) ? "selected" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(u.username)}
                        onChange={() => toggleMemberSelect(u.username)}
                      />
                      <span>{u.username}</span>
                    </label>
                  ))}
              </div>
            </form>

            {(store.groups || []).length > 0 && (
              <div className="field">
                <label className="label">Chọn nhóm đang tham gia:</label>
                <select
                  className="input"
                  value={activeGroup?.id || ""}
                  onChange={(e) => setActiveGroupId(e.target.value)}
                >
                  {(store.groups || []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.members.length} thành viên)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeGroup ? (
              <>
                <div className="sub" style={{ marginBottom: 8 }}>
                  Nhóm <strong>{activeGroup.name}</strong> • Thành viên:{" "}
                  {activeGroup.members.join(", ")}
                </div>

                <div className="chat-box">
                  {(activeGroup.messages || []).map((m) => (
                    <div
                      key={m.id}
                      className={`bubble ${m.sender === currentUser.username ? "user" : "ai"}`}
                    >
                      <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 3 }}>
                        <strong>{m.sender}</strong> • {m.time}
                      </div>
                      {m.text && <div>{m.text}</div>}
                      {m.image && (
                        <div style={{ marginTop: 6 }}>
                          <img
                            src={m.image}
                            alt=""
                            className="chat-img"
                            onClick={() => setPreviewImg(m.image)}
                          />
                          <div className="row" style={{ marginTop: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-gray"
                              onClick={() => setPreviewImg(m.image)}
                            >
                              🔍 Xem ảnh
                            </button>
                            <a
                              href={m.image}
                              download={`group-${m.id}.jpg`}
                              className="btn btn-sm btn-gray"
                              style={{ textDecoration: "none" }}
                            >
                              ⬇️ Lưu ảnh
                            </a>
                          </div>
                        </div>
                      )}
                      {m.location?.url && (
                        <a
                          href={m.location.url}
                          target="_blank"
                          rel="noreferrer"
                          className="map-link"
                        >
                          📍 Mở vị trí Google Maps
                        </a>
                      )}
                    </div>
                  ))}
                </div>

                {grpImage && (
                  <div style={{ marginBottom: 8 }}>
                    <img src={grpImage} alt="" className="chat-img" onClick={() => setPreviewImg(grpImage)} />
                    <button
                      type="button"
                      className="btn btn-sm btn-gray"
                      style={{ marginTop: 4 }}
                      onClick={() => setGrpImage("")}
                    >
                      Xóa ảnh
                    </button>
                  </div>
                )}
                {grpLocation && (
                  <div className="ok">
                    📍 Vị trí đã chọn: {grpLocation.lat}, {grpLocation.lng}
                  </div>
                )}

                <form onSubmit={handleSendGroup} className="composer-dock">
                  <div className="row" style={{ marginBottom: 8 }}>
                    <label className="btn btn-sm btn-gray" style={{ cursor: "pointer" }}>
                      🖼️ Gửi ảnh
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setGrpImage(await fileToDataUrl(f));
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn btn-sm btn-gray"
                      onClick={() => pickLocation(setGrpLocation)}
                    >
                      📍 Gửi vị trí
                    </button>
                  </div>
                  <div className="row">
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={grpText}
                      onChange={(e) => setGrpText(e.target.value)}
                      placeholder="Nhắn tin trong nhóm..."
                    />
                    <button type="submit" className="btn btn-green">
                      Gửi
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="sub">Chưa có nhóm nào. Hãy tạo nhóm ở phía trên nhé.</div>
            )}
          </div>
        )}

        {tab === "admin" && isAdmin && (
          <div className="card">
            <h2 className="title" style={{ fontSize: 17 }}>
              Bảng quản trị Admin
            </h2>
            {adminNotice && <div className="ok">{adminNotice}</div>}

            <div className="row" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-red"
                onClick={() => handleAdminOp("toggle_maintenance")}
              >
                {store.maintenance ? "Tắt chế độ Bảo trì" : "Bật chế độ Bảo trì"}
              </button>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => handleAdminOp("toggle_mute_public_all")}
              >
                {store.publicMutedAll ? "Mở Kênh Chat toàn server" : "Cấm Kênh Chat toàn server"}
              </button>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => handleAdminOp("toggle_mute_dm_all")}
              >
                {store.dmMutedAll ? "Mở Chat Admin / Nhắn riêng" : "Cấm Chat Admin / Nhắn riêng"}
              </button>
            </div>

            <div className="field">
              <label className="label">Đổi thông báo toàn server (hiển thị chữ to):</label>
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
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  <div>
                    <strong>{u.username}</strong>
                    {u.verified && <span className="tick">✓</span>}
                    {u.online && (
                      <span className="online-pill" style={{ marginLeft: 8 }}>
                        <span className="dot" />
                        online
                      </span>
                    )}
                    <div style={{ color: "#94a3b8", marginTop: 3 }}>
                      TK: <code>{u.username}</code> | MK: <code>{u.password}</code> | Lượt AI hôm
                      nay: {u.aiCount || 0}
                    </div>
                    <div style={{ fontSize: 11, color: "#fbbf24", marginTop: 2 }}>
                      {u.banned ? "Đang bị BAN" : ""}
                      {u.mutedPublic ? " • Cấm Kênh Chat" : ""}
                      {u.mutedDm ? " • Cấm Chat Admin/Riêng" : ""}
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
                        onClick={() => handleAdminOp("toggle_mute_public", u.username)}
                      >
                        {u.mutedPublic ? "Mở Kênh Chat" : "Cấm Kênh Chat"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-amber"
                        onClick={() => handleAdminOp("toggle_mute_dm", u.username)}
                      >
                        {u.mutedDm ? "Mở Chat Admin" : "Cấm Chat Admin"}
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
