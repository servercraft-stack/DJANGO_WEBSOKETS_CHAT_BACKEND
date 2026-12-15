from urllib.parse import parse_qs
from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth.models import AnonymousUser
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import AccessToken
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError

User = get_user_model()


@database_sync_to_async
def get_user_from_jwt(token_string: str):
    """Decodes JWT access token and returns corresponding User instance or AnonymousUser."""
    try:
        token = AccessToken(token_string)
        user_id = token.payload.get('user_id')
        if not user_id:
            return AnonymousUser()
        return User.objects.get(id=user_id, is_active=True)
    except (InvalidToken, TokenError, User.DoesNotExist, Exception):
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    """
    Custom Channels ASGI Middleware that parses JWT token from query string or headers
    and populates scope['user'].
    Supported query formats:
      - ws://.../ws/chat/?token=<JWT_ACCESS_TOKEN>
      - Authorization header: 'Bearer <JWT_ACCESS_TOKEN>'
    """
    async def __call__(self, scope, receive, send):
        # 1. Check query parameters
        query_string = scope.get('query_string', b'').decode('utf-8')
        query_params = parse_qs(query_string)
        token = None

        if 'token' in query_params:
            token = query_params['token'][0]
        else:
            # 2. Check headers
            headers = dict(scope.get('headers', []))
            if b'authorization' in headers:
                try:
                    auth_header = headers[b'authorization'].decode('utf-8')
                    if auth_header.startswith('Bearer '):
                        token = auth_header.split(' ')[1]
                except Exception:
                    pass

        if token:
            scope['user'] = await get_user_from_jwt(token)
        else:
            scope['user'] = AnonymousUser()

        return await super().__call__(scope, receive, send)


def JWTAuthMiddlewareStack(inner):
    """Convenience wrapper for JWT authentication middleware."""
    return JWTAuthMiddleware(inner)
