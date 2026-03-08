import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/auth.store';

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '', displayName: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuth } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/register', form);
      setAuth(data.user, data.accessToken, data.refreshToken);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message ?? 'Đăng ký thất bại');
    } finally {
      setLoading(false);
    }
  };

  const fields = [
    { k: 'displayName', label: 'Tên hiển thị', type: 'text' },
    { k: 'username',    label: 'Username',     type: 'text' },
    { k: 'email',       label: 'Email',        type: 'email' },
    { k: 'password',    label: 'Mật khẩu',    type: 'password' },
  ];

  return (
    <div style={{
      minHeight: '100vh', background: 'var(--void)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      backgroundImage: 'radial-gradient(ellipse 60% 40% at 50% 0%, rgba(0,201,167,0.06) 0%, transparent 70%)',
    }}>
      <div className="fade-up" style={{ width: '100%', maxWidth: 400, padding: '0 24px' }}>

        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 52, height: 52, borderRadius: 16,
            background: 'var(--cipher-glow)', border: '1px solid var(--border-accent)',
            marginBottom: 16,
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L4 6v6c0 5.25 3.5 10.15 8 11.35C16.5 22.15 20 17.25 20 12V6L12 2z"
                stroke="#00C9A7" strokeWidth="1.5" strokeLinejoin="round"/>
              <path d="M9 12l2 2 4-4" stroke="#00C9A7" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
          <h1 style={{ fontFamily: "'Syne', sans-serif", fontWeight: 800, fontSize: 24, color: 'var(--text-primary)', marginBottom: 4 }}>
            Tạo tài khoản
          </h1>
          <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--cipher)', letterSpacing: 2 }}>
            END-TO-END ENCRYPTED
          </p>
        </div>

        <div style={{
          background: 'var(--surface1)', border: '1px solid var(--border)',
          borderRadius: 20, padding: 32,
        }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {fields.map(({ k, label, type }) => (
              <div key={k}>
                <label style={{ display: 'block', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 6, textTransform: 'uppercase' }}>
                  {label}
                </label>
                <input
                  type={type} value={form[k as keyof typeof form]}
                  onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
                  required
                  style={{
                    width: '100%', background: 'var(--surface2)',
                    border: '1px solid var(--border)', borderRadius: 10,
                    padding: '10px 14px', color: 'var(--text-primary)',
                    fontFamily: "'DM Sans', sans-serif", fontSize: 14, outline: 'none',
                  }}
                  onFocus={(e) => e.target.style.borderColor = 'var(--border-accent)'}
                  onBlur={(e) => e.target.style.borderColor = 'var(--border)'}
                />
              </div>
            ))}

            {error && (
              <div style={{
                background: 'rgba(255,71,87,0.08)', border: '1px solid rgba(255,71,87,0.2)',
                borderRadius: 8, padding: '8px 12px',
                fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: '#FF4757',
              }}>
                ✗ {error}
              </div>
            )}

            <button type="submit" disabled={loading} style={{
              marginTop: 4,
              background: loading ? 'var(--cipher-dim)' : 'var(--cipher)',
              border: 'none', borderRadius: 10, padding: '12px',
              color: '#07090D', fontFamily: "'Syne', sans-serif",
              fontWeight: 700, fontSize: 14, cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s',
            }}>
              {loading ? 'Đang tạo tài khoản...' : 'Đăng ký →'}
            </button>
          </form>
        </div>

        <p style={{ textAlign: 'center', marginTop: 20, fontSize: 13, color: 'var(--text-muted)' }}>
          Đã có tài khoản?{' '}
          <Link to="/login" style={{ color: 'var(--cipher)', textDecoration: 'none' }}>Đăng nhập</Link>
        </p>
      </div>
    </div>
  );
}