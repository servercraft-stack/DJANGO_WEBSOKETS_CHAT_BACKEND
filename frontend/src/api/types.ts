export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  display_name: string;
  avatar: string | null;
  about: string;
  is_online: boolean;
  last_seen: string | null;
  user_type: string;
  is_staff: boolean;
  is_active: boolean;
  is_superuser: boolean;
}

export interface MessageSender {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  display_name: string;
  avatar: string | null;
  about: string;
  is_online: boolean;
  last_seen: string | null;
}

export interface MessageAttachment {
  id: string;
  file: string;
  file_type: string;
  file_size: number;
  thumbnail: string | null;
  duration_seconds: number | null;
  created_at: string;
}

export interface MessageStatus {
  id: string;
  user: User;
  status: 'SENT' | 'DELIVERED' | 'READ';
  delivered_at: string | null;
  read_at: string | null;
}

export interface Reaction {
  id: string;
  user: User;
  emoji: string;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender: MessageSender;
  message_type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'LOCATION' | 'SYSTEM';
  content: string;
  parent_message: Message | null;
  client_id: string | null;
  is_deleted: boolean;
  attachments: MessageAttachment[];
  statuses: MessageStatus[];
  reactions: Reaction[];
  delivery_status: 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  created_at: string;
  updated_at: string;
}

export interface ConversationLastMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  content: string;
  message_type: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title: string | null;
  display_title: string;
  avatar: string | null;
  display_avatar: string | null;
  last_message: ConversationLastMessage | null;
  unread_count: number;
  participants: User[];
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface LoginResponse {
  user: User;
  tokens: AuthTokens;
}

export interface WSMessage {
  event: string;
  data: Record<string, unknown>;
}

// ─── Friends API Types ───────────────────────────────────

export interface FriendRequest {
  id: string;
  from_user: User;
  to_user: User;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  updated_at: string;
}

export interface Friend {
  friendship_id: string;
  friend: User;
  since: string;
}

export interface FriendRequestResponse {
  status: string;
  count: number;
  results: FriendRequest[];
}

export interface FriendsListResponse {
  status: string;
  count: number;
  results: Friend[];
}

export interface PublicProfile {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  display_name: string;
  avatar: string | null;
  about: string;
  is_online: boolean;
  last_seen: string | null;
  is_friend: boolean;
  has_pending_request: boolean;
  created: string;
}

// ─── Admin Monitor Types ─────────────────────────────────

export interface AdminStats {
  total_conversations: number;
  total_messages: number;
  total_users: number;
  active_users: number;
  group_conversations: number;
  direct_conversations: number;
}

export interface AdminConversation {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title: string | null;
  display_title?: string;
  created_by: string;
  last_message: {
    id: string;
    sender_id: string;
    sender_name: string;
    content: string;
    message_type: string;
    created_at: string;
  } | null;
  member_count: number;
  participants: User[];
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminUser {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  display_name: string;
  avatar: string | null;
  about: string;
  is_online: boolean;
  last_seen: string | null;
  user_type: string;
  is_active: boolean;
  is_staff: boolean;
  created_at: string;
}

export interface AdminMessagesResponse {
  status: string;
  conversation_id: string;
  conversation_title: string;
  count: number;
  results: Message[];
}

export interface AdminStatsResponse {
  status: string;
  data: AdminStats;
}

export interface AdminLoginResponse {
  status: string;
  message: string;
  data: {
    user: User;
    tokens: AuthTokens;
  };
}
