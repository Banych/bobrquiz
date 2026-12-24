-- DropIndex
DROP INDEX "svoyak_entries_gameId_seatId_key";

-- AlterTable
ALTER TABLE "svoyak_seats" ADD COLUMN     "startScore" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "svoyak_entries" ADD COLUMN     "askId" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "svoyak_cards" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "card" TEXT NOT NULL,

    CONSTRAINT "svoyak_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "svoyak_cards_gameId_idx" ON "svoyak_cards"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_cards_seatId_key" ON "svoyak_cards"("seatId");

-- CreateIndex
CREATE INDEX "svoyak_entries_gameId_idx" ON "svoyak_entries"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "svoyak_entries_askId_seatId_key" ON "svoyak_entries"("askId", "seatId");

-- AddForeignKey
ALTER TABLE "svoyak_cards" ADD CONSTRAINT "svoyak_cards_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "svoyak_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "svoyak_cards" ADD CONSTRAINT "svoyak_cards_seatId_fkey" FOREIGN KEY ("seatId") REFERENCES "svoyak_seats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS on, no policies: only the server reads or writes this table
ALTER TABLE "public"."svoyak_cards" ENABLE ROW LEVEL SECURITY;
