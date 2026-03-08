# E2EE Chat — Dev Commands
# Dùng: make <target>

.PHONY: up down logs shell db redis swagger clean

## Khởi động toàn bộ stack (detached)
up:
	docker compose up -d
	@echo ""
	@echo "✅ Stack đang chạy:"
	@echo "   API:        http://localhost:3000/v1"
	@echo "   Swagger:    http://localhost:3000/docs"
	@echo "   Nginx:      http://localhost:80"
	@echo "   MinIO UI:   http://localhost:9001  (minioadmin/minioadmin)"
	@echo ""
	@echo "Xem logs: make logs"

## Khởi động với GUI tools (pgAdmin + Redis Commander)
up-tools:
	docker compose --profile tools up -d
	@echo "   pgAdmin:    http://localhost:5050  (admin@local.dev / admin)"
	@echo "   Redis UI:   http://localhost:8081"

## Dừng tất cả containers
down:
	docker compose down

## Xem logs real-time của API
logs:
	docker compose logs -f api

## Xem logs tất cả services
logs-all:
	docker compose logs -f

## Shell vào API container
shell:
	docker compose exec api sh

## Kết nối PostgreSQL CLI
db:
	docker compose exec postgres psql -U postgres -d e2ee_chat

## Kết nối Redis CLI
redis:
	docker compose exec redis redis-cli

## Rebuild API image (sau khi thay đổi Dockerfile hoặc package.json)
rebuild:
	docker compose up -d --build api

## Xóa tất cả data volumes (reset hoàn toàn)
clean:
	docker compose down -v
	@echo "⚠  Đã xóa tất cả volumes (DB, Redis, MinIO data)"

## Chạy TypeORM migration
migrate:
	docker compose exec api npm run migration:run

## Health check tất cả services
health:
	@echo "=== API ===" && curl -sf http://localhost:3000/v1 | head -c 100 || echo "❌ API not ready"
	@echo "\n=== Postgres ===" && docker compose exec postgres pg_isready -U postgres && echo "✅ OK"
	@echo "=== Redis ===" && docker compose exec redis redis-cli ping
	@echo "=== MinIO ===" && curl -sf http://localhost:9000/minio/health/live && echo "✅ OK"
