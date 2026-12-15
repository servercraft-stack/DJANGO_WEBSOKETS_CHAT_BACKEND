#!/bin/sh
set -e

echo "Waiting for Postgres (if configured)..."
if [ "$DATABASE_URL" != "" ] && echo "$DATABASE_URL" | grep -q "postgres"; then
    until nc -z -v -w30 db 5432; do
        echo "Waiting for postgres database connection..."
        sleep 1
    done
    echo "PostgreSQL is up and running!"
fi

echo "Waiting for Redis..."
if [ "$REDIS_URL" != "" ]; then
    until nc -z -v -w30 redis 6379; do
        echo "Waiting for redis..."
        sleep 1
    done
    echo "Redis is up and running!"
fi

# Run database migrations
echo "Applying database migrations..."
python manage.py migrate --noinput

# Collect static files
echo "Collecting static files..."
python manage.py collectstatic --noinput --clear || true

exec "$@"
