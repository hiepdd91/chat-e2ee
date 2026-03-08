import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { useAuthStore } from "../store/auth.store";
import { useChatStore } from "../store/chat.store";
import { api } from "../lib/api";
import {
  initE2EE,
  setupNewDevice,
  restoreOnNewDevice,
  decrypt,
} from "../lib/e2ee";
import ConversationList from "../components/ConversationList";
import ChatWindow from "../components/ChatWindow";
import PinSetupModal from "../components/PinSetupModal";

export let socket: Socket;

type PinMode = "setup" | "restore" | null;

export default function ChatPage() {
  const { user, accessToken, logout } = useAuthStore();
  const { setConversations, addMessage, activeConversationId } = useChatStore();
  const [pinMode, setPinMode] = useState<PinMode>(null);
  const [e2eeReady, setE2eeReady] = useState(false);
  const userRef = useRef(user); // ref để dùng trong closure mà không bị stale

  const [deviceId] = useState(() => {
    const id = localStorage.getItem("deviceId") ?? crypto.randomUUID();
    localStorage.setItem("deviceId", id);
    return id;
  });

  const refreshConversations = async () => {
    const { data } = await api.get("/conversations");
    setConversations(data);
  };

  const decryptAndAdd = async (msg: any) => {
    const u = userRef.current;
    if (!u) return;

    // Lấy conversations từ store tại thời điểm gọi
    const convs = useChatStore.getState().conversations;
    const conv = convs.find((c) => c.id === msg.conversationId);
    const other = conv?.members.find((m) => m.userId !== u.id);

    if (!other) {
      // Conversation chưa có trong store → refresh list rồi thử lại
      await refreshConversations();
      return;
    }

    const theirId = msg.senderId === u.id ? other.userId : msg.senderId;
    const plaintext = await decrypt(
      { body: msg.body, iv: msg.iv },
      u.id,
      theirId,
      msg.conversationId,
    ).catch(() => null);

    addMessage({ ...msg, plaintext: plaintext ?? "🔒 [không thể giải mã]" });
    refreshConversations(); // cập nhật lastMessage + unreadCount
  };

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    if (!user) return;

    // Init E2EE
    initE2EE(user.id, deviceId).then(async (status) => {
      if (status === "ready") {
        setE2eeReady(true);
        return;
      }

      try {
        const { data } = await api.get(`/keys/${user.id}`);
        if (data.length > 0) {
          // Có key trên server → restore mode
          // Lưu deviceId từ server vào localStorage để dùng sau
          localStorage.setItem("deviceId", data[0].deviceId);
          setPinMode("restore");
        } else {
          setPinMode("setup");
        }
      } catch {
        setPinMode("setup");
      }
    });

    refreshConversations();

    socket = io("http://localhost:3000/chat", {
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => console.log("[WS] connected"));
    socket.on("connect_error", (e) => console.error("[WS] error", e));

    // Recipient nhận message mới
    socket.on("message:new", decryptAndAdd);

    // Sender tự thấy message mình vừa gửi
    socket.on("message:delivered", async (data: any) => {
      if (data.message) await decryptAndAdd(data.message);
    });

    return () => {
      socket.off("message:new");
      socket.off("message:delivered");
      socket.disconnect();
    };
  }, []);

  // Check upload dở dang khi app khởi động
useEffect(() => {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith('upload:') && !k.includes(':ivs'));
  if (keys.length > 0) {
    const confirmed = window.confirm(
      `Có ${keys.length} file upload chưa hoàn thành. Tiếp tục?`
    );
    if (!confirmed) {
      keys.forEach((k) => {
        localStorage.removeItem(k);
        localStorage.removeItem(`${k}:ivs`);
      });
    }
    // Nếu confirmed → user mở ChatWindow của conversation tương ứng sẽ tự resume
  }
}, []);

  const handleSetup = async (pin: string) => {
    await setupNewDevice(user!.id, deviceId, pin);
    setPinMode(null);
    setE2eeReady(true);
  };

  const handleRestore = async (oldDeviceId: string, pin: string) => {
    await restoreOnNewDevice(user!.id, oldDeviceId, pin);
    setPinMode(null);
    setE2eeReady(true);
  };

  return (
    <div
      style={{ display: "flex", height: "100vh", background: "var(--void)" }}
    >
      {pinMode && (
        <PinSetupModal
          mode={pinMode}
          onSetup={handleSetup}
          onRestore={handleRestore}
        />
      )}

      <div
        style={{
          width: 280,
          flexShrink: 0,
          background: "var(--surface0)",
          borderRight: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          filter: pinMode ? "blur(4px)" : "none",
          pointerEvents: pinMode ? "none" : "auto",
        }}
      >
        <div
          style={{
            padding: "20px 16px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                flexShrink: 0,
                background: "var(--cipher-glow)",
                border: "1px solid var(--border-accent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "'Syne', sans-serif",
                fontWeight: 800,
                fontSize: 14,
                color: "var(--cipher)",
              }}
            >
              {user?.displayName?.[0]?.toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user?.displayName}
              </p>
              <p
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 10,
                  color: e2eeReady ? "var(--cipher)" : "#F59E0B",
                }}
              >
                {e2eeReady ? "🔒 E2EE READY" : "⏳ SETTING UP..."}
              </p>
            </div>
          </div>

          <div
            style={{
              background: "var(--surface2)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 9,
                color: "var(--text-muted)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {deviceId}
            </span>
            <button
              onClick={() => navigator.clipboard.writeText(deviceId)}
              title="Copy Device ID"
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: "var(--cipher)",
                fontSize: 10,
                flexShrink: 0,
              }}
            >
              ⎘
            </button>
          </div>

          <button
            onClick={() => setPinMode("restore")}
            style={{
              marginTop: 8,
              width: "100%",
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "6px",
              color: "var(--text-muted)",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 10,
              cursor: "pointer",
              letterSpacing: 1,
            }}
          >
            KHÔI PHỤC TỪ MÁY KHÁC
          </button>
        </div>

        <ConversationList socket={socket} />

        <div
          style={{ padding: "12px 16px", borderTop: "1px solid var(--border)" }}
        >
          <button
            onClick={logout}
            style={{
              width: "100%",
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "8px",
              color: "var(--text-muted)",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 11,
              cursor: "pointer",
              transition: "all 0.15s",
              letterSpacing: 1,
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.borderColor =
                "rgba(255,71,87,0.3)";
              (e.currentTarget as HTMLButtonElement).style.color = "#FF4757";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.borderColor =
                "var(--border)";
              (e.currentTarget as HTMLButtonElement).style.color =
                "var(--text-muted)";
            }}
          >
            LOGOUT
          </button>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          filter: pinMode ? "blur(4px)" : "none",
          pointerEvents: pinMode ? "none" : "auto",
        }}
      >
        {activeConversationId ? (
          <ChatWindow socket={socket} conversationId={activeConversationId} />
        ) : (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2L4 6v6c0 5.25 3.5 10.15 8 11.35C16.5 22.15 20 17.25 20 12V6L12 2z"
                stroke="var(--text-muted)"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <p
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                color: "var(--text-muted)",
                letterSpacing: 1,
              }}
            >
              // select a conversation
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
