// Shapes stored in Firestore (timestamps are converted to epoch ms by the live layer).

export type UserDoc = {
  id: string;
  username: string;
  usernameLower: string;
  publicId: string;
  avatar: string | null;
  bio: string | null;
  profileType: string;
  isPrivate: boolean;
  points: number;
  missions: number;
  leagueId: string | null;
  createdAt: number;
  lastSeen: number;
  banned?: boolean;
};

export type PublicUser = UserDoc & { level: number; online: boolean };

export type League = {
  id: string;
  name: string;
  code: string;
  adminId: string;
  isPublic: boolean;
  isEvent: boolean;
  isExpress: boolean;
  durationDays: number;
  durationMinutes: number | null;
  maxMembers: number;
  dailyMissions: number;
  venueName: string | null;
  venueAddress?: string | null;
  logo: string | null;
  themeColor: string | null;
  season: number;
  startsAt: number;
  endsAt: number;
  status: "active" | "closed";
  memberCount: number;
  createdAt: number;
  ended: boolean;
};

export type MemberDoc = { id: string; points: number; season: number; joinedAt: number };
export type Member = PublicUser & { rank: number; seasonPoints: number; isAdmin: boolean };

export type Badges = { notifications: number; chats: number; friendRequests: number; pendingValidations: number };

export type MissionKind = "daily" | "special" | "global";
export type MissionState = "available" | "pending" | "done" | "taken";
export type Mission = {
  id: string; // completion id prefix / stable key
  kind: MissionKind;
  ref: string; // day_n | specialId | globalId
  day?: string;
  n?: number;
  title: string;
  emoji: string;
  description: string | null;
  venueName: string | null;
  points: number;
  exclusive: boolean;
  startsAt: number | null;
  endsAt: number | null;
  expiresAt: number;
  state: MissionState;
  completionId: string | null;
  takenBy: string | null;
  doneCount: number;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  url: string;
  coverUrl: string | null;
  durationSec: number;
  genre?: string;
  description?: string | null;
  isOriginal?: boolean;
  uploadedBy?: string | null;
  source?: "chunks" | "url";
  chunkCount?: number;
  mimeType?: string | null;
  peaks?: number[];
  likes?: string[];
  likeCount?: number;
  plays?: number;
  commentCount?: number;
  createdAt?: number;
};

export type TrackComment = {
  id: string;
  userId: string;
  text: string;
  at: number;
};

export type SharedTrackRef = {
  id: string;
  title: string;
  artist: string;
  coverUrl: string | null;
};

export type Completion = {
  id: string;
  leagueId: string;
  kind: MissionKind;
  ref: string;
  day?: string;
  n?: number;
  title: string;
  emoji: string;
  points: number;
  userId: string;
  season: number;
  thumb: string;
  caption: string | null;
  track: { id: string; title: string; artist: string; url: string; start: number; source?: "chunks" | "url" } | null;
  status: "pending" | "valid" | "invalid";
  yes: number;
  no: number;
  votes: Record<string, boolean>;
  needed: number;
  createdAt: number;
  expiresAt: number;
  resolvedAt?: number | null;
};

export type Story = Completion & { myVote: boolean | null; expired: boolean };
export type StoryUser = { userId: string; username: string; avatarUrl: string; stories: Story[]; unvoted: number; isMe: boolean };

export type Friendship = { id: string; users: [string, string]; requester: string; status: "pending" | "accepted"; createdAt: number; acceptedAt: number | null };
export type FriendEntry = PublicUser & { friendshipId: string; since: number; lastMission: { title: string; emoji: string } | null };

export type Conversation = {
  id: string;
  type: "direct" | "group";
  name: string | null;
  members: string[];
  createdBy: string;
  lastMessage: { text: string; from: string; type: string } | null;
  lastAt: number;
  reads: Record<string, number>;
};

export type ChatMessage = {
  id: string;
  from: string;
  type: "text" | "image" | "system" | "track";
  text: string | null;
  image: string | null;
  track?: SharedTrackRef | null;
  at: number;
  pending?: boolean;
};

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  from: string;
  read: boolean;
  at: number;
};

export type Special = { id: string; title: string; emoji: string; points: number; venueName: string | null; description: string | null; startsAt: number | null; endsAt: number | null; createdBy: string };
export type Template = { t: string; e: string; p: number; a?: boolean };
