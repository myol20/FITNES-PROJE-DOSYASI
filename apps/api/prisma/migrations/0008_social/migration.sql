CREATE TABLE "SocialPreference" (
    "userId" TEXT NOT NULL,
    "shareConsent" BOOLEAN NOT NULL DEFAULT false,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SocialPreference_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "PostMedia" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "postId" TEXT,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PostMedia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "status" TEXT NOT NULL DEFAULT 'visible',
    "sessionId" TEXT,
    "badgeKey" TEXT,
    "mediaId" TEXT,
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "commentCount" INTEGER NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PostLike" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PostLike_pkey" PRIMARY KEY ("postId", "userId")
);

CREATE TABLE "PostComment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'visible',
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "PostComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserBlock" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("blockerId", "blockedId")
);

CREATE TABLE "ContentReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolverId" TEXT,
    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BadgeAward" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badgeKey" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BadgeAward_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PostMedia_storageKey_key" ON "PostMedia"("storageKey");
CREATE INDEX "PostMedia_ownerId_idx" ON "PostMedia"("ownerId");
CREATE INDEX "PostMedia_postId_idx" ON "PostMedia"("postId");

CREATE UNIQUE INDEX "Post_authorId_idempotencyKey_key" ON "Post"("authorId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;
CREATE INDEX "Post_createdAt_id_idx" ON "Post"("createdAt", "id");
CREATE INDEX "Post_authorId_createdAt_id_idx" ON "Post"("authorId", "createdAt", "id");
CREATE INDEX "Post_visibility_status_createdAt_idx" ON "Post"("visibility", "status", "createdAt");

CREATE INDEX "PostLike_userId_idx" ON "PostLike"("userId");

CREATE UNIQUE INDEX "PostComment_authorId_idempotencyKey_key" ON "PostComment"("authorId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;
CREATE INDEX "PostComment_postId_createdAt_id_idx" ON "PostComment"("postId", "createdAt", "id");

CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

CREATE UNIQUE INDEX "ContentReport_reporter_target_key" ON "ContentReport"("reporterId", "targetType", "targetId");
CREATE INDEX "ContentReport_status_createdAt_id_idx" ON "ContentReport"("status", "createdAt", "id");

CREATE UNIQUE INDEX "BadgeAward_userId_badgeKey_key" ON "BadgeAward"("userId", "badgeKey");
CREATE INDEX "BadgeAward_userId_idx" ON "BadgeAward"("userId");

CREATE INDEX "Notification_userId_createdAt_id_idx" ON "Notification"("userId", "createdAt", "id");
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

ALTER TABLE "SocialPreference" ADD CONSTRAINT "SocialPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BadgeAward" ADD CONSTRAINT "BadgeAward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SocialPreference" ADD CONSTRAINT "SocialPreference_unreadCount_check" CHECK ("unreadCount" >= 0);

ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_mimeType_check" CHECK ("mimeType" IN ('image/jpeg', 'image/png', 'image/webp'));
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_byteSize_check" CHECK ("byteSize" > 0 AND "byteSize" <= 1572864);

ALTER TABLE "Post" ADD CONSTRAINT "Post_kind_check" CHECK ("kind" IN ('note', 'session', 'badge'));
ALTER TABLE "Post" ADD CONSTRAINT "Post_visibility_check" CHECK ("visibility" IN ('private', 'coach', 'members'));
ALTER TABLE "Post" ADD CONSTRAINT "Post_status_check" CHECK ("status" IN ('visible', 'hidden', 'removed'));
ALTER TABLE "Post" ADD CONSTRAINT "Post_likeCount_check" CHECK ("likeCount" >= 0);
ALTER TABLE "Post" ADD CONSTRAINT "Post_commentCount_check" CHECK ("commentCount" >= 0);
ALTER TABLE "Post" ADD CONSTRAINT "Post_body_check" CHECK (char_length("body") >= 1 AND char_length("body") <= 500);
ALTER TABLE "Post" ADD CONSTRAINT "Post_badgeKey_check" CHECK ("badgeKey" IS NULL OR "badgeKey" IN ('first_session', 'streak_3', 'streak_7', 'first_nutrition', 'first_share'));

ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_status_check" CHECK ("status" IN ('visible', 'hidden', 'removed'));
ALTER TABLE "PostComment" ADD CONSTRAINT "PostComment_body_check" CHECK (char_length("body") >= 1 AND char_length("body") <= 280);

ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_self_check" CHECK ("blockerId" <> "blockedId");

ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_targetType_check" CHECK ("targetType" IN ('post', 'comment'));
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reason_check" CHECK ("reason" IN ('spam', 'abuse', 'privacy', 'other'));
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_status_check" CHECK ("status" IN ('pending', 'dismissed', 'actioned'));

ALTER TABLE "BadgeAward" ADD CONSTRAINT "BadgeAward_badgeKey_check" CHECK ("badgeKey" IN ('first_session', 'streak_3', 'streak_7', 'first_nutrition', 'first_share'));

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_type_check" CHECK ("type" IN ('like', 'comment', 'badge', 'moderation'));
