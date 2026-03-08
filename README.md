# E2EE Chat — Local Setup với Docker

## Yêu cầu

- Docker Desktop >= 24 (hoặc Docker Engine + Compose plugin)
- Node.js 20+ (chỉ cần cho local dev ngoài Docker)
- Make (optional, dùng shortcuts)

---

## Cấu trúc project

```
e2ee-chat/
├── docker-compose.yml          # Orchestration toàn bộ stack
├── Makefile                    # Shortcuts tiện lợi
├── nginx/
│   └── nginx.conf              # Reverse proxy config
├── scripts/
│   └── init.sql                # PostgreSQL init (extensions)
└── apps/
    └── api/                    # NestJS backend
        ├── Dockerfile.dev      # Dev image (hot-reload)
        ├── Dockerfile          # Production image (multi-stage)
        ├── .env.example        # Template biến môi trường
        ├── package.json
        ├── tsconfig.json
        ├── nest-cli.json
        └── src/
            ├── main.ts
            ├── app.module.ts
            ├── auth/           # Authentication module
            ├── messages/       # WebSocket + message CRUD
            └── keys/           # Public key registry
```

---

## Bước 1 — Clone & chuẩn bị .env

```bash
# Copy .env
cp apps/api/.env.example apps/api/.env

# (Không cần chỉnh gì cho local dev, dùng default là OK)
```

---

## Bước 2 — Khởi động stack

```bash
# Option A: dùng Make
make up

# Option B: docker compose trực tiếp
docker compose up -d
```

Lần đầu chạy sẽ mất ~2-3 phút để:
1. Pull images (postgres, redis, minio, nginx)
2. Build NestJS image và cài node_modules
3. Khởi động tất cả services và healthcheck

---

## Bước 3 — Kiểm tra services

| Service       | URL                              | Credentials           |
|---------------|----------------------------------|-----------------------|
| API           | http://localhost:3000/v1         | —                     |
| Swagger Docs  | http://localhost:3000/docs       | —                     |
| Nginx         | http://localhost:80              | —                     |
| MinIO Console | http://localhost:9001            | minioadmin/minioadmin |

```bash
# Xem logs API real-time
make logs

# Hoặc
docker compose logs -f api
```

---

## Bước 4 — Khởi động GUI tools (optional)

```bash
# Khởi động pgAdmin + Redis Commander
make up-tools
```

| Tool             | URL                    | Credentials              |
|------------------|------------------------|--------------------------|
| pgAdmin          | http://localhost:5050  | admin@local.dev / admin  |
| Redis Commander  | http://localhost:8081  | —                        |

**pgAdmin: Add server thủ công:**
- Host: `postgres`, Port: `5432`
- Database: `e2ee_chat`, User: `postgres`, Password: `postgres`

---

## Workflow hằng ngày

```bash
# Start
make up

# Xem logs API
make logs

# Shell vào container API
make shell

# Kết nối DB trực tiếp
make db
# Sau đó chạy SQL:  \dt  (xem tables)

# Kết nối Redis
make redis
# Sau đó:  KEYS *  (xem keys)

# Stop
make down

# Reset hoàn toàn (xóa cả data)
make clean
```

---

## Hot Reload

Code trong `apps/api/src/` được mount vào container qua volume.  
NestJS chạy `nest start --watch` — mọi thay đổi `.ts` sẽ tự động restart.

```bash
# Chỉnh sửa file src/auth/auth.service.ts
# → Container tự detect và restart trong ~2s
```

---

## API Examples

### Đăng ký

```bash
curl -X POST http://localhost:3000/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice",
    "email": "alice@example.com",
    "password": "SecurePass1!",
    "displayName": "Alice"
  }'
```

### Đăng nhập

```bash
curl -X POST http://localhost:3000/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "alice@example.com", "password": "SecurePass1!"}'
```

### Upload public key

```bash
curl -X POST http://localhost:3000/v1/keys \
  -H "Authorization: Bearer <access_token>" \
  -H "Content-Type: application/json" \
  -d '{
    "deviceId": "my-laptop-001",
    "publicKeySpki": "<base64_encoded_SPKI_public_key>"
  }'
```

### WebSocket (Socket.IO)

```javascript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/chat', {
  auth: { token: '<access_token>' }
});

socket.on('connect', () => console.log('Connected!'));

// Gửi message (body phải là ciphertext đã encrypt!)
socket.emit('message:send', {
  conversationId: 'conv-uuid',
  body: '<base64_ciphertext>',
  iv: '<base64_iv>',
  messageType: 'text',
  clientMsgId: crypto.randomUUID(),
  recipientId: 'bob-user-id',
});

socket.on('message:new', (msg) => {
  // msg.body là ciphertext — client tự decrypt
  console.log('New message:', msg);
});
```

---

## Troubleshooting

**API không start được:**
```bash
docker compose logs api    # xem lỗi cụ thể
make rebuild               # rebuild nếu có lỗi npm
```

**Port đã bị dùng:**
```bash
lsof -i :3000   # xem process đang dùng port
# Đổi port trong docker-compose.yml: "3001:3000"
```

**Postgres không kết nối được:**
```bash
docker compose ps          # kiểm tra trạng thái
docker compose logs postgres
```

**Reset hoàn toàn:**
```bash
make clean    # xóa containers + volumes
make up       # khởi động lại từ đầu
```
