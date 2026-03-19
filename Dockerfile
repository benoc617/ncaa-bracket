# ARM64 (Graviton) — matches ECS Fargate runtime
FROM python:3.12-slim

# Install nginx + curl (for health check)
RUN apt-get update && apt-get install -y --no-install-recommends \
        nginx \
        curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ .

# Install nginx config
COPY nginx.conf /etc/nginx/nginx.conf

# Gunicorn startup script
RUN printf '#!/bin/sh\n\
set -e\n\
nginx -g "daemon off;" &\n\
exec gunicorn --bind 127.0.0.1:8000 \\\n\
              --workers 2 \\\n\
              --timeout 30 \\\n\
              --access-logfile /dev/null \\\n\
              --error-logfile - \\\n\
              main:app\n' > /start.sh && chmod +x /start.sh

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost/bracket/health || exit 1

CMD ["/start.sh"]
