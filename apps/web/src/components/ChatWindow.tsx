import { useEffect, useRef, useState } from "react";
import { Socket } from "socket.io-client";
import { useChatStore } from "../store/chat.store";
import { useAuthStore } from "../store/auth.store";
import { api } from "../lib/api";
import {
  encrypt,
  decrypt,
  uploadEncryptedFile,
  downloadDecryptedFile,
  downloadLargeFile,
  uploadLargeFile,
} from "../lib/e2ee";

export default function ChatWindow({
  socket,
  conversationId,
}: {
  socket: Socket;
  conversationId: string;
}) {
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const { messages, setMessages, conversations } = useChatStore();
  const { user } = useAuthStore();
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>();
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const conv = conversations.find((c) => c.id === conversationId);
  const other = conv?.members.find((m) => m.userId !== user?.id);
  const msgs = messages[conversationId] ?? [];

  const [uploadProgress, setUploadProgress] = useState<{
  percentage: number;
  uploadedParts: number;
  totalParts: number;
  speedMBps: number;
} | null>(null);

  useEffect(() => {
    if (!other) return;

    api.get(`/messages/${conversationId}`).then(async ({ data }) => {
      const decrypted = await Promise.all(
        data.messages.map(async (msg: any) => {
          const theirId =
            msg.senderId === user!.id ? other.userId : msg.senderId;
          const plaintext = await decrypt(
            { body: msg.body, iv: msg.iv },
            user!.id,
            theirId,
            conversationId,
          );
          return { ...msg, plaintext: plaintext ?? "🔒 [không thể giải mã]" };
        }),
      );
      setMessages(conversationId, decrypted);
    });

    socket.on("typing:indicator", ({ userId: uid, isTyping: t }: any) => {
      if (uid !== user?.id) setIsTyping(t);
    });

    return () => {
      socket.off("typing:indicator");
      // KHÔNG off message:new ở đây
    };
  }, [conversationId, other?.userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.length]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  if (!file || !other) return;

  if (file.size > 2 * 1024 * 1024 * 1024) {
    alert('File tối đa 2GB');
    return;
  }

  setUploading(true);
  setUploadProgress(null);

  try {
    const result = await uploadLargeFile(
      file, user!.id, other.userId, conversationId,
      (p) => setUploadProgress(p),
    );
    if (!result) throw new Error('Upload failed');

    const msgBody = JSON.stringify({
      type:         'file',
      fileKey:      result.fileKey,
      encryptedKey: result.encryptedKey,
      chunkIVs:     result.chunkIVs,
      totalParts:   result.totalParts,
      originalName: result.originalName,
      originalType: result.originalType,
      originalSize: result.originalSize,
    });

    const payload = await encrypt(msgBody, user!.id, other.userId, conversationId);
    if (!payload) throw new Error('Encrypt failed');

    socket.emit('message:send', {
      conversationId,
      body:        payload.body,
      iv:          payload.iv,
      messageType: 'file',
      clientMsgId: crypto.randomUUID(),
      recipientId: other.userId,
    });
  } catch (err) {
    alert('Upload thất bại');
    console.error(err);
  } finally {
    setUploading(false);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }
};

  const handleDownload = async (msg: any) => {
  if (!other) return;
  try {
    const info = JSON.parse(msg.plaintext);
    if (info.chunkIVs && info.totalParts > 1) {
      // Multipart download
      await downloadLargeFile(
        info.fileKey, info.encryptedKey, info.chunkIVs, info.totalParts,
        info.originalName, info.originalType,
        user!.id, other.userId, conversationId,
        (p) => console.log(`Download ${p.percentage}%`),
      );
    } else {
      // Single part download (file nhỏ cũ)
      await downloadDecryptedFile(
        info.fileKey, info.encryptedKey, info.iv,
        info.originalName, info.originalType,
        user!.id, other.userId, conversationId,
      );
    }
  } catch (err) {
    alert('Download thất bại');
    console.error(err);
  }
};

  const handleTyping = () => {
    socket.emit("typing:start", { conversationId, recipientId: other?.userId });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socket.emit("typing:stop", {
        conversationId,
        recipientId: other?.userId,
      });
    }, 2000);
  };

  // Thay hàm sendMessage
  const sendMessage = async () => {
    if (!input.trim() || !other) return;

    const payload = await encrypt(
      input,
      user!.id,
      other.userId,
      conversationId,
    );

    if (!payload) {
      alert("Không thể mã hoá — kiểm tra key của đối phương");
      return;
    }

    socket.emit("message:send", {
      conversationId,
      body: payload.body, // ✅ ciphertext thật
      iv: payload.iv, // ✅ real IV
      messageType: "text",
      clientMsgId: crypto.randomUUID(),
      recipientId: other.userId,
    });

    setInput("");
    socket.emit("typing:stop", { conversationId, recipientId: other.userId });
  };

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Header */}
      <div
        style={{
          padding: "14px 20px",
          background: "var(--surface1)",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            flexShrink: 0,
            background: "rgba(0,201,167,0.12)",
            border: "1px solid var(--border-accent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "'Syne', sans-serif",
            fontWeight: 700,
            fontSize: 15,
            color: "var(--cipher)",
          }}
        >
          {other?.displayName?.[0]?.toUpperCase() ?? "?"}
        </div>
        <div>
          <p
            style={{
              fontSize: 14,
              fontWeight: 500,
              color: "var(--text-primary)",
            }}
          >
            {other?.displayName || other?.username}
          </p>
          <p
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 10,
              color: "var(--cipher)",
              letterSpacing: 1,
            }}
          >
            🔒 END-TO-END ENCRYPTED
          </p>
        </div>
      </div>

      {/* Messages */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {msgs.length === 0 && (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <p
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                color: "var(--text-muted)",
                textAlign: "center",
                lineHeight: 2,
              }}
            >
              // conversation started
              <br />
              // messages are end-to-end encrypted
            </p>
          </div>
        )}

        {msgs.map((msg, i) => {
          const isMine = msg.senderId === user?.id;
          const showTime =
            i === msgs.length - 1 || msgs[i + 1]?.senderId !== msg.senderId;

          return (
            <div
              key={msg.id}
              style={{
                display: "flex",
                justifyContent: isMine ? "flex-end" : "flex-start",
              }}
            >
              <div style={{ maxWidth: "68%" }}>
                <div
                  style={{
                    padding: "9px 14px",
                    borderRadius: 16,
                    borderBottomRightRadius: isMine ? 4 : 16,
                    borderBottomLeftRadius: isMine ? 16 : 4,
                    background: isMine
                      ? "rgba(0,201,167,0.15)"
                      : "var(--surface2)",
                    border: `1px solid ${
                      isMine ? "rgba(0,201,167,0.25)" : "var(--border)"
                    }`,
                    color: "var(--text-primary)",
                    fontSize: 14,
                    lineHeight: 1.5,
                    wordBreak: "break-word",
                  }}
                >
                  {msg.messageType === "file"
                    ? (() => {
                        try {
                          const info = JSON.parse(msg.plaintext ?? "{}");
                          const isImage =
                            info.originalType?.startsWith("image/");
                          return (
                            <div
                              onClick={() => handleDownload(msg)}
                              style={{
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <div
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 8,
                                  flexShrink: 0,
                                  background: "var(--cipher-glow)",
                                  border: "1px solid var(--border-accent)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: 18,
                                }}
                              >
                                {isImage ? "🖼" : "📎"}
                              </div>
                              <div>
                                <p
                                  style={{
                                    fontSize: 13,
                                    color: "var(--text-primary)",
                                    fontWeight: 500,
                                  }}
                                >
                                  {info.originalName}
                                </p>
                                <p
                                  style={{
                                    fontFamily: "'JetBrains Mono', monospace",
                                    fontSize: 10,
                                    color: "var(--cipher)",
                                  }}
                                >
                                  {(info.originalSize / 1024).toFixed(1)} KB —
                                  click để tải
                                </p>
                              </div>
                            </div>
                          );
                        } catch {
                          return <span>{msg.plaintext ?? msg.body}</span>;
                        }
                      })()
                    : msg.plaintext ?? msg.body}
                </div>
                {showTime && (
                  <p
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 9,
                      color: "var(--text-muted)",
                      marginTop: 3,
                      textAlign: isMine ? "right" : "left",
                      paddingInline: 4,
                    }}
                  >
                    {formatTime(msg.createdAt)}
                  </p>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing indicator */}
        {isTyping && (
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <div
              style={{
                padding: "10px 16px",
                background: "var(--surface2)",
                border: "1px solid var(--border)",
                borderRadius: 16,
                borderBottomLeftRadius: 4,
                display: "flex",
                gap: 4,
                alignItems: "center",
              }}
            >
              {[0, 0.2, 0.4].map((delay, i) => (
                <div
                  key={i}
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 99,
                    background: "var(--cipher)",
                    animation: `blink 1.2s ${delay}s infinite`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {uploadProgress && (
        <div style={{
          padding: '10px 16px', background: 'var(--surface2)',
          borderTop: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--cipher)' }}>
              Uploading {uploadProgress.uploadedParts}/{uploadProgress.totalParts} parts
            </span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)' }}>
              {uploadProgress.speedMBps} MB/s • {uploadProgress.percentage}%
            </span>
          </div>
          <div style={{ height: 3, background: 'var(--surface3)', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 99,
              background: 'var(--cipher)',
              width: `${uploadProgress.percentage}%`,
              transition: 'width 0.3s ease',
            }} />
          </div>
        </div>
      )}

      {/* Input */}
      <div
        style={{
          padding: "12px 16px",
          background: "var(--surface1)",
          borderTop: "1px solid var(--border)",
          display: "flex",
          gap: 10,
          alignItems: "flex-end",
        }}
      >
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          style={{ display: "none" }}
          onChange={handleFileSelect}
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.zip"
        />

        {/* Attach button */}
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          style={{
            background: "var(--surface2)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "10px 12px",
            cursor: uploading ? "not-allowed" : "pointer",
            color: uploading ? "var(--cipher)" : "var(--text-muted)",
            fontSize: 16,
            transition: "all 0.15s",
            flexShrink: 0,
          }}
          title="Đính kèm file"
        >
          {uploading ? "⏳" : "📎"}
        </button>
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            handleTyping();
          }}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
          placeholder="Nhập tin nhắn..."
          style={{
            flex: 1,
            background: "var(--surface2)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "10px 14px",
            color: "var(--text-primary)",
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 14,
            outline: "none",
            transition: "border-color 0.2s",
            resize: "none",
          }}
          onFocus={(e) => (e.target.style.borderColor = "var(--border-accent)")}
          onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim()}
          style={{
            background: input.trim() ? "var(--cipher)" : "var(--surface3)",
            border: "none",
            borderRadius: 12,
            padding: "10px 18px",
            color: input.trim() ? "#07090D" : "var(--text-muted)",
            fontFamily: "'Syne', sans-serif",
            fontWeight: 700,
            fontSize: 13,
            cursor: input.trim() ? "pointer" : "not-allowed",
            transition: "all 0.15s",
            flexShrink: 0,
          }}
        >
          Send
        </button>
      </div>
    </div>
  );
}
