import logging
from typing import List, Dict
import redis
from django.conf import settings
from django.utils import timezone
from django.contrib.auth import get_user_model

logger = logging.getLogger(__name__)
User = get_user_model()


class PresenceService:
    """
    High-performance Redis-backed presence engine.
    Decoupled from WebSocket consumers for low-latency queries and atomic TTL tracking.
    """
    PRESENCE_TTL = 90  # seconds before considered offline if heartbeat misses
    _redis_client = None

    @classmethod
    def get_redis(cls) -> redis.Redis:
        if cls._redis_client is None:
            redis_url = getattr(settings, 'PRESENCE_REDIS_URL', getattr(settings, 'REDIS_URL', 'redis://127.0.0.1:6379/0'))
            cls._redis_client = redis.Redis.from_url(redis_url, decode_responses=True)
        return cls._redis_client

    @classmethod
    def set_user_online(cls, user_id: str):
        """Called on WebSocket connect: increments active connections and refreshes TTL."""
        try:
            r = cls.get_redis()
            conn_key = f"presence:conn:{user_id}"
            status_key = f"presence:user:{user_id}"

            pipe = r.pipeline()
            pipe.incr(conn_key)
            pipe.set(status_key, 'online', ex=cls.PRESENCE_TTL)
            results = pipe.execute()
            active_conns = results[0]

            # If first active connection, update DB
            if active_conns == 1:
                User.objects.filter(id=user_id).update(is_online=True)
        except Exception as e:
            logger.error(f"Presence error setting online for user {user_id}: {e}")
            User.objects.filter(id=user_id).update(is_online=True)

    @classmethod
    def set_user_offline(cls, user_id: str):
        """Called on WebSocket disconnect: decrements connection count."""
        try:
            r = cls.get_redis()
            conn_key = f"presence:conn:{user_id}"
            status_key = f"presence:user:{user_id}"

            active_conns = r.decr(conn_key)
            if active_conns <= 0:
                r.delete(conn_key)
                r.delete(status_key)
                now = timezone.now()
                User.objects.filter(id=user_id).update(is_online=False, last_seen=now)
        except Exception as e:
            logger.error(f"Presence error setting offline for user {user_id}: {e}")
            User.objects.filter(id=user_id).update(is_online=False, last_seen=timezone.now())

    @classmethod
    def touch_heartbeat(cls, user_id: str):
        """Refreshes Redis TTL for active user."""
        try:
            r = cls.get_redis()
            status_key = f"presence:user:{user_id}"
            r.set(status_key, 'online', ex=cls.PRESENCE_TTL)
        except Exception as e:
            logger.error(f"Presence error touching heartbeat for user {user_id}: {e}")

    @classmethod
    def is_user_online(cls, user_id: str) -> bool:
        """Checks if a user is currently online in Redis."""
        try:
            r = cls.get_redis()
            return bool(r.exists(f"presence:user:{user_id}"))
        except Exception:
            return User.objects.filter(id=user_id, is_online=True).exists()

    @classmethod
    def get_users_presence(cls, user_ids: List[str]) -> Dict[str, Dict]:
        """Bulk query presence for list of user UUID strings."""
        if not user_ids:
            return {}
        try:
            r = cls.get_redis()
            pipe = r.pipeline()
            for uid in user_ids:
                pipe.exists(f"presence:user:{uid}")
            results = pipe.execute()
            return {
                uid: {'is_online': bool(results[i])}
                for i, uid in enumerate(user_ids)
            }
        except Exception as e:
            logger.error(f"Error fetching bulk presence: {e}")
            db_users = User.objects.filter(id__in=user_ids).values('id', 'is_online', 'last_seen')
            return {
                str(u['id']): {'is_online': u['is_online'], 'last_seen': u['last_seen']}
                for u in db_users
            }
