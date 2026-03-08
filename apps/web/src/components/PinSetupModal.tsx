import { api } from "../lib/api";
import { useEffect, useState } from "react";

interface Props {
  mode: "setup" | "restore";
  onSetup: (pin: string) => Promise<void>;
  onRestore: (deviceId: string, pin: string) => Promise<void>;
}

export default function PinSetupModal({ mode, onSetup, onRestore }: Props) {
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirm] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [devices, setDevices] = useState<
    { deviceId: string; keyFingerprint: string; createdAt: string }[]
  >([]);

  useEffect(() => {
    if (mode !== "restore") return;
    api
      .get(`/keys/me/devices`)
      .then(({ data }) => setDevices(data))
      .catch(() => {});
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (mode === "setup" && pin !== confirmPin) {
      setError("PIN không khớp");
      return;
    }
    if (pin.length < 6) {
      setError("PIN tối thiểu 6 ký tự");
      return;
    }

    setLoading(true);
    try {
      if (mode === "setup") {
        await onSetup(pin);
      } else {
        if (!deviceId.trim()) {
          setError("Nhập Device ID cũ");
          setLoading(false);
          return;
        }
        await onRestore(deviceId.trim(), pin);
      }
    } catch (err: any) {
      setError(
        err.message === "WRONG_PIN"
          ? "PIN không đúng"
          : err.message ?? "Lỗi không xác định",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(7,9,13,0.92)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        backdropFilter: "blur(8px)",
      }}
    >
      <div
        style={{
          background: "var(--surface1)",
          border: "1px solid var(--border-accent)",
          borderRadius: 20,
          padding: 36,
          width: "100%",
          maxWidth: 400,
          boxShadow: "0 0 60px rgba(0,201,167,0.1)",
        }}
      >
        {/* Icon */}
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 52,
              height: 52,
              borderRadius: 16,
              background: "var(--cipher-glow)",
              border: "1px solid var(--border-accent)",
              marginBottom: 12,
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect
                x="3"
                y="11"
                width="18"
                height="11"
                rx="2"
                stroke="#00C9A7"
                strokeWidth="1.5"
              />
              <path
                d="M7 11V7a5 5 0 0 1 10 0v4"
                stroke="#00C9A7"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="12" cy="16" r="1.5" fill="#00C9A7" />
            </svg>
          </div>
          <h2
            style={{
              fontFamily: "'Syne', sans-serif",
              fontWeight: 800,
              fontSize: 20,
              color: "var(--text-primary)",
              marginBottom: 4,
            }}
          >
            {mode === "setup" ? "Tạo mã PIN" : "Khôi phục bằng PIN"}
          </h2>
          <p
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 10,
              color: "var(--text-muted)",
              lineHeight: 1.8,
            }}
          >
            {mode === "setup"
              ? "// PIN bảo vệ private key của bạn\n// server không biết PIN này"
              : "// nhập PIN và Device ID cũ để khôi phục"}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          {mode === "restore" && (
            <div>
              <label
                style={{
                  display: "block",
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 10,
                  color: "var(--text-muted)",
                  letterSpacing: 1,
                  marginBottom: 6,
                  textTransform: "uppercase",
                }}
              >
                Chọn thiết bị cũ
              </label>
              {devices.length === 0 ? (
                <p
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 11,
                    color: "#F59E0B",
                  }}
                >
                  // đang tải danh sách thiết bị...
                </p>
              ) : (
                <select
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value)}
                  style={{
                    width: "100%",
                    background: "var(--surface2)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "10px 14px",
                    color: "var(--text-primary)",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 11,
                    outline: "none",
                  }}
                  onFocus={(e) =>
                    (e.target.style.borderColor = "var(--border-accent)")
                  }
                  onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
                >
                  <option value="">-- Chọn thiết bị --</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.deviceId.slice(0, 8)}... —{" "}
                      {new Date(d.createdAt).toLocaleDateString("vi-VN")}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label
              style={{
                display: "block",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10,
                color: "var(--text-muted)",
                letterSpacing: 1,
                marginBottom: 6,
                textTransform: "uppercase",
              }}
            >
              Mã PIN
            </label>
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              style={{
                width: "100%",
                background: "var(--surface2)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: "10px 14px",
                color: "var(--text-primary)",
                fontFamily: "'DM Sans', sans-serif",
                fontSize: 14,
                outline: "none",
              }}
              onFocus={(e) =>
                (e.target.style.borderColor = "var(--border-accent)")
              }
              onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
            />
          </div>

          {mode === "setup" && (
            <div>
              <label
                style={{
                  display: "block",
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 10,
                  color: "var(--text-muted)",
                  letterSpacing: 1,
                  marginBottom: 6,
                  textTransform: "uppercase",
                }}
              >
                Xác nhận PIN
              </label>
              <input
                type="password"
                value={confirmPin}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Nhập lại PIN"
                style={{
                  width: "100%",
                  background: "var(--surface2)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: "10px 14px",
                  color: "var(--text-primary)",
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: 14,
                  outline: "none",
                }}
                onFocus={(e) =>
                  (e.target.style.borderColor = "var(--border-accent)")
                }
                onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
              />
            </div>
          )}

          {error && (
            <div
              style={{
                background: "rgba(255,71,87,0.08)",
                border: "1px solid rgba(255,71,87,0.2)",
                borderRadius: 8,
                padding: "8px 12px",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                color: "#FF4757",
              }}
            >
              ✗ {error}
            </div>
          )}

          {mode === "setup" && (
            <div
              style={{
                background: "rgba(245,158,11,0.06)",
                border: "1px solid rgba(245,158,11,0.2)",
                borderRadius: 8,
                padding: "10px 12px",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10,
                color: "#F59E0B",
                lineHeight: 1.8,
              }}
            >
              ⚠ Nếu quên PIN, bạn sẽ mất toàn bộ tin nhắn cũ.
              <br />
              Không có cách khôi phục khác.
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              marginTop: 4,
              background: loading ? "var(--cipher-dim)" : "var(--cipher)",
              border: "none",
              borderRadius: 10,
              padding: "12px",
              color: "#07090D",
              fontFamily: "'Syne', sans-serif",
              fontWeight: 700,
              fontSize: 14,
              cursor: loading ? "not-allowed" : "pointer",
              transition: "all 0.2s",
            }}
          >
            {loading
              ? mode === "setup"
                ? "Đang tạo key..."
                : "Đang khôi phục..."
              : mode === "setup"
              ? "Tạo key pair →"
              : "Khôi phục →"}
          </button>
        </form>
      </div>
    </div>
  );
}
