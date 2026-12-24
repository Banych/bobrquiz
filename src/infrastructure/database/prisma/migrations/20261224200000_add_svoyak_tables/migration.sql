-- CreateTable
CREATE TABLE "svoyak_packs" (
    "id" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "svoyak_packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_clips" (
    "id" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "originalName" TEXT NOT NULL,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "svoyak_clips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_games" (
    "id" TEXT NOT NULL,
    "packId" TEXT,
    "ownerId" UUID NOT NULL,
    "joinCode" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "state" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "svoyak_games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_history" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "state" JSONB NOT NULL,

    CONSTRAINT "svoyak_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_seats" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "moveOpen" BOOLEAN NOT NULL DEFAULT false,
    "testedAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "svoyak_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_presses" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "openingId" TEXT NOT NULL,
    "reactionMs" INTEGER NOT NULL,
    "arrivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "svoyak_presses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "svoyak_entries" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "bid" INTEGER,
    "answer" TEXT,

    CONSTRAINT "svoyak_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "svoyak_packs_ownerId_idx" ON "svoyak_packs"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_clips_path_key" ON "svoyak_clips"("path");

-- CreateIndex
CREATE INDEX "svoyak_clips_packId_idx" ON "svoyak_clips"("packId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_games_joinCode_key" ON "svoyak_games"("joinCode");

-- CreateIndex
CREATE INDEX "svoyak_games_ownerId_idx" ON "svoyak_games"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_history_gameId_version_key" ON "svoyak_history"("gameId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_seats_gameId_nameKey_key" ON "svoyak_seats"("gameId", "nameKey");

-- CreateIndex
CREATE INDEX "svoyak_presses_gameId_idx" ON "svoyak_presses"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_presses_openingId_seatId_key" ON "svoyak_presses"("openingId", "seatId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_entries_gameId_seatId_key" ON "svoyak_entries"("gameId", "seatId");

-- AddForeignKey
ALTER TABLE "svoyak_clips" ADD CONSTRAINT "svoyak_clips_packId_fkey" FOREIGN KEY ("packId") REFERENCES "svoyak_packs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_games" ADD CONSTRAINT "svoyak_games_packId_fkey" FOREIGN KEY ("packId") REFERENCES "svoyak_packs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_history" ADD CONSTRAINT "svoyak_history_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "svoyak_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_seats" ADD CONSTRAINT "svoyak_seats_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "svoyak_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_presses" ADD CONSTRAINT "svoyak_presses_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "svoyak_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_presses" ADD CONSTRAINT "svoyak_presses_seatId_fkey" FOREIGN KEY ("seatId") REFERENCES "svoyak_seats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_entries" ADD CONSTRAINT "svoyak_entries_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "svoyak_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_entries" ADD CONSTRAINT "svoyak_entries_seatId_fkey" FOREIGN KEY ("seatId") REFERENCES "svoyak_seats"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- RLS on, no policies: only the server reads or writes these tables
ALTER TABLE "public"."svoyak_packs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_clips" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_games" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_seats" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_presses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."svoyak_entries" ENABLE ROW LEVEL SECURITY;
