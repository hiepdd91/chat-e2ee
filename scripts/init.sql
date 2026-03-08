-- Chạy tự động khi postgres container khởi động lần đầu
-- TypeORM synchronize:true sẽ tạo tables, file này chỉ setup extensions

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- full-text search sau này

-- Index sẽ được tạo bởi TypeORM entities
