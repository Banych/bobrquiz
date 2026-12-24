import type { Metadata } from 'next';
import { PhoneScreen } from '@components/svoyak/phone-screen';
import { requestLanguage } from '@lib/svoyak-request-language';
import { svoyakText } from '@lib/svoyak-text';

type PhonePageProps = { params: Promise<{ gameId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { gameName, phone } = svoyakText[await requestLanguage()];
  return { title: `${phone.title} — ${gameName}` };
}

/** Reads nothing here: the phone asks for the public state itself. */
export default async function SvoyakPhonePage({ params }: PhonePageProps) {
  const { gameId } = await params;
  return (
    <PhoneScreen gameId={gameId} initialLanguage={await requestLanguage()} />
  );
}
