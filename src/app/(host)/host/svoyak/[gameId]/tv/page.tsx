import type { Metadata } from 'next';
import { TvScreen } from '@components/svoyak/tv-screen';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';
import { requireHostGame } from '../host-game';

export const dynamic = 'force-dynamic';

type TvPageProps = { params: Promise<{ gameId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, tv } = svoyakText[await requestLanguage()];
  return { title: `${tv.title} — ${gameName}` };
}

export default async function SvoyakTvPage({ params }: TvPageProps) {
  const { gameId } = await params;
  const { tvLanguage } = await requireHostGame(gameId);
  return <TvScreen gameId={gameId} initialLanguage={tvLanguage} />;
}
